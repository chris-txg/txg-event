from dateutil.relativedelta import relativedelta
from django.db.models import OuterRef, Subquery
from django.utils import timezone

from accounts.models import AuditAction, AuditLog
from management_portal.subscriptions import AUDIENCES, is_valid_subscription, open_subscriptions
from projects.models import EventVendor


def with_existing_assignment(queryset, user):
    assignment = EventVendor.objects.filter(project=OuterRef("pk"), partner_id=user.pk).order_by()
    return queryset.annotate(
        existing_assignment_id=Subquery(assignment.values("pk")[:1]),
        existing_assignment_status=Subquery(assignment.values("status")[:1]),
    )


def active_partner_subscription(user):
    subscriptions = open_subscriptions(user).filter(plan__audience=AUDIENCES[user.user_type]).select_related("plan")
    return next((subscription for subscription in subscriptions if is_valid_subscription(subscription)), None)


def marketplace_quota(user, subscription, now):
    local_now = timezone.localtime(now, timezone.get_default_timezone())
    period_start = local_now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    period_end = period_start + relativedelta(months=1)
    used = AuditLog.objects.filter(
        actor=user, action=AuditAction.MARKETPLACE_SUBMISSION,
        timestamp__gte=period_start, timestamp__lt=period_end,
    ).count()
    limit = subscription.plan.monthly_quote_limit if subscription else 0
    return {
        "has_active_plan": subscription is not None,
        "monthly_limit": limit,
        "used": used,
        "remaining": None if limit is None else max(0, limit - used),
        "period_start": period_start,
        "period_end": period_end,
    }
