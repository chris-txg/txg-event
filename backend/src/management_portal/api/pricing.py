from django.db.models import Q
from rest_framework.exceptions import PermissionDenied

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
)

from .serializers import HostPricingSerializer, PartnerPlanSerializer, PartnerSubscriptionSerializer


def dashboard_pricing_data(user):
    if user.user_type == UserType.CUSTOMER:
        pricing = HostPricing.get_current()
        return {
            "kind": "host",
            "pricing": HostPricingSerializer(pricing).data,
            "remaining_credits": remaining_host_credits(user, pricing.signup_credits),
        }
    if user.user_type not in AUDIENCES:
        raise PermissionDenied("Pricing is available for Host and partner accounts.")

    plans = PartnerPlan.objects.filter(audience=AUDIENCES[user.user_type], is_published=True)
    subscriptions = list(open_subscriptions(user).select_related("plan"))
    current = next((item for item in subscriptions if item.status != PartnerSubscription.Status.PENDING), None)
    pending = next((item for item in subscriptions if item.status == PartnerSubscription.Status.PENDING), None)
    activated_directly = ~GATEWAY_CHECKOUT & Q(status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.ENDED))
    recent = list(PartnerSubscription.objects.filter(user=user, is_test=False).filter(
        activated_directly | Q(paid_cycles__gt=0) | Q(razorpay_refund_id__isnull=False),
    ).order_by("-created_at", "-pk")[:25])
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
            "monthly_quote_limit": current.plan.monthly_quote_limit,
        } if current else None,
        "pending_subscription": PartnerSubscriptionSerializer(pending).data if pending else None,
        "recent_subscriptions": PartnerSubscriptionSerializer(recent, many=True).data,
        "has_valid_subscription": any(is_valid_subscription(item) for item in subscriptions),
        "has_used_free_plan": has_used_free_plan(user),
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
        plans = PartnerPlan.objects.filter(audience=audience, is_published=True).values("id", "name", "price", "billing_period_months")
        partners[audience] = {
            "categories": list(categories),
            "plans": [{**plan, "price": str(plan["price"])} for plan in plans],
        }
    return {"host_pricing": HostPricingSerializer(pricing).data, "partners": partners}
