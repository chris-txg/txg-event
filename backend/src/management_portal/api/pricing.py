from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.fields import DateTimeField

from accounts.models import UserType
from management_portal.host_credits import remaining_host_credits
from management_portal.models import HostPricing, PartnerCategory, PartnerPlan, PartnerSubscription
from management_portal.subscriptions import (
    AUDIENCES,
    GATEWAY_CHECKOUT,
    checkout_available,
    expired_subscriptions,
    has_used_free_plan,
    is_valid_subscription,
    open_subscriptions,
    published_partner_plans,
)
from projects.location_coverage import host_location_error

from .serializers import HostPricingSerializer, PartnerPlanSerializer, PartnerSubscriptionSerializer


def paid_activation_date(subscription):
    if not subscription.paid_cycles or subscription.checkout_cancelled_at or subscription.razorpay_refund_id:
        return None
    if subscription.current_period_start:
        return subscription.current_period_start
    if not subscription.current_period_end:
        return None
    # Older paid plans only recorded their expiry. Use it when it represents a full
    # billing period, and leave ambiguous historical activations unclassified.
    period_end = timezone.localtime(subscription.current_period_end, timezone.get_default_timezone())
    start = period_end - relativedelta(months=subscription.billing_period_months)
    return start if start >= subscription.created_at else None


def subscription_history(recent, expired_ids):
    by_id = {item.pk: item for item in recent}
    activations = [(paid_activation_date(item), item) for item in recent]
    activations = sorted((pair for pair in activations if pair[0]), key=lambda pair: pair[0])
    replacements = {}
    for activated_at, replacement in activations:
        previous = by_id.get(replacement.replaces_subscription_id)
        if previous is None and replacement.replaces_subscription_id is None:
            # Free-to-paid upgrades before replacement links were recorded kept the
            # original free expiry. The first paid activation inside that period is its upgrade.
            previous = next((item for item in recent if (
                item.price == 0 and item.status == PartnerSubscription.Status.ENDED
                and item.current_period_end and item.created_at <= activated_at < item.current_period_end
            )), None)
        if previous and previous.status == PartnerSubscription.Status.ENDED and (
            replacement.renewal_mode or previous.current_period_end is None or activated_at <= previous.current_period_end
        ):
            replacements.setdefault(previous.pk, {
                "kind": "upgraded" if previous.price == 0 else "renewed" if replacement.renewal_mode and previous.plan_id == replacement.plan_id else "switched",
                "plan_name": replacement.plan_name,
                "replaced_at": DateTimeField().to_representation(activated_at),
            })

    return [
        {
            **PartnerSubscriptionSerializer(item).data,
            "replacement": replacements.get(item.pk),
            "expired": item.pk in expired_ids and item.pk not in replacements,
        }
        for item in recent
    ]


def dashboard_pricing_data(user):
    if user.user_type == UserType.CUSTOMER:
        pricing = HostPricing.get_current()
        return {
            "kind": "host",
            "pricing": HostPricingSerializer(pricing).data,
            "remaining_credits": remaining_host_credits(user, pricing.signup_credits),
            "event_creation_location_error": host_location_error(user),
        }
    if user.user_type not in AUDIENCES:
        raise PermissionDenied("Pricing is available for Host and partner accounts.")

    audience = AUDIENCES[user.user_type]
    plans = published_partner_plans(audience)
    subscriptions = list(open_subscriptions(user).select_related("plan", "replaces_subscription"))
    current = next((item for item in subscriptions if is_valid_subscription(item)), None)
    if current is None:
        current = next((item for item in subscriptions if item.status in (PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.PAST_DUE)), None)
    pending = next((item for item in subscriptions if item.status == PartnerSubscription.Status.PENDING), None)
    scheduled = next((item for item in subscriptions if item.status == PartnerSubscription.Status.SCHEDULED and item != current), None)
    activated_directly = ~GATEWAY_CHECKOUT & Q(status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.ENDED))
    recent = list(PartnerSubscription.objects.filter(user=user, is_test=False).filter(
        activated_directly | Q(paid_cycles__gt=0) | Q(razorpay_refund_id__isnull=False),
    ).select_related("replaces_subscription").order_by("-created_at", "-pk")[:25])
    expired_ids = set(PartnerSubscription.objects.filter(
        expired_subscriptions(), pk__in=[item.pk for item in recent],
    ).values_list("pk", flat=True))
    for item in recent:
        if item.pk in expired_ids:
            item.status = PartnerSubscription.Status.ENDED
    return {
        "kind": "event_manager" if user.user_type == UserType.EVENT_MANAGER else "service_provider",
        "plans": PartnerPlanSerializer(plans, many=True).data,
        "current_subscription": {
            **PartnerSubscriptionSerializer(current).data,
            "status": PartnerSubscription.Status.ACTIVE if current.status == PartnerSubscription.Status.SCHEDULED else current.status,
            "monthly_quote_limit": current.plan.monthly_quote_limit,
        } if current else None,
        "pending_subscription": PartnerSubscriptionSerializer(pending).data if pending else None,
        "scheduled_subscription": PartnerSubscriptionSerializer(scheduled).data if scheduled else None,
        "recent_subscriptions": subscription_history(recent, expired_ids),
        "has_valid_subscription": any(is_valid_subscription(item) for item in subscriptions),
        "has_used_free_plan": has_used_free_plan(user),
        "paid_plans_coming_soon": settings.VENDOR_BASIC_ONLY,
        "checkout_available": checkout_available(),
    }


def signup_options_data():
    pricing = HostPricing.get_current()
    partners = {}
    for audience, category_flag in (
        (PartnerPlan.Audience.EVENT_MANAGERS, "for_event_managers"),
        (PartnerPlan.Audience.SERVICE_PROVIDERS, "for_service_providers"),
    ):
        categories = PartnerCategory.objects.filter(is_active=True, **{category_flag: True}).values("id", "name")
        plans = list(published_partner_plans(audience).order_by("price", "name", "pk").values(
            "id", "name", "price", "billing_period_months", "monthly_quote_limit",
        ))
        automatic_plan = next((plan for plan in plans if plan["price"] == 0), None) if settings.VENDOR_BASIC_ONLY else None
        partners[audience] = {
            "categories": list(categories),
            "plans": [{**plan, "price": str(plan["price"])} for plan in plans],
            "paid_plans_coming_soon": settings.VENDOR_BASIC_ONLY,
            "automatic_plan": {
                "id": automatic_plan["id"],
                "name": automatic_plan["name"],
                "quotation_credits": automatic_plan["monthly_quote_limit"],
            } if automatic_plan else None,
        }
    return {"host_pricing": HostPricingSerializer(pricing).data, "partners": partners}
