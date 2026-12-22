from rest_framework.exceptions import APIException

from accounts.models import CustomerProfile, UserType
from management_portal.models import HostEventCreditTransaction, HostPricing


class EventPriceConfirmationRequired(APIException):
    status_code = 409
    default_detail = "Review the current event price at checkout before continuing."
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
            from accounts.models import NotificationCategory
            from accounts.notifications import create_notification

            create_notification(
                recipient=user,
                category=NotificationCategory.BILLING,
                title="Free event credits used up",
                message="You have redeemed your last complimentary event credit. Future events use standard event pricing.",
                link="/pricing",
            )
        return

    event_price = HostPricing.get_current().event_price
    if event_price > 0 and confirmed_price != event_price:
        raise EventPriceConfirmationRequired()
