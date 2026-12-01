"""Send bounded chat requests to an administrator-configured LLM endpoint."""

import base64
import http.client
import ipaddress
import json
import os
import socket
from dataclasses import dataclass
from time import monotonic
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from django.conf import settings
from django.utils.crypto import salted_hmac
from django.views.decorators.debug import sensitive_variables

from .models import AIProviderConfig, Provider

ENDPOINTS = {
    Provider.OPENAI: "https://api.openai.com/v1",
    Provider.GEMINI: "https://generativelanguage.googleapis.com/v1beta/openai",
    Provider.ANTHROPIC: "https://api.anthropic.com/v1/messages",
    Provider.GROQ: "https://api.groq.com/openai/v1",
    Provider.XAI: "https://api.x.ai/v1",
    Provider.OPENROUTER: "https://openrouter.ai/api/v1",
}

MODEL_EXAMPLES = {
    Provider.OPENAI: "gpt-4.1-mini",
    Provider.GEMINI: "gemini-2.5-flash",
    Provider.ANTHROPIC: "claude-sonnet-4-6",
    Provider.GROQ: "openai/gpt-oss-120b",
    Provider.XAI: "grok-3-mini",
    Provider.OPENROUTER: "openai/gpt-4.1-mini",
}


@dataclass(frozen=True)
class ActiveProviderConfig:
    provider: str
    endpoint: str
    model_name: str
    api_key: str
    models_enabled: bool


def resolve_endpoint(provider: str, endpoint: str) -> str:
    """Expand a documented base URL while preserving explicitly configured custom paths."""
    cleaned = (endpoint or "").strip()
    if provider in ENDPOINTS:
        base = ENDPOINTS[provider]
        if provider == Provider.ANTHROPIC:
            return cleaned or base
        route = f"{base}/chat/completions"
        if not cleaned or cleaned.rstrip("/") in (base, route):
            return route
    return cleaned


class ProviderError(Exception):
    def __init__(self, message: str, *, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def _keychain() -> MultiFernet:
    return MultiFernet([
        Fernet(base64.urlsafe_b64encode(
            salted_hmac("chatbot.provider.api-key", "v1", secret=secret, algorithm="sha256").digest()
        ))
        for secret in [settings.SECRET_KEY, *getattr(settings, "SECRET_KEY_FALLBACKS", [])]
    ])


@sensitive_variables()
def encrypt_api_key(api_key: str) -> str:
    return _keychain().encrypt(api_key.encode()).decode("ascii")


@sensitive_variables()
def decrypt_api_key(ciphertext: str) -> str:
    try:
        return _keychain().decrypt(ciphertext.encode("ascii")).decode()
    except (InvalidToken, UnicodeError):
        raise ProviderError("Re-enter the provider API key.") from None


def parse_endpoint(endpoint: str):
    try:
        url = urlsplit(endpoint)
        port = url.port
    except ValueError:
        raise ProviderError("Enter a valid HTTPS chat completions endpoint.") from None
    if (
        url.scheme != "https" or not url.hostname or port not in (None, 443)
        or url.username is not None or url.password is not None
        or url.query or url.fragment or not url.path or url.path == "/"
        or any(ch.isspace() or ch == "\\" for ch in endpoint)
    ):
        raise ProviderError("Enter a public HTTPS endpoint on port 443 with its full API path.")
    return url


def _public_address(host: str) -> str:
    addresses = [
        ipaddress.ip_address(result[4][0])
        for result in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ]
    for address in addresses:
        if (
            not address.is_global or address.is_multicast or address.is_reserved
            or (isinstance(address, ipaddress.IPv6Address) and (
                address not in ipaddress.IPv6Network("2000::/3") or address.sixtofour or address.teredo
            ))
        ):
            raise ProviderError("The endpoint must resolve to public internet addresses.")
    if not addresses:
        raise ProviderError("The endpoint hostname could not be resolved.")
    return str(addresses[0])


class _PublicHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, hostname: str, timeout: float = 15):
        super().__init__(hostname, port=443, timeout=timeout)
        address = _public_address(hostname)

        def connect_to_checked_address(_target, timeout, source_address):
            return socket.create_connection((address, 443), timeout, source_address)

        # Keep the original hostname for TLS certificate verification and SNI.
        # Connect to the checked IP so DNS changes cannot swap in a private target.
        self._create_connection = connect_to_checked_address


@sensitive_variables()
def get_active_provider_config() -> ActiveProviderConfig | None:
    """
    Resolves the active LLM configuration:
    1. Checks AIProviderConfig in PostgreSQL (is_active=True).
       If models_enabled=False, returns config with models_enabled=False so local mode runs.
    2. Falls back to environment variables (GEMINI_API_KEY, XAI_API_KEY, OPENAI_API_KEY)
       when no AIProviderConfig row is configured in DB yet.
    """
    selection = (
        AIProviderConfig.objects.filter(is_active=True)
        .order_by("-updated_at")
        .first()
    )
    if selection is not None:
        if not selection.models_enabled:
            return ActiveProviderConfig(
                provider=selection.provider,
                endpoint=resolve_endpoint(selection.provider, selection.endpoint),
                model_name=selection.model_name,
                api_key="",
                models_enabled=False,
            )
        if selection.encrypted_api_key:
            api_key = decrypt_api_key(selection.encrypted_api_key)
            return ActiveProviderConfig(
                provider=selection.provider,
                endpoint=resolve_endpoint(selection.provider, selection.endpoint),
                model_name=selection.model_name or MODEL_EXAMPLES.get(selection.provider, ""),
                api_key=api_key,
                models_enabled=True,
            )

    # Environment fallback if no active DB row with key exists
    env_candidates = [
        (Provider.GEMINI, os.environ.get("GEMINI_API_KEY", ""), os.environ.get("GEMINI_MODEL", MODEL_EXAMPLES[Provider.GEMINI])),
        (Provider.XAI, os.environ.get("XAI_API_KEY", ""), os.environ.get("XAI_MODEL", MODEL_EXAMPLES[Provider.XAI])),
        (Provider.OPENAI, os.environ.get("OPENAI_API_KEY", ""), os.environ.get("OPENAI_MODEL", MODEL_EXAMPLES[Provider.OPENAI])),
        (Provider.GROQ, os.environ.get("GROQ_API_KEY", ""), os.environ.get("GROQ_MODEL", MODEL_EXAMPLES[Provider.GROQ])),
        (Provider.ANTHROPIC, os.environ.get("ANTHROPIC_API_KEY", ""), os.environ.get("ANTHROPIC_MODEL", MODEL_EXAMPLES[Provider.ANTHROPIC])),
    ]
    for prov, key, model in env_candidates:
        if key and key.strip():
            return ActiveProviderConfig(
                provider=prov,
                endpoint=resolve_endpoint(prov, ""),
                model_name=model,
                api_key=key.strip(),
                models_enabled=True,
            )
    return None


def strip_markdown_json_fences(raw_text: str) -> str:
    """Removes optional ```json ... ``` wrappers if returned by a model."""
    text = raw_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if len(lines) >= 2:
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip().startswith("```"):
                lines = lines[:-1]
            return "\n".join(lines).strip()
    return text


@sensitive_variables()
def complete(
    endpoint: str,
    model_name: str,
    api_key: str,
    system: str,
    prompt: str,
    *,
    max_tokens: int = 1000,
    provider: str = Provider.OTHER,
    usage: dict | None = None,
    schema: dict | None = None,
    low_reasoning: bool = False,
    timeout: int = 30,
    max_response_bytes: int = 128 * 1024,
) -> str:
    url = parse_endpoint(resolve_endpoint(provider, endpoint))
    connection = None
    deadline = monotonic() + timeout
    try:
        connection = _PublicHTTPSConnection(url.hostname.encode("idna").decode("ascii"), timeout=min(timeout, 30))
        payload: dict = {"model": model_name, "messages": [{"role": "user", "content": prompt}]}
        headers = {"Content-Type": "application/json"}
        if provider == Provider.ANTHROPIC:
            payload.update(system=system, max_tokens=max_tokens)
            headers.update({"x-api-key": api_key, "anthropic-version": "2023-06-01"})
        else:
            token_field = "max_completion_tokens" if provider in (Provider.OPENAI, Provider.GROQ) else "max_tokens"
            payload[token_field] = max_tokens
            payload["messages"].insert(0, {"role": "system", "content": system})
            headers["Authorization"] = f"Bearer {api_key}"
            if schema and provider in (Provider.OPENAI, Provider.GEMINI, Provider.XAI):
                payload["response_format"] = {"type": "json_object"}
            if provider == Provider.GROQ and model_name in ("openai/gpt-oss-20b", "openai/gpt-oss-120b"):
                if schema:
                    payload.update(
                        response_format={
                            "type": "json_schema",
                            "json_schema": {"name": "survey_ai_response", "strict": True, "schema": schema},
                        },
                        include_reasoning=False,
                    )
                if low_reasoning:
                    payload["reasoning_effort"] = "low"
        connection.request("POST", url.path, body=json.dumps(payload).encode(), headers=headers)
        with connection.getresponse() as response:
            if response.status != 200:
                raise ProviderError(f"The provider returned HTTP {response.status}.", status_code=response.status)
            raw = bytearray()
            while True:
                if monotonic() >= deadline:
                    raise TimeoutError
                chunk = response.read1(8192)
                if not chunk:
                    break
                raw.extend(chunk)
                if len(raw) > max_response_bytes:
                    raise ValueError("Provider response too large")
        result = json.loads(raw)
        if not isinstance(result, dict):
            raise ValueError("Invalid provider response")
        tokens = result.get("usage")
        token_fields = (
            ("input_tokens", "output_tokens") if provider == Provider.ANTHROPIC
            else ("prompt_tokens", "completion_tokens")
        )
        if usage is not None and isinstance(tokens, dict):
            for key, field in zip(("input_tokens", "output_tokens"), token_fields):
                count = tokens.get(field)
                if type(count) is int and 0 <= count <= 2**31 - 1:
                    usage[key] = count
            details = tokens.get("completion_tokens_details")
            if isinstance(details, dict):
                reasoning = details.get("reasoning_tokens")
                if type(reasoning) is int and 0 <= reasoning <= usage.get("output_tokens", -1):
                    usage["reasoning_tokens"] = reasoning
        if provider == Provider.ANTHROPIC:
            text = "".join(block["text"] for block in result["content"] if block["type"] == "text")
        else:
            text = result["choices"][0]["message"]["content"]
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Empty provider response")
        return text.strip()
    except ProviderError:
        raise
    except (OSError, http.client.HTTPException, ValueError, KeyError, IndexError, TypeError, TimeoutError):
        raise ProviderError("The configured provider could not complete the request.") from None
    finally:
        if connection is not None:
            connection.close()
