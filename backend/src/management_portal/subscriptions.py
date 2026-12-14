import hmac
import json
from datetime import datetime, timedelta, timezone as datetime_timezone
from urllib.parse import urlsplit
from uuid import uuid4

import requests
from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from accounts.models import User, UserType
from .api.identifiers import portal_id_lookup
from .models import PartnerPlan, PartnerSubscription


OPEN_STATUSES = (PartnerSubscription.Status.PENDING, PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.PAST_DUE)
AUDIENCES = {UserType.VENDOR: PartnerPlan.Audience.SERVICE_PROVIDERS, UserType.EVENT_MANAGER: PartnerPlan.Audience.EVENT_MANAGERS}
GATEWAY_CHECKOUT = Q(razorpay_subscription_id__isnull=False) | Q(razorpay_payment_link_id__isnull=False)


class BillingUnavailable(APIException):
    status_code = 503
    default_detail = "Partner payments are temporarily unavailable. Free plans are still available."


class GatewayError(APIException):
    status_code = 502
    default_detail = "Razorpay could not complete this request. Check your subscription status and try again."


class SubscriptionConflict(APIException):
    status_code = 409
    default_detail = "Finish or cancel your existing paid subscription before choosing another plan."


def checkout_available():
    key_id = settings.RAZORPAY_KEY_ID
    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET
    return (
        key_id.startswith(("rzp_test_", "rzp_live_")) and not key_id.endswith("xxxxxxxxxx")
        and bool(settings.RAZORPAY_KEY_SECRET and not settings.RAZORPAY_KEY_SECRET.startswith("your_"))
        and (key_id.startswith("rzp_test_") or bool(webhook_secret and not webhook_secret.startswith("your_")))
    )


def test_activation_available():
    return settings.DEBUG and not settings.RAZORPAY_KEY_ID.startswith("rzp_live_")


def gateway_request(method, path, payload=None):
    if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
        raise BillingUnavailable()
    try:
        response = requests.request(
            method, f"https://api.razorpay.com/v1/{path}", json=payload,
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET), timeout=10, allow_redirects=False,
        )
        if not 200 <= response.status_code < 300:
            raise GatewayError()
        data = response.json()
    except (requests.RequestException, ValueError) as exc:
        raise GatewayError() from exc
    if not isinstance(data, dict):
        raise GatewayError()
    return data


def gateway_id(data, prefix):
    value = data.get("id")
    if not isinstance(value, str) or not value.startswith(prefix) or not value[len(prefix):].isalnum():
        raise GatewayError()
    return value


def checkout_link(data):
    link = data.get("short_url")
    if not isinstance(link, str):
        raise GatewayError()
    parsed = urlsplit(link)
    if parsed.scheme != "https" or parsed.hostname not in ("rzp.io", "razorpay.com", "pay.razorpay.com"):
        raise GatewayError()
    return link


def validate_payment_link(remote, *, link_id, reference_id, amount):
    if (
        remote.get("id") != link_id
        or remote.get("reference_id") != reference_id
        or remote.get("currency") != "INR"
        or remote.get("amount") != amount
    ):
        raise GatewayError()


def expired_subscriptions():
    return Q(current_period_end__lte=timezone.now()) & (
        Q(cancel_at_period_end=True) | Q(razorpay_subscription_id__isnull=True)
    )


def open_subscriptions(user):
    subscriptions = PartnerSubscription.objects.filter(user=user, status__in=OPEN_STATUSES).exclude(
        expired_subscriptions(),
    ).order_by("-created_at", "-pk")
    return subscriptions if test_activation_available() else subscriptions.filter(is_test=False)


def is_valid_subscription(subscription):
    if subscription.status != PartnerSubscription.Status.ACTIVE:
        return False
    if not subscription.razorpay_subscription_id and not subscription.razorpay_payment_link_id:
        return subscription.current_period_end is None or subscription.current_period_end > timezone.now()
    return bool(subscription.paid_cycles > 0 and subscription.current_period_end and subscription.current_period_end > timezone.now())


def has_used_free_plan(user):
    return PartnerSubscription.objects.filter(
        user=user, price=0, is_test=False, razorpay_subscription_id__isnull=True,
        status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.ENDED),
    ).exists()


@transaction.atomic
def choose_plan(user, plan_id, *, test_activation=False):
    audience = AUDIENCES.get(user.user_type)
    if audience is None:
        raise PermissionDenied("Partner plans are available to Event Managers and Service Providers.")
    allow_test = test_activation_available()
    if test_activation and not allow_test:
        raise PermissionDenied("Test activation is unavailable.")

    User.objects.select_for_update().get(pk=user.pk)
    plan = get_object_or_404(
        PartnerPlan.objects.select_for_update(), audience=audience, is_published=True, **portal_id_lookup(plan_id),
    )
    PartnerSubscription.objects.filter(
        expired_subscriptions(), user=user, status__in=OPEN_STATUSES,
    ).update(status=PartnerSubscription.Status.ENDED, cancel_at_period_end=False)
    if not allow_test:
        PartnerSubscription.objects.filter(user=user, is_test=True, status=PartnerSubscription.Status.ACTIVE).update(
            status=PartnerSubscription.Status.ENDED,
        )
    subscriptions = open_subscriptions(user)
    direct = subscriptions.exclude(GATEWAY_CHECKOUT)
    if not plan.price:
        current_free = direct.filter(plan=plan, price=0, is_test=False, status=PartnerSubscription.Status.ACTIVE).first()
        if current_free:
            return current_free
        if has_used_free_plan(user):
            raise SubscriptionConflict("You’ve already used your free plan. Choose a paid plan to continue.")

    existing = subscriptions.filter(GATEWAY_CHECKOUT).first()
    if existing:
        if existing.plan_id != plan.pk or test_activation:
            raise SubscriptionConflict()
        return existing

    snapshot = {
        "user": user, "plan": plan, "plan_name": plan.name,
        "price": plan.price, "billing_period_months": plan.billing_period_months,
    }
    if not plan.price or test_activation:
        is_test = bool(plan.price)
        current = direct.filter(plan=plan, is_test=is_test).first()
        if current:
            return current
        direct.update(status=PartnerSubscription.Status.ENDED)
        period_start = timezone.localtime(timezone.now(), timezone.get_default_timezone())
        return PartnerSubscription.objects.create(
            **snapshot,
            status=PartnerSubscription.Status.ACTIVE,
            is_test=is_test,
            billing_cycles=1,
            current_period_end=period_start + relativedelta(months=plan.billing_period_months),
        )

    if not checkout_available():
        raise BillingUnavailable()
    amount = int(plan.price * 100)
    months = plan.billing_period_months
    if not 100 <= amount <= 2**32 - 1 or not 1 <= months <= 120:
        raise ValidationError({"detail": "This plan's price or billing period is outside the supported range."})
    checkout_id = uuid4()
    remote = gateway_request("POST", "payment_links", {
        "amount": amount,
        "currency": "INR",
        "accept_partial": False,
        "reference_id": str(checkout_id),
        "description": plan.name,
        "notify": {"sms": False, "email": False},
        "reminder_enable": False,
        "expire_by": int((timezone.now() + timedelta(days=1)).timestamp()),
    })
    link_id = gateway_id(remote, "plink_")
    validate_payment_link(remote, link_id=link_id, reference_id=str(checkout_id), amount=amount)
    return PartnerSubscription.objects.create(
        **snapshot, id=checkout_id, status=PartnerSubscription.Status.PENDING, billing_cycles=1,
        razorpay_payment_link_id=link_id,
        razorpay_key_id=settings.RAZORPAY_KEY_ID, checkout_url=checkout_link(remote),
    )


def reconcile(subscription, remote):
    if remote.get("id") != subscription.razorpay_subscription_id or remote.get("plan_id") != subscription.razorpay_plan_id:
        raise GatewayError()
    remote_status = remote.get("status")
    count = remote.get("paid_count")
    if not isinstance(count, int) or count < 0:
        raise GatewayError()
    subscription.paid_cycles = count
    period_end = remote.get("current_end")
    subscription.current_period_end = datetime.fromtimestamp(period_end, tz=datetime_timezone.utc) if period_end else None
    final_period = (
        remote_status == "completed" and subscription.current_period_end is not None
        and subscription.current_period_end > timezone.now()
    )
    paid = (remote_status == "active" and count > 0) or (final_period and count >= subscription.billing_cycles)
    if final_period:
        subscription.cancel_at_period_end = True
    if remote_status in ("cancelled", "completed", "expired") and not final_period:
        subscription.status = PartnerSubscription.Status.ENDED
    elif paid:
        subscription.status = PartnerSubscription.Status.ACTIVE
        open_subscriptions(subscription.user).exclude(GATEWAY_CHECKOUT).update(status=PartnerSubscription.Status.ENDED)
    elif final_period or (remote_status in ("pending", "halted", "paused") and count > 0):
        subscription.status = PartnerSubscription.Status.PAST_DUE
    else:
        subscription.status = PartnerSubscription.Status.PENDING
    if subscription.status == PartnerSubscription.Status.ENDED:
        subscription.cancel_at_period_end = False
    subscription.save(update_fields=["status", "paid_cycles", "current_period_end", "cancel_at_period_end"])
    return subscription


def refresh_payment_link(subscription, *, cancel):
    # A completed purchase can be reported by both the webhook and the user's status check.
    if subscription.status != PartnerSubscription.Status.PENDING:
        return subscription

    path = f"payment_links/{subscription.razorpay_payment_link_id}"
    remote = gateway_request("GET", path)
    link_details = {
        "link_id": subscription.razorpay_payment_link_id,
        "reference_id": str(subscription.pk),
        "amount": int(subscription.price * 100),
    }
    validate_payment_link(remote, **link_details)
    if cancel and remote.get("status") == "created":
        try:
            gateway_request("POST", f"{path}/cancel", {})
        except GatewayError:
            # A successful payment can race with cancellation.
            remote = gateway_request("GET", path)
            if remote.get("status") not in ("paid", "cancelled", "expired"):
                raise
        else:
            remote = gateway_request("GET", path)
        validate_payment_link(remote, **link_details)

    status = remote.get("status")
    if status in ("expired", "cancelled"):
        subscription.status = PartnerSubscription.Status.ENDED
        subscription.save(update_fields=["status"])
    elif status == "paid":
        amount = link_details["amount"]
        payments = remote.get("payments")
        if remote.get("amount_paid") != amount or not isinstance(payments, list) or not any(
            isinstance(payment, dict) and payment.get("status") == "captured" and payment.get("amount") == amount
            for payment in payments
        ):
            raise GatewayError()
        open_subscriptions(subscription.user).exclude(GATEWAY_CHECKOUT).update(status=PartnerSubscription.Status.ENDED)
        period_start = timezone.localtime(timezone.now(), timezone.get_default_timezone())
        subscription.status = PartnerSubscription.Status.ACTIVE
        subscription.paid_cycles = 1
        subscription.current_period_end = period_start + relativedelta(months=subscription.billing_period_months)
        subscription.save(update_fields=["status", "paid_cycles", "current_period_end"])
    return subscription


@transaction.atomic
def refresh_subscription(subscription, *, cancel=False):
    User.objects.select_for_update().get(pk=subscription.user_id)
    subscription = PartnerSubscription.objects.select_for_update().get(pk=subscription.pk)
    if subscription.status == PartnerSubscription.Status.ENDED:
        return subscription
    if not subscription.razorpay_subscription_id and not subscription.razorpay_payment_link_id:
        return subscription
    if subscription.razorpay_key_id != settings.RAZORPAY_KEY_ID:
        raise BillingUnavailable()
    if subscription.razorpay_payment_link_id:
        return refresh_payment_link(subscription, cancel=cancel)
    path = f"subscriptions/{subscription.razorpay_subscription_id}"
    subscription = reconcile(subscription, gateway_request("GET", path))
    if not cancel or subscription.status == PartnerSubscription.Status.ENDED or subscription.cancel_at_period_end:
        return subscription

    at_period_end = subscription.status == PartnerSubscription.Status.ACTIVE
    cancelled = gateway_request("POST", f"{path}/cancel", {"cancel_at_cycle_end": at_period_end})
    subscription.cancel_at_period_end = at_period_end
    return reconcile(subscription, cancelled)


def sync_razorpay_webhook(body, signature, secret):
    expected = hmac.digest(secret.encode(), body, "sha256").hex().encode()
    if not hmac.compare_digest(expected, signature.encode()):
        raise PermissionDenied("Invalid Razorpay webhook signature.")
    try:
        event = json.loads(body)
        event_type = event["event"]
        if not isinstance(event_type, str):
            return
        if event_type.startswith("subscription."):
            entity = "subscription"
        elif event_type in ("payment_link.paid", "payment_link.expired", "payment_link.cancelled"):
            entity = "payment_link"
        else:
            return
        remote_id = event["payload"][entity]["entity"]["id"]
        if not isinstance(remote_id, str):
            raise ValueError("Invalid subscription ID")
    except (ValueError, TypeError, KeyError) as exc:
        raise ValidationError({"detail": "Invalid Razorpay webhook payload."}) from exc

    subscription = PartnerSubscription.objects.filter(**{f"razorpay_{entity}_id": remote_id}).first()
    if subscription:
        refresh_subscription(subscription)
