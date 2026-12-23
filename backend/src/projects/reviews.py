import logging
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from django.db import transaction
from django.db.models import Avg, Count, Q
from django.utils import timezone

from accounts.models import Notification, NotificationCategory, UserType, VendorProfile
from accounts.notifications import create_notification
from projects.models import EventProject, EventVendor, PartnerReview

logger = logging.getLogger(__name__)

VENDOR_QUICK_TAGS: tuple[str, ...] = (
    "On Time",
    "Great Communication",
    "Quality Work",
    "Transparent Pricing",
    "Professional",
    "Flexible & Helpful",
)

EVENT_MANAGER_QUICK_TAGS: tuple[str, ...] = (
    "Strong Coordination",
    "Budget Management",
    "On Time",
    "Great Communication",
    "Creative Planning",
    "Calm Under Pressure",
)

ALLOWED_REVIEW_TAGS: frozenset[str] = frozenset(VENDOR_QUICK_TAGS) | frozenset(EVENT_MANAGER_QUICK_TAGS)


def is_assignment_ratable(assignment: EventVendor) -> bool:
    """
    A partner assignment becomes ratable when:
    - The event is active (not a draft), AND
    - The host manually marked the assignment COMPLETED, OR
    - The assignment is CONFIRMED and the event's proposed_date has passed.
    """
    if assignment.project.status in (EventProject.Status.DRAFT, EventProject.Status.CANCELLED):
        return False
    if assignment.status == EventVendor.BookingStatus.COMPLETED:
        return True
    if assignment.status == EventVendor.BookingStatus.CONFIRMED:
        if assignment.project.status == EventProject.Status.COMPLETED:
            return True
        effective_end = assignment.project.event_end_date or assignment.project.proposed_date
        if effective_end is not None and effective_end < timezone.localdate():
            return True
    return False


def recalculate_vendor_profile_rating(vendor_profile_id: Any) -> VendorProfile | None:
    """
    Atomically recomputes average_rating and rating_count on VendorProfile
    using row-level locking to avoid race conditions under concurrent reviews.
    """
    with transaction.atomic():
        profile = (
            VendorProfile.objects.select_for_update()
            .filter(pk=vendor_profile_id)
            .first()
        )
        if profile is None:
            return None

        agg = PartnerReview.objects.filter(vendor_profile_id=vendor_profile_id).aggregate(
            avg=Avg("rating"),
            cnt=Count("id"),
        )
        count = int(agg["cnt"] or 0)
        avg = agg["avg"]
        if count > 0 and avg is not None:
            rounded = Decimal(str(avg)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            profile.average_rating = rounded
            profile.rating_count = count
        else:
            profile.average_rating = None
            profile.rating_count = 0

        profile.save(update_fields=["average_rating", "rating_count", "updated_at"])
        return profile


def get_host_pending_review_groups(user: Any) -> list[dict[str, Any]]:
    """
    Returns past/completed events owned by `user` that still have at least one
    ratable, unrated partner assignment.
    """
    if not user or not user.is_authenticated:
        return []

    today = timezone.localdate()
    eligible_assignments = (
        EventVendor.objects.filter(
            project__owner=user,
            project__status=EventProject.Status.CREATED,
            review__isnull=True,
        )
        .filter(
            Q(status=EventVendor.BookingStatus.COMPLETED)
            | Q(
                status=EventVendor.BookingStatus.CONFIRMED,
                project__proposed_date__lt=today,
            )
        )
        .select_related("project", "vendor", "partner", "partner__vendor_profile")
        .order_by("-project__proposed_date", "-created_at")
    )

    grouped: dict[str, dict[str, Any]] = {}
    for assignment in eligible_assignments:
        profile = assignment.partner_profile
        if profile is None:
            continue
        proj = assignment.project
        pid = str(proj.id)
        if pid not in grouped:
            grouped[pid] = {
                "project_id": pid,
                "project_name": proj.project_name,
                "proposed_date": proj.proposed_date.isoformat() if proj.proposed_date else None,
                "pending_count": 0,
                "partners": [],
            }
        grouped[pid]["pending_count"] += 1
        grouped[pid]["partners"].append(
            {
                "assignment_id": str(assignment.id),
                "vendor_id": str(profile.id),
                "vendor_name": profile.business_name,
                "partner_type": assignment.partner.user_type if assignment.partner_id else UserType.VENDOR,
                "service_type": assignment.service_type,
                "status": assignment.status,
            }
        )

    return list(grouped.values())


def sync_post_event_rating_notifications(user: Any) -> None:
    """
    Idempotently creates ONE bell notification per wrapped-up event that has
    unrated confirmed/completed partners. Never duplicates reminders for the same event.
    """
    if not user or not user.is_authenticated:
        return
    if getattr(user, "user_type", None) in (UserType.VENDOR, UserType.EVENT_MANAGER):
        return

    try:
        groups = get_host_pending_review_groups(user)
        if not groups:
            return

        existing_project_ids = set(
            Notification.objects.filter(
                recipient=user,
                category=NotificationCategory.PROJECT_REQUEST,
                metadata__has_key="rating_reminder_project_id",
            ).values_list("metadata__rating_reminder_project_id", flat=True)
        )

        for group in groups:
            pid = group["project_id"]
            if pid in existing_project_ids:
                continue
            count = group["pending_count"]
            noun = "partner" if count == 1 else "partners"
            create_notification(
                recipient=user,
                category=NotificationCategory.PROJECT_REQUEST,
                title=f"Rate your {count} {noun} from {group['project_name']}",
                message=(
                    f"{group['project_name']} has wrapped up. Share a quick star rating for your "
                    f"{count} {noun} to help future event hosts."
                ),
                link=f"/projects/{pid}?tab=vendors&rate=1",
                metadata={
                    "rating_reminder_project_id": pid,
                    "project_id": pid,
                    "pending_count": count,
                },
            )
    except Exception:
        logger.exception("Failed syncing post-event rating notifications for user %s", getattr(user, "id", None))
