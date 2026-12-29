from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any

from rest_framework import status


class BudgetCheckFailure(Exception):
    """
    Domain exception raised inside a `transaction.atomic()` block when a
    quotation or agreed budget violates the linked EventProject's budget cap.
    Raising this rolls back the open transaction cleanly, and the enclosing
    DRF view catches it to return `Response(exc.payload, status=exc.status_code)`.
    """

    def __init__(self, payload: dict[str, Any], status_code: int = status.HTTP_409_CONFLICT) -> None:
        self.payload = payload
        self.status_code = status_code
        super().__init__(str(payload.get("detail", "Budget check failed")))


def parse_target_budget_decimal(budget_range: str | None) -> Decimal:
    if not budget_range:
        return Decimal("0")
    matches = re.findall(r"\d[\d,]*(?:\.\d+)?", str(budget_range))
    nums: list[Decimal] = []
    for raw in matches:
        try:
            val = Decimal(raw.replace(",", ""))
            if val > 0:
                nums.append(val)
        except InvalidOperation:
            continue
    return max(nums) if nums else Decimal("0")


def format_decimal_plain(value: Decimal | float | int | str) -> str:
    normalized = Decimal(str(value)).normalize()
    text = format(normalized, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def format_increased_budget_range(existing_range: str | None, new_target: Decimal) -> str:
    new_str = format_decimal_plain(new_target)
    if not existing_range:
        return new_str
    matches = re.findall(r"\d[\d,]*(?:\.\d+)?", str(existing_range))
    if len(matches) >= 2:
        try:
            low = Decimal(matches[0].replace(",", ""))
            if low > 0 and low < new_target:
                return f"{format_decimal_plain(low)} - {new_str}"
        except InvalidOperation:
            pass
    return new_str


def record_project_budget_change(
    project: Any,
    old_range: str | None,
    new_range: str | None,
    reason: str,
) -> bool:
    """
    Appends an audit entry to `project.budget_change_history` whenever a
    project's `estimated_budget_range` actually changes, while preserving
    `project.initial_budget_range` as the starting baseline.
    """
    from django.utils import timezone

    old_clean = (old_range or "").strip()
    new_clean = (new_range or "").strip()
    if old_clean == new_clean or (not old_clean and not new_clean):
        return False

    if not (project.initial_budget_range or "").strip() and old_clean:
        project.initial_budget_range = old_clean

    old_target = parse_target_budget_decimal(old_clean)
    new_target = parse_target_budget_decimal(new_clean)
    delta = float(new_target - old_target)

    history = list(project.budget_change_history or [])
    history.append(
        {
            "old_budget": old_clean,
            "new_budget": new_clean,
            "old_target": float(old_target),
            "new_target": float(new_target),
            "delta": delta,
            "reason": reason,
            "changed_at": timezone.now().isoformat(),
        }
    )
    project.budget_change_history = history
    return True


def enforce_event_budget_for_amount(
    *,
    project_id: Any,
    quotation_amount: Decimal,
    actor_user: Any,
    is_vendor: bool,
    increase_budget: bool,
    new_budget: Decimal | None,
    mode: str,
    exclude_partner_id: Any = None,
    exclude_assignment_id: Any = None,
    inquiry: Any = None,
) -> float | None:
    """
    Validates that `quotation_amount` fits within the linked EventProject's target
    budget (accounting for budgets already agreed with other vendors).
    Must be called inside `transaction.atomic()`.

    Returns the new event target budget (float) if the host chose to increase it,
    or `None` if the quotation already fits within the existing budget.
    Raises `BudgetCheckFailure` with HTTP 409 (BUDGET_EXCEEDED) or HTTP 400 (BUDGET_TOO_LOW).
    """
    from accounts.models import VendorInquiry
    from projects.models import EventProject, EventVendor

    if not project_id or quotation_amount is None or quotation_amount <= 0:
        return None

    project = EventProject.objects.select_for_update().filter(pk=project_id).first()
    if project is None:
        return None

    target_budget = parse_target_budget_decimal(project.estimated_budget_range)
    if target_budget <= 0:
        return None

    project_assignments = list(
        EventVendor.objects.select_for_update().filter(project_id=project.id)
    )

    def _is_same_slot(assignment: EventVendor) -> bool:
        if exclude_assignment_id is not None and assignment.id == exclude_assignment_id:
            return True
        if exclude_partner_id is not None and assignment.partner_id == exclude_partner_id:
            return True
        return False

    other_allocated = sum(
        (
            a.agreed_budget
            for a in project_assignments
            if a.agreed_budget is not None and not _is_same_slot(a)
        ),
        Decimal("0"),
    )
    projected_total = other_allocated + quotation_amount
    if projected_total <= target_budget:
        return None

    shortfall = projected_total - target_budget
    remaining_budget = max(Decimal("0"), target_budget - other_allocated)
    can_increase = (not is_vendor) and (project.owner_id == actor_user.pk)

    if can_increase and increase_budget:
        desired_budget = new_budget if new_budget is not None else projected_total
        if desired_budget < projected_total:
            raise BudgetCheckFailure(
                {
                    "code": "BUDGET_TOO_LOW",
                    "detail": (
                        f"New event budget must be at least ₹{projected_total:,.0f} "
                        f"to cover this amount and existing vendor allocations."
                    ),
                    "minimum_required_budget": float(projected_total),
                },
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        old_budget_range = project.estimated_budget_range
        new_budget_range = format_increased_budget_range(old_budget_range, desired_budget)
        change_reason = {
            "accept": "Increased to accept quotation",
            "send": "Increased to send quotation",
            "save": "Increased while updating vendor budget",
        }.get(mode, "Increased event budget")
        record_project_budget_change(project, old_budget_range, new_budget_range, change_reason)
        project.estimated_budget_range = new_budget_range
        project.save(
            update_fields=[
                "estimated_budget_range",
                "initial_budget_range",
                "budget_change_history",
                "updated_at",
            ]
        )

        formatted_inquiry_budget = f"{project.currency} {project.estimated_budget_range}".strip()[:100]
        VendorInquiry.objects.filter(project_id=project.id).exclude(
            estimated_budget=formatted_inquiry_budget
        ).update(estimated_budget=formatted_inquiry_budget)
        if inquiry is not None:
            inquiry.estimated_budget = formatted_inquiry_budget

        return float(desired_budget)

    if can_increase:
        verb = {"send": "Sending", "save": "Saving", "accept": "Accepting"}.get(mode, "Accepting")
        noun = "this agreed budget" if mode == "save" else "this quotation"
        raise BudgetCheckFailure(
            {
                "code": "BUDGET_EXCEEDED",
                "can_increase_budget": True,
                "detail": (
                    f"{verb} {noun} (₹{quotation_amount:,.0f}) exceeds your event "
                    f"budget of ₹{target_budget:,.0f} by ₹{shortfall:,.0f}."
                ),
                "quotation_amount": float(quotation_amount),
                "target_budget": float(target_budget),
                "other_allocated_budget": float(other_allocated),
                "projected_total_budget": float(projected_total),
                "remaining_budget": float(remaining_budget),
                "shortfall": float(shortfall),
                "minimum_required_budget": float(projected_total),
            },
            status_code=status.HTTP_409_CONFLICT,
        )

    # Vendor cannot edit the host's budget; avoid leaking exact host budget figures
    raise BudgetCheckFailure(
        {
            "code": "BUDGET_EXCEEDED",
            "can_increase_budget": False,
            "detail": (
                "This quotation exceeds the event host's remaining budget and cannot be "
                "accepted right now. You can decline it or ask the host to increase their budget."
            ),
            "quotation_amount": float(quotation_amount),
        },
        status_code=status.HTTP_409_CONFLICT,
    )
