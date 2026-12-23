from decimal import Decimal
from secrets import token_hex
from uuid import uuid4

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from core.model_identifiers import PortalIdentifiedModel
# Keep the import path used by existing migrations.
from core.model_identifiers import generate_portal_reference as generate_portal_reference


class HostPricing(PortalIdentifiedModel):
    legacy_id = models.PositiveBigIntegerField(default=1, unique=True, editable=False)
    event_price = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("100.00"),
        validators=[MinValueValidator(Decimal("0"))],
    )
    signup_credits = models.PositiveIntegerField(default=3)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(legacy_id=1), name="single_host_pricing")]

    @classmethod
    def get_current(cls):
        pricing, _ = cls.objects.get_or_create(legacy_id=1)
        return pricing


def generate_host_credit_reference():
    return f"HEC-{token_hex(10).upper()}"


class HostEventCreditTransaction(models.Model):
    class Action(models.TextChoices):
        GRANT = "grant", "Credit grant"
        REDEEM = "redeem", "Event creation"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    public_id = models.PositiveBigIntegerField(null=True, unique=True, editable=False)
    host = models.ForeignKey(
        "accounts.CustomerProfile", on_delete=models.PROTECT, related_name="event_credit_transactions",
    )
    action = models.CharField(max_length=6, choices=Action.choices)
    credits_delta = models.IntegerField()
    balance_after = models.PositiveIntegerField()
    # Keep the event UUID in credit history even if the event is deleted.
    event_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(models.Q(action="grant", credits_delta__gte=0, event_id__isnull=True)
                           | models.Q(action="redeem", credits_delta=-1, event_id__isnull=False)),
                name="host_event_credit_valid_transaction",
            ),
            models.UniqueConstraint(fields=["event_id"], name="host_event_credit_one_redemption"),
        ]

    def __str__(self):
        return str(self.public_id if self.public_id is not None else self.pk)


class HostEventCreditOrder(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Awaiting payment"
        PAID = "paid", "Paid"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    host = models.ForeignKey(
        "accounts.CustomerProfile", on_delete=models.PROTECT, related_name="event_credit_orders",
    )
    credits_count = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    unit_price = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.01"))],
    )
    amount_paise = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    currency = models.CharField(max_length=3, default="INR")
    razorpay_order_id = models.CharField(max_length=64, unique=True, db_index=True)
    razorpay_payment_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    razorpay_key_id = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    credit_transaction = models.OneToOneField(
        HostEventCreditTransaction, on_delete=models.PROTECT, null=True, blank=True, related_name="credit_order",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["host", "status", "-created_at"]),
        ]

    def __str__(self):
        return f"{self.host_id} +{self.credits_count} ({self.status})"


class PartnerPlan(PortalIdentifiedModel):
    class Audience(models.TextChoices):
        EVENT_MANAGERS = "event_managers", "Event Managers"
        SERVICE_PROVIDERS = "service_providers", "Service Providers"

    class ListingPlacement(models.TextChoices):
        STANDARD = "standard", "Standard"
        FEATURED = "featured", "Featured"
        TOP = "top", "Top of category"

    name = models.CharField(max_length=100)
    audience = models.CharField(max_length=17, choices=Audience.choices)
    price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(Decimal("0"))],
    )
    billing_period_months = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1)])
    monthly_quote_limit = models.PositiveIntegerField(null=True, blank=True)
    listing_placement = models.CharField(
        max_length=10, choices=ListingPlacement.choices, default=ListingPlacement.STANDARD,
    )
    is_published = models.BooleanField(default=False)

    class Meta:
        ordering = ["price", "name"]
        constraints = [
            models.UniqueConstraint(fields=["name", "audience"], name="unique_partner_plan_name_per_audience"),
            models.CheckConstraint(
                condition=models.Q(audience__in=["event_managers", "service_providers"]),
                name="partner_plan_has_single_audience",
            ),
        ]


class PartnerCategory(PortalIdentifiedModel):
    name = models.CharField(max_length=120, unique=True)
    legacy_vendor_code = models.CharField(max_length=30, unique=True, null=True, blank=True, editable=False)
    for_event_managers = models.BooleanField(default=False)
    for_service_providers = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    accounts = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="partner_categories", blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.CheckConstraint(
            condition=models.Q(for_event_managers=True) | models.Q(for_service_providers=True),
            name="partner_category_has_audience",
        )]

    def __str__(self):
        return self.name


class PartnerSubscription(PortalIdentifiedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Awaiting payment"
        SCHEDULED = "scheduled", "Renewal scheduled"
        ACTIVE = "active", "Active"
        PAST_DUE = "past_due", "Payment issue"
        ENDED = "ended", "Ended"

    class RenewalMode(models.TextChoices):
        AT_EXPIRY = "at_expiry", "Renew on expiry"
        INSTANT = "instant", "Renew instantly"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="partner_subscriptions")
    plan = models.ForeignKey(PartnerPlan, on_delete=models.PROTECT, related_name="subscriptions")
    replaces_subscription = models.ForeignKey("self", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    renewal_mode = models.CharField(max_length=10, choices=RenewalMode.choices,null=True, blank=True, default="")
    plan_name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    billing_period_months = models.PositiveIntegerField()
    status = models.CharField(max_length=10, choices=Status.choices)
    is_test = models.BooleanField(default=False)
    razorpay_plan_id = models.CharField(max_length=64, blank=True)
    razorpay_subscription_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    razorpay_payment_link_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    razorpay_order_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    razorpay_refund_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    razorpay_key_id = models.CharField(max_length=64, blank=True)
    checkout_url = models.URLField(max_length=300, blank=True)
    checkout_cancelled_at = models.DateTimeField(null=True, blank=True)
    billing_cycles = models.PositiveIntegerField(default=0)
    paid_cycles = models.PositiveIntegerField(default=0)
    current_period_start = models.DateTimeField(null=True, blank=True)
    current_period_end = models.DateTimeField(null=True, blank=True)
    cancel_at_period_end = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(is_test=False) | models.Q(
                    razorpay_subscription_id__isnull=True, razorpay_payment_link_id__isnull=True,
                    razorpay_order_id__isnull=True, paid_cycles=0,
                ),
                name="partner_test_activation_without_payment",
            ),
            models.UniqueConstraint(
                fields=["user"], condition=models.Q(razorpay_subscription_id__isnull=True, status="active"),
                name="one_active_free_partner_subscription",
            ),
            models.UniqueConstraint(
                fields=["user"],
                condition=(
                    models.Q(razorpay_subscription_id__isnull=False) | models.Q(razorpay_payment_link_id__isnull=False)
                    | models.Q(razorpay_order_id__isnull=False)
                ) & models.Q(status__in=["active", "past_due"]),
                name="one_open_paid_partner_subscription",
            ),
            models.UniqueConstraint(
                fields=["user"],
                condition=(
                    models.Q(razorpay_subscription_id__isnull=False) | models.Q(razorpay_payment_link_id__isnull=False)
                    | models.Q(razorpay_order_id__isnull=False)
                ) & models.Q(status="pending"),
                name="one_pending_paid_partner_checkout",
            ),
            models.UniqueConstraint(
                fields=["user"], condition=models.Q(status="scheduled"),
                name="one_scheduled_partner_renewal",
            ),
        ]
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user} - {self.plan_name} ({self.status})"
