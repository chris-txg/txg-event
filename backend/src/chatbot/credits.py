"""Token-weighted AI credit accounting, reservation, settlement, and audit ledger."""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from typing import Any

from django.conf import settings
from django.db import transaction

from survey.models import Survey

from .models import AICreditTransaction

logger = logging.getLogger(__name__)

CHARS_PER_TOKEN = 4


class InsufficientAICreditsError(Exception):
    """Raised when a survey has exhausted its remaining AI credits."""

    def __init__(self, message: str, *, balance: dict[str, int]) -> None:
        super().__init__(message)
        self.balance = balance


@dataclass(frozen=True)
class CreditCalculation:
    credits: int
    input_tokens: int
    output_tokens: int
    weighted_tokens: int
    tokens_estimated: bool


def get_output_token_weight() -> int:
    return max(1, int(getattr(settings, "AI_OUTPUT_TOKEN_WEIGHT", 4)))


def get_weighted_tokens_per_credit() -> int:
    return max(1, int(getattr(settings, "AI_WEIGHTED_TOKENS_PER_CREDIT", 2000)))


def get_credit_summary(survey: Survey) -> dict[str, int]:
    allocated = int(getattr(survey, "ai_credits_allocated", 0) or 0)
    used = int(getattr(survey, "ai_credits_used", 0) or 0)
    return {
        "allocated": allocated,
        "used": used,
        "remaining": max(0, allocated - used),
    }


def calculate_weighted_credits(metrics: dict[str, Any]) -> CreditCalculation:
    """
    Compute AI credit cost from input/output tokens:
        weighted_tokens = input_tokens + (output_tokens * output_weight)
        credits = max(1, ceil(weighted_tokens / weighted_tokens_per_credit))

    Falls back to character-based estimation (~4 chars/token) whenever any provider
    call omits usage token counts (`unreported_tokens=True` or 0 tokens with non-empty chars).
    """
    reported_in = max(0, int(metrics.get("input_tokens") or 0))
    reported_out = max(0, int(metrics.get("output_tokens") or 0))
    in_chars = max(0, int(metrics.get("input_chars") or 0))
    out_chars = max(0, int(metrics.get("output_chars") or 0))
    unreported_in_chars = max(0, int(metrics.get("unreported_input_chars") or 0))
    unreported_out_chars = max(0, int(metrics.get("unreported_output_chars") or 0))
    unreported = bool(metrics.get("unreported_tokens"))

    tokens_estimated = False
    eff_in = reported_in
    eff_out = reported_out

    if unreported or (reported_in == 0 and reported_out == 0 and (in_chars > 0 or out_chars > 0)):
        fallback_in_chars = unreported_in_chars if unreported_in_chars > 0 else (in_chars if reported_in == 0 else 0)
        fallback_out_chars = unreported_out_chars if unreported_out_chars > 0 else (out_chars if reported_out == 0 else 0)
        if fallback_in_chars > 0:
            eff_in += math.ceil(fallback_in_chars / CHARS_PER_TOKEN)
            tokens_estimated = True
        if fallback_out_chars > 0:
            eff_out += math.ceil(fallback_out_chars / CHARS_PER_TOKEN)
            tokens_estimated = True

    output_weight = get_output_token_weight()
    tokens_per_credit = get_weighted_tokens_per_credit()
    weighted_tokens = eff_in + (eff_out * output_weight)
    credits = max(1, math.ceil(weighted_tokens / tokens_per_credit)) if weighted_tokens > 0 else 1

    return CreditCalculation(
        credits=credits,
        input_tokens=eff_in,
        output_tokens=eff_out,
        weighted_tokens=weighted_tokens,
        tokens_estimated=tokens_estimated,
    )


def grant_plan_credits_for_survey(
    survey: Survey,
    *,
    actor: Any = None,
    note: str = "",
) -> int:
    """
    Idempotently allocate or upgrade AI credits for a survey based on its pricing plan.
    Returns the delta granted (0 if already allocated at or above plan limit).
    """
    with transaction.atomic():
        locked = Survey.objects.select_for_update().get(id=survey.id)
        if locked.pricing_option_id is not None:
            target_limit = int(locked.pricing_option.ai_credits_limit)
        else:
            target_limit = 250 if locked.is_paid else 25

        if target_limit <= locked.ai_credits_allocated:
            return 0

        delta = target_limit - locked.ai_credits_allocated
        locked.ai_credits_allocated = target_limit
        locked.save(update_fields=["ai_credits_allocated", "updated_at"])

        AICreditTransaction.objects.create(
            survey=locked,
            user=actor,
            action=AICreditTransaction.Action.GRANT,
            credits_delta=delta,
            balance_after=locked.ai_credits_remaining,
            note=(note or f"Allocated {target_limit} credits from plan")[:255],
        )
        return delta


def reserve_credits(
    survey_id: Any,
    user: Any = None,
    *,
    min_hold: int = 1,
    reference_id: str = "",
    note: str = "AI usage hold",
) -> tuple[dict[str, int], int]:
    """
    Atomically check remaining credits and place a temporary hold before external LLM I/O.
    Lock is released immediately upon exit of the atomic block (never held during HTTPS calls).
    """
    with transaction.atomic():
        locked = Survey.objects.select_for_update().get(id=survey_id)
        remaining = locked.ai_credits_remaining
        if remaining < min_hold:
            raise InsufficientAICreditsError(
                "AI credits have been exhausted for this survey. Contact support to continue using AI analysis.",
                balance=get_credit_summary(locked),
            )

        locked.ai_credits_used += min_hold
        locked.save(update_fields=["ai_credits_used", "updated_at"])
        balance = get_credit_summary(locked)

        AICreditTransaction.objects.create(
            survey=locked,
            user=user,
            action=AICreditTransaction.Action.HOLD,
            credits_delta=-min_hold,
            balance_after=balance["remaining"],
            reference_id=str(reference_id)[:64],
            note=note[:255],
        )
        return balance, min_hold


def settle_credits(
    survey_id: Any,
    user: Any = None,
    *,
    held_amount: int,
    calc: CreditCalculation,
    reference_id: str = "",
    note: str = "Weighted token usage settlement",
) -> dict[str, int]:
    """
    Reconcile actual weighted token cost against held credits.
    If the final LLM response exceeds remaining credits (e.g. 1 credit left and AI outputs 4000 tokens),
    the charge is clamped to available remaining credits so balance settles cleanly to 0 without blocking
    delivery of the generated response.
    """
    with transaction.atomic():
        locked = Survey.objects.select_for_update().get(id=survey_id)
        net_needed = calc.credits - held_amount
        clamped = False

        if net_needed > 0:
            available = locked.ai_credits_remaining
            actual_extra = min(available, net_needed)
            clamped = actual_extra < net_needed
            if actual_extra > 0:
                locked.ai_credits_used += actual_extra
                locked.save(update_fields=["ai_credits_used", "updated_at"])
            delta = -actual_extra
        elif net_needed < 0:
            refund_part = min(locked.ai_credits_used, abs(net_needed))
            if refund_part > 0:
                locked.ai_credits_used -= refund_part
                locked.save(update_fields=["ai_credits_used", "updated_at"])
            delta = refund_part
        else:
            delta = 0

        balance = get_credit_summary(locked)
        tx_note = note
        if clamped:
            tx_note = f"{note} (clamped at 0 remaining; weighted cost {calc.credits} credits)"

        AICreditTransaction.objects.create(
            survey=locked,
            user=user,
            action=AICreditTransaction.Action.SETTLE,
            credits_delta=delta,
            balance_after=balance["remaining"],
            input_tokens=calc.input_tokens,
            output_tokens=calc.output_tokens,
            weighted_tokens=calc.weighted_tokens,
            tokens_estimated=calc.tokens_estimated,
            reference_id=str(reference_id)[:64],
            note=tx_note[:255],
        )
        return balance


def refund_credits(
    survey_id: Any,
    user: Any = None,
    *,
    held_amount: int,
    reference_id: str = "",
    note: str = "Refund on AI provider failure",
) -> dict[str, int]:
    """Refund held credits when an AI call fails before producing an answer."""
    if held_amount <= 0:
        survey = Survey.objects.get(id=survey_id)
        return get_credit_summary(survey)

    with transaction.atomic():
        locked = Survey.objects.select_for_update().get(id=survey_id)
        refund_amount = min(held_amount, locked.ai_credits_used)
        if refund_amount > 0:
            locked.ai_credits_used -= refund_amount
            locked.save(update_fields=["ai_credits_used", "updated_at"])
        balance = get_credit_summary(locked)

        if refund_amount > 0:
            AICreditTransaction.objects.create(
                survey=locked,
                user=user,
                action=AICreditTransaction.Action.REFUND,
                credits_delta=refund_amount,
                balance_after=balance["remaining"],
                reference_id=str(reference_id)[:64],
                note=note[:255],
            )
        return balance
