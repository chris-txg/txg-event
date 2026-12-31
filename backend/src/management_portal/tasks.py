from datetime import datetime, time, timedelta
from uuid import NAMESPACE_URL, uuid5

from celery import shared_task
from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from accounts.models import Notification, NotificationCategory, User
from management_portal.models import PartnerSubscription
from management_portal.subscriptions import (
    AUDIENCES,
    GATEWAY_CHECKOUT,
    expire_paid_subscriptions,
    expiring_paid_subscriptions,
)


EXPIRY_REMINDER_DAYS = 7
EXPIRY_EMAIL_DAYS = 3


@shared_task(ignore_result=True, time_limit=300, soft_time_limit=240)
def expire_paid_partner_subscriptions():
    user_ids = expiring_paid_subscriptions().order_by().values_list("user_id", flat=True).distinct()
    for user_id in user_ids.iterator():
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=user_id)
            expire_paid_subscriptions(user)


@shared_task(ignore_result=True)
def send_plan_expiry_reminders():
    now = timezone.now()
    billing_timezone = timezone.get_default_timezone()
    today = timezone.localdate(now, billing_timezone)
    window_end = datetime.combine(today + timedelta(days=EXPIRY_REMINDER_DAYS), time.min, tzinfo=billing_timezone)
    covering_renewal = PartnerSubscription.objects.filter(
        user_id=OuterRef("user_id"),
        status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.SCHEDULED),
        is_test=False,
        paid_cycles__gt=0,
        checkout_cancelled_at__isnull=True,
        razorpay_refund_id__isnull=True,
        current_period_start__lte=OuterRef("current_period_end"),
        current_period_end__gt=OuterRef("current_period_end"),
    )
    eligible = (
        PartnerSubscription.objects.filter(
            status=PartnerSubscription.Status.ACTIVE,
            is_test=False,
            user__user_type__in=AUDIENCES,
            user__is_active=True,
            current_period_end__gt=now,
            current_period_end__lt=window_end,
        )
        .filter(Q(razorpay_subscription_id__isnull=True) | Q(cancel_at_period_end=True))
        .filter(~GATEWAY_CHECKOUT | Q(paid_cycles__gt=0))
        .filter(~Exists(covering_renewal))
        .order_by()
    )
    for subscription_id, user_id in eligible.values_list("pk", "user_id").iterator():
        # Checkout locks the same user before recording a paid renewal.
        with transaction.atomic():
            User.objects.select_for_update().get(pk=user_id)
            checked_at = timezone.now()
            plan = eligible.filter(pk=subscription_id, current_period_end__gt=checked_at).values(
                "plan_name", "price", "current_period_end"
            ).first()
            if plan is None:
                continue

            period_end = timezone.localtime(plan["current_period_end"], billing_timezone)
            reminder_date = timezone.localdate(checked_at, billing_timezone)
            days_remaining = (period_end.date() - reminder_date).days
            if not 0 <= days_remaining < EXPIRY_REMINDER_DAYS:
                continue
            if days_remaining == 0:
                expiry_notice = "expires today"
            elif days_remaining == 1:
                expiry_notice = "expires tomorrow"
            else:
                expiry_notice = f"expires in {days_remaining} days"

            # The primary key keeps repeated runs from creating duplicates.
            reminder_id = uuid5(NAMESPACE_URL, f"urn:txg-event:plan-expiry:{subscription_id}:{reminder_date.isoformat()}")
            expiry = period_end.strftime("%d %b %Y, %I:%M %p %Z")
            send_email = days_remaining == EXPIRY_EMAIL_DAYS and plan["price"] > 0
            Notification.objects.get_or_create(
                pk=reminder_id,
                defaults={
                    "recipient_id": user_id,
                    "category": NotificationCategory.BILLING,
                    "title": f"{plan['plan_name']} {expiry_notice}",
                    "message": f"Your plan expires on {expiry}. Visit Pricing to review your plan options.",
                    "link": "/pricing",
                    "email_next_attempt_at": checked_at if send_email else None,
                },
            )
