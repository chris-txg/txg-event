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
    if subscription and subscription.current_period_end and now >= subscription.current_period_end:
        subscription = None

    period_start = period_end = None
    used = limit = 0
    if subscription:
        period_end = subscription.current_period_end
        period_start = subscription.current_period_start or subscription.created_at
        # Older paid subscriptions recorded the checkout creation time and expiry,
        # but not the time when the paid period began.
        if subscription.current_period_start is None and period_end and (
            subscription.razorpay_subscription_id or subscription.razorpay_payment_link_id or subscription.razorpay_order_id
        ):
            local_end = timezone.localtime(period_end, timezone.get_default_timezone())
            period_start = max(period_start, local_end - relativedelta(months=subscription.billing_period_months))

        submissions = AuditLog.objects.filter(
            actor=user, action=AuditAction.MARKETPLACE_SUBMISSION, timestamp__gte=period_start,
        )
        if period_end:
            submissions = submissions.filter(timestamp__lt=period_end)
        used = submissions.count()
        limit = subscription.plan.monthly_quote_limit

    return {
        "has_active_plan": subscription is not None,
        "monthly_limit": limit,
        "used": used,
        "remaining": None if limit is None else max(0, limit - used),
        "period_start": period_start,
        "period_end": period_end,
    }
