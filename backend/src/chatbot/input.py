"""Validate Chatbot text and JSON and redact recognizable PII identifiers."""

import re
import unicodedata

from django.views.decorators.debug import sensitive_variables

MAX_BODY_BYTES = 8192
MAX_QUESTION_LENGTH = 1000
MAX_SEARCH_TERMS = 10
MAX_TERM_LENGTH = 80

BIDI_CONTROLS = frozenset("\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")
PRIVATE_IDENTIFIERS = re.compile(
    r"https?://[^\s<>]+|\bwww\.[^\s<>]+"
    r"|(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}\b"
    r"|(?<![\w@.])(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}\b(?:/[^\s<>]*)?"
    r"|\b(?:patient|account|user|respondent)(?:\s+id|\s+number|\s*#)\s*[:=#-]?\s*[a-z0-9][a-z0-9_-]*"
    r"|(?<!\w)(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?|\d{2,4}[ .-])?\d{3,5}[ .-]?\d{4,5}(?!\w)",
    re.I,
)


@sensitive_variables()
def unique_json_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError("Duplicate JSON fields")
    return fields


def has_unsafe_controls(value: str) -> bool:
    return any(
        char in BIDI_CONTROLS or (unicodedata.category(char) in {"Cc", "Cs"} and char not in "\t\r\n")
        for char in value
    )


def validate_question(value: str) -> str:
    if not isinstance(value, str) or len(value) > MAX_QUESTION_LENGTH or has_unsafe_controls(value):
        raise ValueError("Invalid question")
    question = " ".join(unicodedata.normalize("NFC", value).split())
    if not question or len(question) > MAX_QUESTION_LENGTH:
        raise ValueError("Invalid question")
    return question


def redact_text_for_llm(text: str) -> str:
    """Masks emails, phone numbers, URLs, and labeled IDs before transmission to external LLMs."""
    if not text:
        return ""
    return PRIVATE_IDENTIFIERS.sub("[redacted]", text)


def redact_question(question: str) -> str:
    return redact_text_for_llm(question)
