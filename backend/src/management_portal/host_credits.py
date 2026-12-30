from decimal import Decimal
from uuid import uuid4

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from accounts.models import CustomerProfile, NotificationCategory, UserType
from accounts.notifications import create_notification
from management_portal.models import (
    HostEventCreditOrder,
    HostEventCreditTransaction,
    HostPricing,
)
from management_portal.subscriptions import (
    BillingUnavailable,
    checkout_available,
    gateway_request,
    verify_payment_signature,
)


class EventPriceConfirmationRequired(APIException):
    status_code = 409
    default_detail = "Complete payment to add event credits before creating this event."
    default_code = "event_price_confirmation_required"


def grant_signup_credits(host):
    credits = HostPricing.get_current().signup_credits
    HostEventCreditTransaction.objects.create(
        host=host, action=HostEventCreditTransaction.Action.GRANT,
        credits_delta=credits, balance_after=credits,
    )
    return credits


def remaining_host_credits(user, signup_credits):
    balance = HostEventCreditTransaction.objects.filter(host__user=user).order_by(
        "-created_at", "-pk",
    ).values_list("balance_after", flat=True).first()
    return signup_credits if balance is None else balance


def create_host_event_credit_order(user, credits_count=1):
    if user.user_type != UserType.CUSTOMER:
        raise PermissionDenied("Only event hosts can purchase event credits.")

    if not checkout_available():
        raise BillingUnavailable("Payment gateway is not configured. Please contact support.")

    pricing = HostPricing.get_current()
    unit_price = pricing.event_price
    if unit_price <= 0:
        raise ValidationError({"detail": "Event creation is currently free; no payment is required."})

    total_price = (unit_price * credits_count).quantize(Decimal("0.01"))
    amount_paise = int(total_price * 100)
    if amount_paise < 100:
        raise ValidationError({"detail": "Order amount must be at least ₹1.00."})

    host, _ = CustomerProfile.objects.get_or_create(user=user)
    order_uuid = uuid4()
    receipt = f"hec-{order_uuid.hex[:16]}"
    remote_order = gateway_request(
        "POST",
        "orders",
        {
            "amount": amount_paise,
            "currency": "INR",
            "receipt": receipt,
            "notes": {
                "kind": "host_event_credits",
                "host_user_id": str(user.pk),
                "credits_count": str(credits_count),
                "order_id": str(order_uuid),
            },
        },
    )
    razorpay_order_id = remote_order.get("id")
    if not razorpay_order_id:
        raise BillingUnavailable("Unable to initialize payment order. Please try again.")

    return HostEventCreditOrder.objects.create(
        id=order_uuid,
        host=host,
        credits_count=credits_count,
        unit_price=unit_price,
        amount_paise=amount_paise,
        currency="INR",
        razorpay_order_id=razorpay_order_id,
        razorpay_key_id=settings.RAZORPAY_KEY_ID,
        status=HostEventCreditOrder.Status.PENDING,
    )


@transaction.atomic
def verify_host_event_credit_order(
    user,
    order_pk,
    *,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
):
    if user.user_type != UserType.CUSTOMER:
        raise PermissionDenied("Only event hosts can verify event credit payments.")

    host, _ = CustomerProfile.objects.select_for_update().get_or_create(user=user)
    order = (
        HostEventCreditOrder.objects.select_for_update()
        .filter(pk=order_pk, host=host)
        .first()
    )
    if order is None:
        return None, 0, False

    verify_payment_signature(
        order.razorpay_order_id,
        order.razorpay_key_id,
        razorpay_order_id=razorpay_order_id,
        razorpay_payment_id=razorpay_payment_id,
        razorpay_signature=razorpay_signature,
    )

    if order.status == HostEventCreditOrder.Status.PAID:
        balance = remaining_host_credits(user, HostPricing.get_current().signup_credits)
        return order, balance, False

    history = host.event_credit_transactions
    current_balance = history.order_by("-created_at", "-pk").values_list("balance_after", flat=True).first()
    if current_balance is None:
        current_balance = grant_signup_credits(host)

    new_balance = current_balance + order.credits_count
    txn = history.create(
        action=HostEventCreditTransaction.Action.GRANT,
        credits_delta=order.credits_count,
        balance_after=new_balance,
    )
    order.status = HostEventCreditOrder.Status.PAID
    order.razorpay_payment_id = razorpay_payment_id
    order.paid_at = timezone.now()
    order.credit_transaction = txn
    order.save(update_fields=["status", "razorpay_payment_id", "paid_at", "credit_transaction"])

    total_paid = (order.unit_price * order.credits_count).quantize(Decimal("0.01"))
    plural = "credit" if order.credits_count == 1 else "credits"
    create_notification(
        recipient=user,
        category=NotificationCategory.BILLING,
        title=f"{order.credits_count} event {plural} added",
        message=(
            f"Payment of ₹{total_paid:,.2f} received (Payment ID: {razorpay_payment_id}). "
            f"Your new event credit balance is {new_balance}."
        ),
        link="/projects/new",
        metadata={"order_id": str(order.id), "razorpay_payment_id": razorpay_payment_id},
        email=True,
    )
    return order, new_balance, True


def apply_event_creation_credit(user, event_id, confirmed_price):
    if user.user_type != UserType.CUSTOMER:
        return

    # Serialize event creation for this host until the event and ledger entry are committed.
    host, _ = CustomerProfile.objects.select_for_update().get_or_create(user=user)
    history = host.event_credit_transactions
    if history.filter(event_id=event_id).exists():
        return

    balance = history.order_by("-created_at", "-pk").values_list("balance_after", flat=True).first()
    if balance is None:
        balance = grant_signup_credits(host)

    if balance:
        new_balance = balance - 1
        history.create(
            action=HostEventCreditTransaction.Action.REDEEM, credits_delta=-1,
            balance_after=new_balance, event_id=event_id,
        )
        if new_balance == 0:
            create_notification(
                recipient=user,
                category=NotificationCategory.BILLING,
                title="Free event credits used up",
                message="You have used your last event credit. Add credits via Razorpay to create your next event.",
                link="/projects/new",
            )
        return

    event_price = HostPricing.get_current().event_price
    if event_price > 0:
        raise EventPriceConfirmationRequired()
