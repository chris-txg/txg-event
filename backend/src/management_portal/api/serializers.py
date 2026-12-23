"""Explicit JSON representations for portal sessions and server-validated forms."""
from django import forms
from django.utils.html import strip_tags
from rest_framework import serializers

from management_portal.models import HostPricing, PartnerCategory, PartnerPlan, PartnerSubscription
from management_portal.policy import can_manage_account
from management_portal.services import build_forms, display_value, record_account

from .details import record_details
from .identifiers import PortalIDField


def session_data(user):
    return {"id": str(user.pk), "username": user.username, "email": user.email,
            "first_name": user.first_name, "last_name": user.last_name, "is_verified": user.is_verified,
            "name": user.get_full_name() or user.username, "is_superuser": user.is_superuser,
            "is_staff": user.is_staff, "user_type": user.user_type}


def row_data(actor, resource, obj):
    account = record_account(resource, obj)
    editable = can_manage_account(actor, account)
    return {"id": str(obj.pk), "name": account.username,
            "values": [display_value(obj, name) for name, label in resource.columns],
            "editable": editable, "can_change_status": editable and account.pk != actor.pk and (account.is_superuser or account.is_verified),
            "is_active": account.is_active}


def form_fields(form):
    result = []
    for bound in form:
        field = bound.field
        widget = field.widget
        kind = "text"
        choices = []
        if isinstance(widget, forms.CheckboxInput):
            kind = "checkbox"
        elif isinstance(widget, forms.PasswordInput):
            kind = "password"
        elif isinstance(widget, forms.Select):
            kind = "multiselect" if widget.allow_multiple_selected else "select"
            choices = [{"value": str(value), "label": str(label)} for value, label in field.choices]
        elif isinstance(widget, forms.Textarea):
            kind = "textarea"
        elif isinstance(field, forms.EmailField):
            kind = "email"
        elif isinstance(field, (forms.IntegerField, forms.DecimalField)):
            kind = "number"
        elif isinstance(field, forms.URLField):
            kind = "url"
        value = bound.value()
        if kind == "password":
            value = ""
        elif kind == "checkbox":
            value = bool(value)
        elif kind == "multiselect":
            value = [str(item) for item in (value or [])]
        else:
            value = "" if value is None else str(value)
        result.append({"name": bound.name, "label": str(field.label or bound.name), "type": kind,
                       "required": field.required, "help_text": strip_tags(str(field.help_text)),
                       "choices": choices, "value": value})
    return result


def editor_data(actor, resource, obj=None):
    account = record_account(resource, obj) if obj else None
    editable = account is None or can_manage_account(actor, account)
    sections = []
    if editable:
        account_form, profile = build_forms(actor, resource, obj)
        sections.append({"key": "account", "title": "Account details", "fields": form_fields(account_form)})
        if profile:
            sections.append({"key": "profile", "title": resource.singular.capitalize() + " details", "fields": form_fields(profile)})
    return {"resource": resource.key, "title": resource.title, "singular": resource.singular,
            "id": str(obj.pk) if obj else None, "editable": editable, "sections": sections,
            "record": record_details(actor, resource, obj),
            "account": session_data(account) | {"is_active": account.is_active} if account else None,
            "can_change_status": obj is not None and editable and account.pk != actor.pk and (account.is_superuser or account.is_verified),
            "details": [] if obj is None else [{"label": label, "value": display_value(obj, name)} for name, label in resource.columns]}


class HostPricingSerializer(serializers.ModelSerializer):
    class Meta:
        model = HostPricing
        fields = ("event_price", "signup_credits")


class PartnerPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = PartnerPlan
        fields = (
            "id", "name", "audience", "price", "billing_period_months",
            "monthly_quote_limit", "listing_placement", "is_published",
        )


class PartnerCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = PartnerCategory
        fields = ("id", "name", "for_event_managers", "for_service_providers", "is_active")

    def validate(self, attrs):
        event_managers = attrs.get("for_event_managers", getattr(self.instance, "for_event_managers", False))
        service_providers = attrs.get("for_service_providers", getattr(self.instance, "for_service_providers", False))
        if not (event_managers or service_providers):
            raise serializers.ValidationError("Select at least one partner type.")
        return attrs


class PartnerSubscriptionSerializer(serializers.ModelSerializer):
    plan_id = serializers.UUIDField(read_only=True)
    replaces_subscription_id = serializers.UUIDField(read_only=True)
    checkout_url = serializers.SerializerMethodField()
    checkout_order = serializers.SerializerMethodField()
    is_recurring = serializers.SerializerMethodField()
    is_one_time = serializers.SerializerMethodField()
    is_plan_switch = serializers.SerializerMethodField()
    refund_requested = serializers.SerializerMethodField()

    class Meta:
        model = PartnerSubscription
        fields = (
            "id", "plan_id", "replaces_subscription_id", "renewal_mode", "plan_name", "price", "billing_period_months", "status", "checkout_url", "checkout_order",
            "is_recurring", "is_one_time", "is_plan_switch", "checkout_cancelled_at", "refund_requested",
            "billing_cycles", "paid_cycles", "created_at", "current_period_start", "current_period_end", "cancel_at_period_end", "is_test",
        )

    def get_checkout_url(self, subscription):
        return subscription.checkout_url if subscription.status == PartnerSubscription.Status.PENDING else ""

    def get_checkout_order(self, subscription):
        if subscription.status == PartnerSubscription.Status.PENDING and subscription.razorpay_order_id:
            return {
                "order_id": subscription.razorpay_order_id,
                "key_id": subscription.razorpay_key_id,
                "amount": int(subscription.price * 100),
                "currency": "INR",
            }
        return None

    def get_is_recurring(self, subscription):
        return bool(subscription.razorpay_subscription_id)

    def get_is_one_time(self, subscription):
        return bool(subscription.razorpay_payment_link_id or subscription.razorpay_order_id)

    def get_is_plan_switch(self, subscription):
        previous = subscription.replaces_subscription
        return bool(previous and previous.price > 0 and previous.plan_id != subscription.plan_id)

    def get_refund_requested(self, subscription):
        return bool(subscription.razorpay_refund_id)


class SelectPlanSerializer(serializers.Serializer):
    plan_id = PortalIDField()
    test_activation = serializers.BooleanField(default=False)
    replaces_subscription_id = serializers.UUIDField(required=False)
    renewal_mode = serializers.ChoiceField(choices=PartnerSubscription.RenewalMode.choices, default="")


class VerifyPartnerPaymentSerializer(serializers.Serializer):
    razorpay_order_id = serializers.RegexField(r"\Aorder_[A-Za-z0-9]+\Z", max_length=64)
    razorpay_payment_id = serializers.RegexField(r"\Apay_[A-Za-z0-9]+\Z", max_length=64)
    razorpay_signature = serializers.RegexField(r"\A[0-9a-f]{64}\Z")


class CreateHostEventCreditOrderSerializer(serializers.Serializer):
    credits_count = serializers.IntegerField(min_value=1, max_value=20, default=1)
