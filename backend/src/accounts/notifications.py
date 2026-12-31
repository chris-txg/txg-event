import logging
from typing import Any, Iterable

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import Notification, NotificationCategory, User, UserType

logger = logging.getLogger(__name__)
INQUIRY_NOTIFICATION_MESSAGE = "Open Inquiries to view the details."


def create_notification(
    *,
    recipient: User | None = None,
    recipient_id: Any = None,
    category: str = NotificationCategory.ACCOUNT,
    title: str,
    message: str = "",
    link: str = "",
    metadata: dict[str, Any] | None = None,
    email: bool = False,
) -> Notification | None:
    """
    Create an in-app notification and optionally queue it for email delivery.
    """
    target_id = recipient.pk if recipient is not None else recipient_id
    if not target_id:
        return None
    try:
        with transaction.atomic():
            return Notification.objects.create(
                recipient_id=target_id,
                category=category,
                title=(title or "")[:180],
                message=(message or "")[:2000],
                link=(link or "")[:500],
                metadata=metadata or {},
                email_next_attempt_at=timezone.now() if email else None,
            )
    except Exception:
        logger.exception("Failed creating notification '%s' for user %s", title, target_id)
        if email:
            raise
        return None


def bulk_create_notifications(
    *,
    recipient_ids: Iterable[Any],
    category: str,
    title: str,
    message: str = "",
    link: str = "",
    metadata: dict[str, Any] | None = None,
) -> int:
    """
    Bulk-create identical notifications for multiple users in batches of 500.
    """
    unique_ids = list({uid for uid in recipient_ids if uid})
    if not unique_ids:
        return 0
    try:
        objs = [
            Notification(
                recipient_id=uid,
                category=category,
                title=(title or "")[:180],
                message=(message or "")[:2000],
                link=(link or "")[:500],
                metadata=metadata or {},
            )
            for uid in unique_ids
        ]
        Notification.objects.bulk_create(objs, batch_size=500)
        return len(objs)
    except Exception:
        logger.exception("Failed bulk creating notification '%s' for %d users", title, len(unique_ids))
        return 0


def notify_matching_partners_for_new_event(project: Any) -> int:
    """
    Notify active Service Providers and Event Managers whose city or active
    categories match a newly published EventProject in the Event Marketplace.
    """
    try:
        city = (project.event_city or "").strip()
        category_terms: set[str] = set()
        if project.event_category:
            category_terms.add(project.event_category.strip())
        if isinstance(project.required_services, list):
            for svc in project.required_services:
                if isinstance(svc, str) and svc.strip():
                    category_terms.add(svc.strip())

        match_q = Q()
        if city:
            match_q |= Q(vendor_profile__city__iexact=city)
        for term in category_terms:
            match_q |= Q(partner_categories__name__iexact=term, partner_categories__is_active=True)

        if not match_q:
            return 0

        partner_ids = list(
            User.objects.filter(
                user_type__in=(UserType.VENDOR, UserType.EVENT_MANAGER),
                is_active=True,
            )
            .exclude(pk=project.owner_id)
            .filter(match_q)
            .values_list("id", flat=True)
            .distinct()[:500]
        )
        if not partner_ids:
            return 0

        loc_parts = [p for p in [project.event_city, project.event_state] if p]
        loc_text = f" in {', '.join(loc_parts)}" if loc_parts else ""
        return bulk_create_notifications(
            recipient_ids=partner_ids,
            category=NotificationCategory.MARKETPLACE,
            title=f"New matching event: {project.project_name}",
            message=f"A new event{loc_text} has been posted in the Event Marketplace.",
            link=f"/event-marketplace/{project.id}",
            metadata={"project_id": str(project.id)},
        )
    except Exception:
        logger.exception("Failed notifying matching partners for project %s", getattr(project, "id", None))
        return 0
