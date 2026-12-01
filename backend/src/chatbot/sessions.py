"""Store encrypted Survey Chat sessions and bounded conversation history."""

import base64
import logging
from datetime import timedelta
from uuid import UUID, uuid4

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection, models, transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac
from django.views.decorators.debug import sensitive_variables
from redis.exceptions import RedisError

from .history import ConversationHistory, MAX_HISTORY_EXCHANGES, bound_history
from .models import ChatSession, ChatTurn

logger = logging.getLogger(__name__)
RETENTION = timedelta(days=90)
OUTCOME = ChatTurn.Outcome


class TrackingUnavailable(Exception):
    pass


class InvalidConversation(ValueError):
    pass


def _cipher() -> MultiFernet:
    return MultiFernet([
        Fernet(base64.urlsafe_b64encode(
            salted_hmac("chatbot.transcript.encryption", "v1", secret=key, algorithm="sha256").digest()
        ))
        for key in [settings.SECRET_KEY, *getattr(settings, "SECRET_KEY_FALLBACKS", [])]
    ])


@sensitive_variables()
def encrypt_transcript(text: str) -> str:
    return _cipher().encrypt((text or "").encode("utf-8")).decode("ascii")


@sensitive_variables()
def decrypt_transcript(value: str) -> str:
    if not value:
        return ""
    try:
        return _cipher().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, UnicodeError):
        return "Transcript unavailable."


@sensitive_variables()
def begin_turn(
    session_id: UUID | None,
    user_id: UUID,
    survey_id: UUID,
    message: str,
    received,
) -> tuple[UUID, UUID, bool]:
    """
    Creates or validates the ChatSession for (user, survey) and inserts a pending encrypted ChatTurn.
    Returns (session_id, turn_id, is_new_session).
    """
    ciphertext = encrypt_transcript(message)
    is_new_session = session_id is None
    target_session_id = session_id or uuid4()

    with transaction.atomic():
        if is_new_session:
            title_preview = " ".join(message.split())[:80] or "Survey Analysis Chat"
            session = ChatSession.objects.create(
                id=target_session_id,
                user_id=user_id,
                survey_id=survey_id,
                title=title_preview,
                created_at=received,
                updated_at=received,
            )
        else:
            session = (
                ChatSession.objects.select_for_update()
                .filter(pk=target_session_id, user_id=user_id, survey_id=survey_id)
                .first()
            )
            if session is None or session.updated_at <= received - RETENTION:
                raise InvalidConversation("Chat session not found or expired for this survey.")
            if session.updated_at < received:
                session.updated_at = received
                session.save(update_fields=["updated_at"])

        turn = ChatTurn.objects.create(
            session=session,
            message=ciphertext,
            metadata={"trace_version": 1},
            created_at=received,
        )
        return session.id, turn.id, is_new_session


@sensitive_variables()
def load_history(session_id: UUID, user_id: UUID, turn_id: UUID, received) -> ConversationHistory:
    """Read up to MAX_HISTORY_EXCHANGES recent completed provider turns prior to current turn."""
    rows = list(
        ChatTurn.objects.filter(
            session_id=session_id,
            session__user_id=user_id,
            outcome=OUTCOME.PROVIDER,
            created_at__lte=received,
            created_at__gt=received - RETENTION,
        )
        .exclude(pk=turn_id)
        .order_by("-created_at")
        .values_list("message", "answer")[:MAX_HISTORY_EXCHANGES]
    )

    decrypted = []
    for msg_cipher, ans_cipher in rows:
        try:
            if any(not isinstance(val, str) or len(val) > 65536 for val in (msg_cipher, ans_cipher)):
                break
            decrypted.append((decrypt_transcript(msg_cipher), decrypt_transcript(ans_cipher)))
        except Exception:
            break

    history = bound_history(decrypted)
    return ConversationHistory(history.exchanges, history.omitted + len(rows) - len(decrypted))


@sensitive_variables()
def finish_turn(turn_id: UUID, response: dict, metrics: dict) -> None:
    calls = metrics.get("calls", [])
    complete = sum(call["input_tokens"] is not None and call["output_tokens"] is not None for call in calls)
    reported = any(call["input_tokens"] is not None or call["output_tokens"] is not None for call in calls)
    provider = metrics.get("provider", "unconfigured")
    outcome = OUTCOME.LOCAL if provider == "local" else OUTCOME.PROVIDER
    if metrics.get("failed"):
        outcome = OUTCOME.FAILED

    trace = {
        "trace_version": 1,
        "elapsed_ms": metrics.get("elapsed_ms", 0),
        "provider": provider,
        "model": metrics.get("model_name", ""),
        "intent": metrics.get("intent", ""),
        "stages": metrics.get("stages", []),
        "calls": calls,
        "input_tokens": metrics.get("input_tokens", 0),
        "output_tokens": metrics.get("output_tokens", 0),
        "token_status": "complete" if calls and complete == len(calls) else "partial" if reported else "unavailable",
        "cited_responses": response.get("cited_responses", []),
        "follow_ups": response.get("follow_ups", []),
        "facts": response.get("facts", []),
        "error": metrics.get("error", ""),
        "history": metrics.get("history", {}),
    }

    content = response.get("answer", response.get("error", ""))
    ciphertext = encrypt_transcript(content)
    try:
        ChatTurn.objects.filter(pk=turn_id).update(answer=ciphertext, metadata=trace, outcome=outcome)
    except DatabaseError as error:
        logger.warning("Survey chat turn tracking update failed (%s)", type(error).__name__)


def get_session_transcript(session: ChatSession) -> list[dict]:
    """Returns decrypted chronological turns for a session."""
    turns = session.turns.order_by("created_at")
    result = []
    for turn in turns:
        meta = turn.metadata or {}
        result.append({
            "id": str(turn.id),
            "question": decrypt_transcript(turn.message),
            "answer": decrypt_transcript(turn.answer),
            "outcome": turn.outcome,
            "intent": meta.get("intent", ""),
            "facts": meta.get("facts", []),
            "cited_responses": meta.get("cited_responses", []),
            "follow_ups": meta.get("follow_ups", []),
            "elapsed_ms": meta.get("elapsed_ms", 0),
            "created_at": turn.created_at.isoformat(),
        })
    return result


def purge_expired() -> None:
    """Deletes expired turns older than RETENTION in bounded batches."""
    try:
        if not cache.add("chatbot:sessions:purge", True, timeout=300):
            return
        cutoff = timezone.now() - RETENTION
        with transaction.atomic():
            if connection.vendor == "postgresql":
                with connection.cursor() as cursor:
                    cursor.execute("SET LOCAL statement_timeout = '750ms'")
            expired_ids = list(
                ChatTurn.objects.filter(created_at__lte=cutoff)
                .order_by("created_at")
                .values_list("pk", flat=True)[:500]
            )
            if expired_ids:
                ChatTurn.objects.filter(pk__in=expired_ids).delete()
                remaining_turns = ChatTurn.objects.filter(session_id=models.OuterRef("pk"))
                ChatSession.objects.filter(updated_at__lte=cutoff).filter(~models.Exists(remaining_turns)).delete()
    except (DatabaseError, RedisError, OSError) as error:
        logger.warning("Survey chat session cleanup unavailable (%s)", type(error).__name__)
