import hmac
import json
from datetime import datetime, timezone as datetime_timezone
from uuid import uuid4

import requests
from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.db import OperationalError, connection, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from accounts.models import AuditAction, AuditLog, NotificationCategory, User, UserType
from accounts.notifications import create_notification
from .api.identifiers import portal_id_lookup
from .models import PartnerPlan, PartnerSubscription


OPEN_STATUSES = (PartnerSubscription.Status.PENDING, PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.PAST_DUE, PartnerSubscription.Status.SCHEDULED)
AUDIENCES = {UserType.VENDOR: PartnerPlan.Audience.SERVICE_PROVIDERS, UserType.EVENT_MANAGER: PartnerPlan.Audience.EVENT_MANAGERS}
GATEWAY_CHECKOUT = (
    Q(razorpay_subscription_id__isnull=False) | Q(razorpay_payment_link_id__isnull=False)
    | Q(razorpay_order_id__isnull=False)
)


class BillingUnavailable(APIException):
    status_code = 503
    default_detail = "Partner payments are temporarily unavailable. Free plans are still available."


class GatewayError(APIException):
    status_code = 502
    default_detail = "Razorpay could not complete this request. Check your subscription status and try again."


class SubscriptionConflict(APIException):
    status_code = 409
    default_detail = "Finish or cancel your existing paid subscription before choosing another plan."


def published_partner_plans(audience):
    return PartnerPlan.objects.filter(audience=audience, is_published=True)


@transaction.atomic
def ensure_partner_free_plan(user):
    audience = AUDIENCES.get(user.user_type)
    if not settings.VENDOR_BASIC_ONLY or not audience:
        return

    User.objects.select_for_update().get(pk=user.pk)
    if has_used_free_plan(user) or open_subscriptions(user).exclude(status=PartnerSubscription.Status.PENDING).exists():
        return

    plan = published_partner_plans(audience).select_for_update().filter(price=0).order_by("name", "pk").first()
    if plan:
        choose_plan(user, plan.pk)


def checkout_available():
    key_id = settings.RAZORPAY_KEY_ID
    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET
    return (
        key_id.startswith(("rzp_test_", "rzp_live_")) and not key_id.endswith("xxxxxxxxxx")
        and bool(settings.RAZORPAY_KEY_SECRET and not settings.RAZORPAY_KEY_SECRET.startswith("your_"))
        and (key_id.startswith("rzp_test_") or bool(webhook_secret and not webhook_secret.startswith("your_")))
    )


def gateway_request(method, path, payload=None, *, headers=None):
    if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
        raise BillingUnavailable()
    try:
        response = requests.request(
            method, f"https://api.razorpay.com/v1/{path}", json=payload, headers=headers,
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


def validate_order(remote, *, order_id, receipt, amount):
    if (
        remote.get("id") != order_id or remote.get("receipt") != receipt
        or remote.get("currency") != "INR" or remote.get("amount") != amount
    ):
        raise GatewayError()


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


def notify_subscription_ended(subscription, *, email):
    create_notification(
        recipient_id=subscription.user_id,
        category=NotificationCategory.BILLING,
        title=f"Subscription ended: {subscription.plan_name}",
        message="Your partner subscription has ended. Choose a plan to keep sending enquiries.",
        link="/pricing",
        email=email,
    )


def expiring_paid_subscriptions():
    return PartnerSubscription.objects.filter(
        expired_subscriptions(),
        status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.PAST_DUE, PartnerSubscription.Status.SCHEDULED),
        is_test=False,
        price__gt=0,
        paid_cycles__gt=0,
    )


def expire_paid_subscriptions(user):
    """Reconcile local expiry while the user's billing lock is held."""
    now = timezone.now()
    renewal = PartnerSubscription.objects.filter(
        user=user, status=PartnerSubscription.Status.SCHEDULED, current_period_start__lte=now,
    ).first()
    if renewal:
        promote_scheduled_renewal(renewal, now)
    for subscription in expiring_paid_subscriptions().filter(user=user):
        subscription.status = PartnerSubscription.Status.ENDED
        subscription.save(update_fields=["status"])
        notify_subscription_ended(subscription, email=True)


def promote_scheduled_renewal(renewal, now):
    previous = PartnerSubscription.objects.filter(
        user=renewal.user, pk=renewal.replaces_subscription_id, status=PartnerSubscription.Status.ACTIVE,
    )
    previous.filter(current_period_end__gt=now).update(status=PartnerSubscription.Status.ENDED, current_period_end=now)
    previous.update(status=PartnerSubscription.Status.ENDED)
    renewal.current_period_start = min(renewal.current_period_start, now)
    renewal.status = (
        PartnerSubscription.Status.ACTIVE if renewal.current_period_end > now else PartnerSubscription.Status.ENDED
    )
    renewal.save(update_fields=["status", "current_period_start"])
    if renewal.status == PartnerSubscription.Status.ENDED and renewal.paid_cycles and renewal.price and not renewal.is_test:
        notify_subscription_ended(renewal, email=True)


@transaction.atomic
def activate_due_renewal(user):
    User.objects.select_for_update().get(pk=user.pk)
    now = timezone.now()
    renewal = PartnerSubscription.objects.filter(
        user=user, status=PartnerSubscription.Status.SCHEDULED, current_period_start__lte=now,
    ).first()
    if renewal:
        promote_scheduled_renewal(renewal, now)


@transaction.atomic
def activate_scheduled_renewal(user, subscription_id):
    if user.user_type not in AUDIENCES:
        raise PermissionDenied()
    User.objects.select_for_update().get(pk=user.pk)
    renewal = get_object_or_404(PartnerSubscription.objects.select_for_update(), user=user, pk=subscription_id)
    if (
        renewal.is_test or renewal.renewal_mode != PartnerSubscription.RenewalMode.AT_EXPIRY
        or not renewal.price or renewal.plan.audience != AUDIENCES[user.user_type]
        or not (renewal.razorpay_order_id or renewal.razorpay_payment_link_id) or renewal.razorpay_subscription_id
        or not renewal.paid_cycles or renewal.checkout_cancelled_at or renewal.razorpay_refund_id
    ):
        raise SubscriptionConflict("Only a paid queued plan can be activated.")
    if renewal.status == PartnerSubscription.Status.ACTIVE and is_valid_subscription(renewal):
        return renewal
    now = timezone.now()
    if (
        renewal.status != PartnerSubscription.Status.SCHEDULED or not renewal.current_period_start
        or not renewal.current_period_end or renewal.current_period_end <= now
    ):
        raise SubscriptionConflict("This queued plan is no longer available for activation. Refresh your plans.")
    promote_scheduled_renewal(renewal, now)
    return renewal


def open_subscriptions(user):
    if PartnerSubscription.objects.filter(
        user=user, status=PartnerSubscription.Status.SCHEDULED, current_period_start__lte=timezone.now(),
    ).exists():
        try:
            activate_due_renewal(user)
        except OperationalError as exc:
            # On SQLite, concurrent expiry checks can contend for the write lock.
            # The paid scheduled period is valid from its start even before promotion.
            if connection.vendor != "sqlite" or "locked" not in str(exc).lower():
                raise
    return PartnerSubscription.objects.filter(user=user, is_test=False, status__in=OPEN_STATUSES).exclude(
        expired_subscriptions(),
    ).order_by("-created_at", "-pk")


def is_valid_subscription(subscription):
    now = timezone.now()
    if subscription.is_test or subscription.status not in (PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.SCHEDULED):
        return False
    if subscription.status == PartnerSubscription.Status.SCHEDULED and (
        not subscription.current_period_start or subscription.current_period_start > now
    ):
        return False
    if not (subscription.razorpay_subscription_id or subscription.razorpay_payment_link_id or subscription.razorpay_order_id):
        return subscription.current_period_end is None or subscription.current_period_end > now
    return bool(subscription.paid_cycles > 0 and subscription.current_period_end and subscription.current_period_end > now)


def has_used_free_plan(user):
    return PartnerSubscription.objects.filter(
        user=user, price=0, is_test=False, razorpay_subscription_id__isnull=True,
        status__in=(PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.ENDED),
    ).exists()


@transaction.atomic
def choose_plan(user, plan_id, *, test_activation=False, replaces_subscription_id=None, renewal_mode=""):
    audience = AUDIENCES.get(user.user_type)
    if audience is None:
        raise PermissionDenied("Partner plans are available to Event Managers and Service Providers.")
    if test_activation:
        raise PermissionDenied("Choose a free plan or complete paid checkout.")

    User.objects.select_for_update().get(pk=user.pk)
    plan = get_object_or_404(
        published_partner_plans(audience).select_for_update(), **portal_id_lookup(plan_id),
    )
    if renewal_mode and not plan.price:
        raise SubscriptionConflict("Only paid plans can be renewed.")
    expire_paid_subscriptions(user)
    PartnerSubscription.objects.filter(
        expired_subscriptions(), user=user, status__in=OPEN_STATUSES,
    ).update(status=PartnerSubscription.Status.ENDED, cancel_at_period_end=False)
    PartnerSubscription.objects.filter(user=user, is_test=True, status=PartnerSubscription.Status.ACTIVE).update(
        status=PartnerSubscription.Status.ENDED,
    )
    subscriptions = open_subscriptions(user)
    if subscriptions.filter(status=PartnerSubscription.Status.SCHEDULED).exists():
        raise SubscriptionConflict("You already have a paid plan queued for your next period.")
    direct = subscriptions.exclude(GATEWAY_CHECKOUT)
    if not plan.price:
        current_free = direct.filter(plan=plan, price=0, status=PartnerSubscription.Status.ACTIVE).first()
        if current_free:
            return current_free
        if has_used_free_plan(user):
            raise SubscriptionConflict("You’ve already used your free plan. Choose a paid plan to continue.")

    paid_subscriptions = subscriptions.filter(GATEWAY_CHECKOUT)
    if settings.VENDOR_BASIC_ONLY and not plan.price:
        paid_subscriptions = paid_subscriptions.exclude(status=PartnerSubscription.Status.PENDING)
    pending = paid_subscriptions.filter(status=PartnerSubscription.Status.PENDING).first()
    if pending:
        pending_mode = pending.renewal_mode or ""
        same_replacement = (
            pending.replaces_subscription_id is not None and pending.replaces_subscription_id == replaces_subscription_id
            and pending_mode in ("", PartnerSubscription.RenewalMode.AT_EXPIRY)
            and renewal_mode in ("", PartnerSubscription.RenewalMode.AT_EXPIRY)
        )
        if pending.plan_id != plan.pk or (pending_mode != renewal_mode and not same_replacement):
            raise SubscriptionConflict("Finish or cancel your pending checkout before choosing another plan.")
        return pending

    existing = paid_subscriptions.first()
    if existing is None and replaces_subscription_id and not direct.filter(status=PartnerSubscription.Status.ACTIVE).exists():
        existing = PartnerSubscription.objects.filter(
            GATEWAY_CHECKOUT, user=user, pk=replaces_subscription_id,
            status=PartnerSubscription.Status.ENDED, is_test=False, paid_cycles__gt=0,
            current_period_end__lte=timezone.now(), checkout_cancelled_at__isnull=True, razorpay_refund_id__isnull=True,
        ).first()
        if existing and not renewal_mode:
            renewal_mode = PartnerSubscription.RenewalMode.AT_EXPIRY
    if renewal_mode:
        if (
            renewal_mode not in PartnerSubscription.RenewalMode.values or not plan.price or not existing
            or existing.pk != replaces_subscription_id
            or (existing.plan_id != plan.pk and renewal_mode != PartnerSubscription.RenewalMode.AT_EXPIRY)
            or existing.razorpay_subscription_id or not existing.current_period_end
            or not (is_valid_subscription(existing) or existing.status == PartnerSubscription.Status.ENDED)
        ):
            raise SubscriptionConflict("Renewing or switching requires a current or expired one-time paid plan. Refresh pricing and try again.")
    elif existing:
        if existing.plan_id == plan.pk:
            return existing
        if not plan.price or existing.razorpay_subscription_id or not is_valid_subscription(existing):
            raise SubscriptionConflict()
        if replaces_subscription_id != existing.pk:
            raise SubscriptionConflict("Confirm that the new plan will be queued after payment.")
        renewal_mode = PartnerSubscription.RenewalMode.AT_EXPIRY
    elif replaces_subscription_id:
        raise SubscriptionConflict("Your current plan has changed. Refresh pricing and try again.")

    snapshot = {
        "user": user, "plan": plan, "plan_name": plan.name,
        "price": plan.price, "billing_period_months": plan.billing_period_months,
    }
    if not plan.price:
        direct.update(status=PartnerSubscription.Status.ENDED)
        period_start = timezone.localtime(timezone.now(), timezone.get_default_timezone())
        sub = PartnerSubscription.objects.create(
            **snapshot,
            status=PartnerSubscription.Status.ACTIVE,
            billing_cycles=1,
            current_period_start=period_start,
            current_period_end=period_start + relativedelta(months=plan.billing_period_months),
        )
        create_notification(
            recipient=user,
            category=NotificationCategory.BILLING,
            title=f"Partner plan activated: {plan.name}",
            message=f"Your {plan.name} plan is now active. You can now send enquiries in the Event Marketplace.",
            link="/pricing",
        )
        return sub

    if not checkout_available():
        raise BillingUnavailable()
    amount = int(plan.price * 100)
    months = plan.billing_period_months
    if not 100 <= amount <= 2**32 - 1 or not 1 <= months <= 120:
        raise ValidationError({"detail": "This plan's price or billing period is outside the supported range."})
    checkout_id = uuid4()
    remote = gateway_request("POST", "orders", {
        "amount": amount,
        "currency": "INR",
        "receipt": str(checkout_id),
        "partial_payment": False,
    })
    order_id = gateway_id(remote, "order_")
    validate_order(remote, order_id=order_id, receipt=str(checkout_id), amount=amount)
    return PartnerSubscription.objects.create(
        **snapshot, id=checkout_id, status=PartnerSubscription.Status.PENDING, billing_cycles=1,
        replaces_subscription=existing, renewal_mode=renewal_mode,
        razorpay_order_id=order_id, razorpay_key_id=settings.RAZORPAY_KEY_ID,
    )


def reconcile(subscription, remote):
    if remote.get("id") != subscription.razorpay_subscription_id or remote.get("plan_id") != subscription.razorpay_plan_id:
        raise GatewayError()
    remote_status = remote.get("status")
    count = remote.get("paid_count")
    if not isinstance(count, int) or count < 0:
        raise GatewayError()
    payment_confirmed = count > subscription.paid_cycles
    subscription.paid_cycles = count
    period_start = remote.get("current_start")
    period_end = remote.get("current_end")
    previous_period_end = subscription.current_period_end
    subscription.current_period_end = datetime.fromtimestamp(period_end, tz=datetime_timezone.utc) if period_end else None
    if period_start:
        subscription.current_period_start = datetime.fromtimestamp(period_start, tz=datetime_timezone.utc)
    elif subscription.current_period_end != previous_period_end:
        subscription.current_period_start = None
    final_period = (
        remote_status == "completed" and subscription.current_period_end is not None
        and subscription.current_period_end > timezone.now()
    )
    paid = (remote_status == "active" and count > 0) or (final_period and count >= subscription.billing_cycles)
    if final_period:
        subscription.cancel_at_period_end = True
    previous_status = subscription.status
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
    subscription.save(update_fields=["status", "paid_cycles", "current_period_start", "current_period_end", "cancel_at_period_end"])
    activated = subscription.status == PartnerSubscription.Status.ACTIVE and subscription.status != previous_status
    if payment_confirmed or activated:
        create_notification(
            recipient_id=subscription.user_id,
            category=NotificationCategory.BILLING,
            title=f"{'Partner plan activated' if activated else 'Payment confirmed'}: {subscription.plan_name}",
            message=(
                f"Payment for your {subscription.plan_name} subscription was confirmed."
                if payment_confirmed else f"Your {subscription.plan_name} subscription is now active."
            ),
            link="/pricing",
            email=payment_confirmed and not subscription.is_test,
        )
    if subscription.status != previous_status:
        if subscription.status == PartnerSubscription.Status.PAST_DUE:
            create_notification(
                recipient_id=subscription.user_id,
                category=NotificationCategory.BILLING,
                title=f"Subscription payment issue: {subscription.plan_name}",
                message="Your partner subscription is past due. Please review your plan to avoid interruption.",
                link="/pricing",
                email=not subscription.is_test,
            )
        elif subscription.status == PartnerSubscription.Status.ENDED:
            notify_subscription_ended(subscription, email=bool(count) and not subscription.is_test)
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
        activate_one_time_subscription(subscription)
    return subscription


def activate_one_time_subscription(subscription):
    period_start = timezone.localtime(timezone.now(), timezone.get_default_timezone())
    direct = PartnerSubscription.objects.filter(
        user=subscription.user, is_test=False, status__in=OPEN_STATUSES,
    ).exclude(GATEWAY_CHECKOUT)
    replaced = subscription.replaces_subscription or direct.filter(status=PartnerSubscription.Status.ACTIVE).first()
    period_end_base = period_start
    if subscription.renewal_mode and replaced and replaced.current_period_end:
        period_end_base = max(period_start, timezone.localtime(replaced.current_period_end, timezone.get_default_timezone()))
        if subscription.renewal_mode == PartnerSubscription.RenewalMode.AT_EXPIRY and period_end_base > period_start:
            subscription.status = PartnerSubscription.Status.SCHEDULED
            subscription.paid_cycles = 1
            subscription.current_period_start = period_end_base
            subscription.current_period_end = period_end_base + relativedelta(months=subscription.billing_period_months)
            subscription.save(update_fields=["status", "paid_cycles", "current_period_start", "current_period_end"])
            create_notification(
                recipient_id=subscription.user_id,
                category=NotificationCategory.BILLING,
                title=f"Renewal payment confirmed: {subscription.plan_name}",
                message=f"Your paid renewal is scheduled to start on {period_end_base:%d %B %Y}.",
                link="/pricing",
                email=True,
            )
            return
    subscription.replaces_subscription = None
    if replaced and replaced.status == PartnerSubscription.Status.ACTIVE:
        replaced.status = PartnerSubscription.Status.ENDED
        if replaced.current_period_end is None or replaced.current_period_end > period_start:
            replaced.current_period_end = period_start
            subscription.replaces_subscription = replaced
        replaced.save(update_fields=["status", "current_period_end"])
    if subscription.renewal_mode:
        subscription.replaces_subscription = replaced
    # End direct plans that expired during checkout as well as any remaining open direct plans.
    direct.update(status=PartnerSubscription.Status.ENDED)
    subscription.status = PartnerSubscription.Status.ACTIVE
    subscription.paid_cycles = 1
    subscription.current_period_start = period_start
    subscription.current_period_end = period_end_base + relativedelta(months=subscription.billing_period_months)
    subscription.save(update_fields=["status", "paid_cycles", "current_period_start", "current_period_end", "replaces_subscription"])
    create_notification(
        recipient_id=subscription.user_id,
        category=NotificationCategory.BILLING,
        title=f"Partner plan activated: {subscription.plan_name}",
        message=f"Payment confirmed! Your {subscription.plan_name} plan is active.",
        link="/pricing",
        email=True,
    )


def request_order_refund(order_id, amount, checkout_id):
    payments = gateway_request("GET", f"orders/{order_id}/payments").get("items")
    if not isinstance(payments, list):
        raise GatewayError()
    captured_payments = [
        payment for payment in payments
        if isinstance(payment, dict) and payment.get("order_id") == order_id
        and payment.get("currency") == "INR" and payment.get("amount") == amount
        and payment.get("status") in ("captured", "refunded")
    ]
    if len(captured_payments) != 1:
        raise GatewayError()

    payment = captured_payments[0]
    refunded = payment.get("amount_refunded")
    if not isinstance(refunded, int) or not 0 <= refunded <= amount:
        raise GatewayError()
    if refunded == amount:
        return

    payment_id = gateway_id(payment, "pay_")
    remaining = amount - refunded
    refund = gateway_request(
        "POST", f"payments/{payment_id}/refund", {"amount": remaining},
        headers={"X-Refund-Idempotency": f"{checkout_id}-{refunded}"},
    )
    if (
        refund.get("payment_id") != payment_id or refund.get("amount") != remaining
        or refund.get("currency") != "INR" or refund.get("status") not in ("pending", "processed")
    ):
        raise GatewayError()
    return gateway_id(refund, "rfnd_"), remaining


def refund_recorded(discarded):
    return AuditLog.objects.filter(
        action=AuditAction.PARTNER_CHECKOUT_REFUND, correlation_id=discarded.correlation_id,
    ).exists()


@transaction.atomic
def reconcile_discarded_checkout(discarded):
    discarded = AuditLog.objects.select_for_update().get(pk=discarded.pk)
    if refund_recorded(discarded):
        return True
    if discarded.details["key_id"] != settings.RAZORPAY_KEY_ID:
        raise BillingUnavailable()
    order_id = discarded.correlation_id
    amount = discarded.details["amount"]
    order = gateway_request("GET", f"orders/{order_id}")
    validate_order(order, order_id=order_id, receipt=str(discarded.pk), amount=amount)
    if order.get("status") != "paid":
        return False
    if order.get("amount_paid") != amount:
        raise GatewayError()
    refund = request_order_refund(order_id, amount, discarded.pk)
    if refund:
        refund_id, refunded_amount = refund
        details = {"refund_id": refund_id, "amount": refunded_amount}
    else:
        details = {"amount": amount, "already_refunded": True}
    AuditLog.objects.create(
        actor_id=discarded.actor_id, action=AuditAction.PARTNER_CHECKOUT_REFUND, correlation_id=order_id, details=details,
    )
    return True


def refresh_order(subscription, *, cancel):
    cancelled = subscription.checkout_cancelled_at is not None
    if cancelled and (cancel or subscription.razorpay_refund_id):
        return subscription
    if not cancelled and subscription.status != PartnerSubscription.Status.PENDING:
        return subscription
    order_id = subscription.razorpay_order_id
    amount = int(subscription.price * 100)
    remote = gateway_request("GET", f"orders/{order_id}")
    validate_order(remote, order_id=order_id, receipt=str(subscription.pk), amount=amount)
    if remote.get("status") == "paid":
        if remote.get("amount_paid") != amount:
            raise GatewayError()
        if cancelled:
            refund = request_order_refund(order_id, amount, subscription.pk)
            if refund:
                subscription.razorpay_refund_id, _ = refund
                subscription.save(update_fields=["razorpay_refund_id"])
        else:
            activate_one_time_subscription(subscription)
    elif cancel:
        if remote.get("status") not in ("created", "attempted"):
            raise GatewayError()
        subscription.status = PartnerSubscription.Status.ENDED
        subscription.checkout_cancelled_at = timezone.now()
        if remote.get("status") == "created" and remote.get("attempts") == 0 and remote.get("amount_paid") == 0:
            discarded = AuditLog.objects.create(
                id=subscription.pk, actor_id=subscription.user_id, action=AuditAction.PARTNER_CHECKOUT_DISCARDED,
                correlation_id=order_id,
                details={"key_id": subscription.razorpay_key_id, "amount": amount, "plan_name": subscription.plan_name},
            )
            subscription.checkout_cancelled_at = discarded.timestamp
            PartnerSubscription.objects.filter(pk=subscription.pk).delete()
        else:
            subscription.save(update_fields=["status", "checkout_cancelled_at"])
    return subscription


def verify_payment_signature(order_id, key_id, *, razorpay_order_id, razorpay_payment_id, razorpay_signature):
    if not order_id or razorpay_order_id != order_id:
        raise ValidationError({"detail": "The payment does not match this checkout."})
    if not settings.RAZORPAY_KEY_SECRET or key_id != settings.RAZORPAY_KEY_ID:
        raise BillingUnavailable()
    expected = hmac.digest(
        settings.RAZORPAY_KEY_SECRET.encode(), f"{order_id}|{razorpay_payment_id}".encode(), "sha256",
    ).hex()
    if not hmac.compare_digest(expected, razorpay_signature):
        raise ValidationError({"detail": "Unable to verify this payment."})


def verify_order_payment(subscription, **payment):
    verify_payment_signature(subscription.razorpay_order_id, subscription.razorpay_key_id, **payment)
    return refresh_subscription(subscription)


@transaction.atomic
def refresh_subscription(subscription, *, cancel=False):
    User.objects.select_for_update().get(pk=subscription.user_id)
    subscription = PartnerSubscription.objects.select_for_update().get(pk=subscription.pk)
    if subscription.status == PartnerSubscription.Status.ENDED and not subscription.checkout_cancelled_at:
        return subscription
    if not (subscription.razorpay_subscription_id or subscription.razorpay_payment_link_id or subscription.razorpay_order_id):
        return subscription
    if subscription.razorpay_key_id != settings.RAZORPAY_KEY_ID:
        raise BillingUnavailable()
    if subscription.razorpay_order_id:
        return refresh_order(subscription, cancel=cancel)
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
        elif event_type == "order.paid":
            entity = "order"
        else:
            return
        remote_id = event["payload"][entity]["entity"]["id"]
        if not isinstance(remote_id, str):
            raise ValueError("Invalid subscription ID")
    except (ValueError, TypeError, KeyError) as exc:
        raise ValidationError({"detail": "Invalid Razorpay webhook payload."}) from exc

    subscription = PartnerSubscription.objects.filter(**{f"razorpay_{entity}_id": remote_id}).first()
    if subscription:
        try:
            refresh_subscription(subscription)
            return
        except PartnerSubscription.DoesNotExist:
            pass
    if entity == "order":
        discarded = AuditLog.objects.filter(
            action=AuditAction.PARTNER_CHECKOUT_DISCARDED, correlation_id=remote_id,
        ).first()
        if discarded:
            reconcile_discarded_checkout(discarded)
