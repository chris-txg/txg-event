from __future__ import annotations

import hmac
import logging
import re
import secrets
from typing import Any

from django.conf import settings
from django.core.cache import cache
from django.core.mail import send_mail
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner
from django.core.validators import validate_email
from django.core.exceptions import ValidationError as DjangoValidationError

logger = logging.getLogger(__name__)

ACCESS_TOKEN_SALT = "txg-survey-private-access-v1"
ACCESS_TOKEN_MAX_AGE_SECONDS = 2 * 60 * 60  # 2 hours
OTP_TTL_SECONDS = 10 * 60  # 10 minutes
OTP_MAX_ATTEMPTS = 5
DOMAIN_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$")


def _otp_cache_key(survey_id: Any, email: str) -> str:
    env = "dev" if settings.DEBUG else "prod"
    return f"txg:{env}:survey_otp:v1:{survey_id}:{email.lower().strip()}"


def normalize_domains(raw_domains: Any) -> list[str]:
    if not raw_domains:
        return []
    if isinstance(raw_domains, str):
        items = re.split(r"[\s,;]+", raw_domains)
    elif isinstance(raw_domains, list):
        items = [str(item) for item in raw_domains]
    else:
        return []

    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in items:
        dom = raw.strip().lower().lstrip("@")
        if not dom:
            continue
        if not DOMAIN_PATTERN.match(dom):
            raise ValueError(f"Invalid email domain: '{raw.strip()}'. Use a format like company.com.")
        if dom not in seen:
            seen.add(dom)
            cleaned.append(dom)
    return cleaned


def normalize_emails(raw_emails: Any) -> list[str]:
    if not raw_emails:
        return []
    if isinstance(raw_emails, str):
        items = re.split(r"[\s,;]+", raw_emails)
    elif isinstance(raw_emails, list):
        items = [str(item) for item in raw_emails]
    else:
        return []

    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in items:
        em = raw.strip().lower()
        if not em:
            continue
        try:
            validate_email(em)
        except DjangoValidationError as exc:
            raise ValueError(f"Invalid guest email address: '{raw.strip()}'.") from exc
        if em not in seen:
            seen.add(em)
            cleaned.append(em)
    return cleaned


def is_email_allowed_for_survey(survey: Any, email: str) -> bool:
    cleaned = (email or "").strip().lower()
    if "@" not in cleaned:
        return False
    allowed_emails = {str(e).strip().lower() for e in (survey.allowed_emails or [])}
    if cleaned in allowed_emails:
        return True
    domain = cleaned.rsplit("@", 1)[1]
    allowed_domains = {str(d).strip().lower().lstrip("@") for d in (survey.allowed_email_domains or [])}
    return domain in allowed_domains


def verify_survey_passcode(survey: Any, submitted_passcode: str) -> bool:
    expected = (survey.access_passcode or "").strip()
    candidate = (submitted_passcode or "").strip()
    if not expected or not candidate:
        return False
    return hmac.compare_digest(expected, candidate)


def issue_survey_access_token(survey_id: Any, mode: str, verified_email: str = "") -> str:
    signer = TimestampSigner(salt=ACCESS_TOKEN_SALT)
    payload = {
        "sid": str(survey_id),
        "mode": mode,
        "email": (verified_email or "").strip().lower(),
    }
    return signer.sign_object(payload)


def verify_survey_access_token(survey: Any, token: str | None) -> tuple[bool, str]:
    if not token:
        return False, ""
    signer = TimestampSigner(salt=ACCESS_TOKEN_SALT)
    try:
        payload = signer.unsign_object(token.strip(), max_age=ACCESS_TOKEN_MAX_AGE_SECONDS)
    except (BadSignature, SignatureExpired):
        return False, ""

    if not isinstance(payload, dict):
        return False, ""
    if payload.get("sid") != str(survey.id):
        return False, ""
    if payload.get("mode") != survey.private_access_mode:
        return False, ""

    verified_email = str(payload.get("email") or "").strip().lower()
    if survey.private_access_mode == "email_list":
        if not verified_email or not is_email_allowed_for_survey(survey, verified_email):
            return False, ""
    return True, verified_email


def generate_and_send_survey_otp(survey: Any, email: str) -> None:
    cleaned_email = email.strip().lower()
    code = f"{secrets.randbelow(1_000_000):06d}"
    cache.set(
        _otp_cache_key(survey.id, cleaned_email),
        {"code": code, "attempts": 0},
        timeout=OTP_TTL_SECONDS,
    )

    subject = f"Your verification code for '{survey.title}'"
    body = (
        f"Hello,\n\n"
        f"Your 6-digit verification code to access the private survey \"{survey.title}\" is:\n\n"
        f"    {code}\n\n"
        f"This code expires in 10 minutes. If you did not request access to this survey, "
        f"you can safely ignore this email.\n"
    )
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@txgevent.local")
    send_mail(subject, body, from_email, [cleaned_email], fail_silently=False)
    logger.info("Sent private survey OTP for survey %s", survey.id)


def verify_survey_otp(survey: Any, email: str, submitted_code: str) -> tuple[bool, str]:
    cleaned_email = (email or "").strip().lower()
    candidate = (submitted_code or "").strip()
    key = _otp_cache_key(survey.id, cleaned_email)
    record = cache.get(key)

    if not isinstance(record, dict) or "code" not in record:
        return False, "Verification code has expired or was not requested. Please request a new code."

    stored_code = str(record.get("code") or "")
    attempts = int(record.get("attempts") or 0)
    if attempts >= OTP_MAX_ATTEMPTS:
        cache.delete(key)
        return False, "Too many incorrect attempts. Please request a new verification code."

    if not hmac.compare_digest(stored_code, candidate):
        attempts += 1
        if attempts >= OTP_MAX_ATTEMPTS:
            cache.delete(key)
            return False, "Too many incorrect attempts. Please request a new verification code."
        cache.set(key, {"code": stored_code, "attempts": attempts}, timeout=OTP_TTL_SECONDS)
        remaining = OTP_MAX_ATTEMPTS - attempts
        return False, f"Incorrect verification code. {remaining} attempt{'s' if remaining != 1 else ''} remaining."

    cache.delete(key)
    return True, ""
