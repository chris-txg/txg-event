"""Survey plan and discount administration for the management portal."""

from decimal import Decimal

from django.core.exceptions import ValidationError as ModelValidationError
from django.core.paginator import Paginator
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from accounts.models import AuditLog
from management_portal.services import display_value
from survey.models import Coupon, SurveyPricingOption

from .filters import filter_group


class SurveyPricingSerializer(serializers.ModelSerializer):
    features = serializers.ListField(child=serializers.CharField(), required=False)

    class Meta:
        model = SurveyPricingOption
        fields = (
            "name", "code", "description", "price", "currency", "is_free",
            "free_limit_per_user", "ai_credits_limit", "display_order", "is_active", "features",
        )

    def validate_currency(self, value):
        if value.upper() != "INR":
            raise ValidationError("Survey checkout supports INR only.")
        return "INR"

    def validate(self, attrs):
        current = self.instance or SurveyPricingOption()
        price = attrs.get("price", current.price)
        is_free = attrs.get("is_free", current.is_free)
        if is_free and price != Decimal("0"):
            raise ValidationError({"price": "Free plans must have a zero price."})
        if not is_free and price <= Decimal("0"):
            raise ValidationError({"price": "Paid plans must have a positive price."})
        return attrs


class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = (
            "code", "description", "discount_type", "discount_value", "max_uses",
            "max_uses_per_user", "valid_from", "valid_until", "is_active", "applicable_plans",
        )

    def validate_code(self, value):
        value = value.upper()
        if len(value) > Coupon._meta.get_field("code").max_length:
            raise ValidationError("Coupon code cannot exceed 50 characters.")
        matches = Coupon.objects.filter(code__iexact=value)
        if self.instance:
            matches = matches.exclude(pk=self.instance.pk)
        if matches.exists():
            raise ValidationError("A coupon with this code already exists.")
        return value

    def validate(self, attrs):
        current = self.instance or Coupon()
        coupon = Coupon(**{
            field: attrs.get(field, getattr(current, field))
            for field in ("discount_type", "discount_value", "valid_from", "valid_until")
        })
        try:
            coupon.clean()
        except ModelValidationError as error:
            raise ValidationError(error.message_dict) from error
        return attrs


RESOURCES = {
    "survey-pricing": ("Survey Pricing", "survey plan", SurveyPricingSerializer),
    "coupons": ("Coupons", "coupon", CouponSerializer),
}


def resource(key):
    if key not in RESOURCES:
        raise Http404
    return RESOURCES[key]


def settings_list(request, key):
    title, _, serializer = resource(key)
    queryset = serializer.Meta.model.objects.all()
    query = request.query_params.get("q", "").strip()[:200]
    active_filters = [
        ("active", "Active", Q(is_active=True)),
        ("inactive", "Inactive", Q(is_active=False)),
    ]
    extra_filters = []
    if key == "survey-pricing":
        type_filters = [("free", "Free", Q(is_free=True)), ("paid", "Paid", Q(is_free=False))]
        type_param = "plan_type"
        queryset = queryset.filter(Q(name__icontains=query) | Q(code__icontains=query) | Q(description__icontains=query))
        queryset = queryset.order_by("display_order", "price", "name", "pk")
        headers = ["Name", "Code", "Price", "Type", "AI credits", "Status"]
    else:
        type_filters = [(value, str(label), Q(discount_type=value)) for value, label in Coupon.DiscountType.choices]
        type_param = "discount_type"
        queryset = queryset.filter(Q(code__icontains=query) | Q(description__icontains=query))
        queryset = queryset.annotate(usage_count=Count("usages")).order_by("-created_at", "pk")
        headers = ["Code", "Description", "Discount", "Uses", "Status", "Valid until"]
        now = timezone.now()
        validity_filters = [
            ("valid", "Currently valid", Q(is_active=True) & (Q(valid_from__isnull=True) | Q(valid_from__lte=now))
             & (Q(valid_until__isnull=True) | Q(valid_until__gte=now))),
            ("upcoming", "Upcoming", Q(valid_from__gt=now)),
            ("expired", "Expired", Q(valid_until__lt=now)),
        ]
        extra_filters.append(filter_group("validity", "Validity", [(value, label) for value, label, _ in validity_filters]))
        for value, _, condition in validity_filters:
            if request.query_params.get("validity") == value:
                queryset = queryset.filter(condition)
                break
    extra_filters.insert(0, filter_group(type_param, "Plan type" if key == "survey-pricing" else "Discount type",
                                        [(value, label) for value, label, _ in type_filters]))
    selected = request.query_params.get("filter")
    for value, _, condition in active_filters + type_filters:
        if selected == value:
            queryset = queryset.filter(condition)
            break
    for value, _, condition in type_filters:
        if request.query_params.get(type_param) == value:
            queryset = queryset.filter(condition)
            break
    page = Paginator(queryset, 20).get_page(request.query_params.get("page"))
    rows = []
    for obj in page:
        status = "Active" if obj.is_active else "Inactive"
        if key == "survey-pricing":
            values = [obj.name, obj.code, f"{obj.currency} {obj.price:.2f}",
                      "Free" if obj.is_free else "Paid", str(obj.ai_credits_limit), status]
        else:
            values = [obj.code, obj.description, discount_display(obj),
                      f"{obj.usage_count} / {obj.max_uses}", status,
                      display_value(obj, "valid_until") if obj.valid_until else "No expiry"]
        rows.append({"id": str(obj.pk), "values": values})
    return {"title": title, "headers": headers, "rows": rows, "page": page.number,
            "pages": page.paginator.num_pages, "total": page.paginator.count,
            "filters": [{"value": value, "label": label} for value, label, _ in active_filters],
            "filter_label": "Status", "extra_filters": extra_filters,
            "can_edit": True}


def discount_display(coupon):
    if coupon.discount_type == Coupon.DiscountType.PERCENTAGE:
        return f"{coupon.discount_value:.2f}%"
    return f"INR {coupon.discount_value:.2f}"


def settings_detail(request, key, pk):
    _, singular, serializer = resource(key)
    obj = get_object_or_404(serializer.Meta.model, pk=pk)
    fields = []
    for name, field in serializer().fields.items():
        if name == "features":
            value = "\n".join(str(item) for item in obj.features) if obj.features else "No features"
        elif name == "applicable_plans":
            value = ", ".join(obj.applicable_plans.values_list("name", flat=True)) or "All paid plans"
        elif name == "discount_value":
            value = discount_display(obj)
        else:
            value = display_value(obj, name)
        fields.append({"label": str(field.label), "value": value})
    if key == "coupons":
        fields.append({"label": "Redemptions", "value": str(obj.usages.count())})
        fields.append({"label": "Currently valid", "value": "Yes" if obj.is_currently_valid() else "No"})
    fields.extend({"label": label, "value": display_value(obj, name)} for name, label in (
        ("created_at", "Created"), ("updated_at", "Updated"),
    ))
    return {"title": getattr(obj, "name", obj.code), "sections": [{"title": singular.capitalize(), "fields": fields}]}


def settings_form(request, key, pk=None):
    _, singular, serializer = resource(key)
    model = serializer.Meta.model
    obj = get_object_or_404(model, pk=pk) if pk else model()
    fields = []
    for name, field in serializer().fields.items():
        kind = "string"
        value = ""
        choices = []
        help_text = str(field.help_text or "")
        if name == "applicable_plans":
            kind = "multiselect"
            choices = [{"value": str(plan.pk), "label": str(plan)} for plan in SurveyPricingOption.objects.all()]
            value = [str(plan.pk) for plan in obj.applicable_plans.all()] if pk else []
        else:
            raw_value = getattr(obj, name)
            value = "" if raw_value is None else str(raw_value)
            if name == "features":
                kind = "lines"
                value = raw_value or []
            elif isinstance(field, serializers.BooleanField):
                kind = "checkbox"
                value = bool(raw_value)
            elif isinstance(field, serializers.DecimalField):
                kind = "decimal"
            elif isinstance(field, serializers.IntegerField):
                kind = "number"
            elif isinstance(field, serializers.DateTimeField):
                kind = "datetime-local"
                value = timezone.localtime(raw_value).replace(tzinfo=None).isoformat(timespec="seconds") if raw_value else ""
                help_text = f"Time zone: {timezone.get_current_timezone_name()}."
            elif isinstance(field, serializers.ChoiceField):
                kind = "select"
                choices = [{"value": str(value), "label": str(label)} for value, label in field.choices.items()]
            elif name == "description":
                kind = "textarea"
            elif name == "currency":
                help_text = "Survey checkout supports INR."
        fields.append({"name": name, "label": str(field.label), "type": kind, "value": value,
                       "required": field.required, "choices": choices, "help_text": help_text})
    return {"title": f"{'Edit' if pk else 'Add'} {singular}", "fields": fields}


def settings_save(request, key, pk=None):
    _, _, serializer_class = resource(key)
    data = dict(request.data)
    # HTML datetime fields may be empty when a coupon has no time restriction.
    for name in ("valid_from", "valid_until"):
        if data.get(name) == "":
            data[name] = None
    if isinstance(data.get("features"), str):
        data["features"] = [line.strip() for line in data["features"].splitlines() if line.strip()]
    try:
        with transaction.atomic():
            obj = get_object_or_404(serializer_class.Meta.model.objects.select_for_update(), pk=pk) if pk else None
            serializer = serializer_class(obj, data=data, partial=bool(pk))
            serializer.is_valid(raise_exception=True)
            saved = serializer.save()
            AuditLog.objects.create(actor=request.user, action="PROFILE_UPDATE", details={
                "source": "management_portal", "resource": key, "object_id": str(saved.pk),
                "operation": "update" if pk else "create", "fields": list(serializer.validated_data),
            })
    except IntegrityError as error:
        raise ValidationError({"detail": "A record with these details already exists."}) from error
    return {"id": str(saved.pk)}
