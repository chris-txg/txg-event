"""Read-only billing records and operational reports for the management portal."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from django.core.paginator import Paginator
from django.db.models import Case, CharField, Count, DecimalField, F, Q, Sum, Value, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound

from accounts.models import VendorInquiry
from management_portal.models import HostEventCreditOrder, PartnerSubscription
from management_portal.resources import RESOURCES
from management_portal.subscriptions import GATEWAY_CHECKOUT
from projects.models import EventProject
from survey.models import Survey, SurveyPayment, SurveyResponse

from .filters import date_range, filter_by_date, filter_group


def display(value):
    if value is None or value == "":
        return "—"
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, datetime):
        return timezone.localtime(value).strftime("%d %b %Y, %H:%M")
    if isinstance(value, date):
        return value.strftime("%d %b %Y")
    return str(value)


def field(label, value):
    return {"label": label, "value": display(value)}


def section(title, pairs):
    return {"title": title, "fields": [field(label, value) for label, value in pairs]}


def money(amount, currency="INR"):
    return f"{currency} {Decimal(amount):,.2f}"


def gateway_mode(key_id):
    if key_id.startswith("rzp_live_"):
        return "Live"
    if key_id.startswith("rzp_test_"):
        return "Gateway test"
    return "Unknown"


def survey_mode(payment):
    if payment.razorpay_order_id.startswith("order_mock_"):
        return "Mock"
    # Survey payments do not persist the gateway key or its mode.
    return "Unknown"


def partner_mode(subscription):
    if subscription.is_test:
        return "Test activation"
    if not (subscription.razorpay_order_id or subscription.razorpay_subscription_id or subscription.razorpay_payment_link_id):
        return "No gateway"
    return gateway_mode(subscription.razorpay_key_id)


def billing_profile(user):
    profile = getattr(user, "customer_profile", None)
    if profile:
        address = profile.billing_address
        name = profile.company_name
    else:
        profile = getattr(user, "vendor_profile", None)
        address = getattr(profile, "business_address", None)
        name = getattr(profile, "business_name", None)
    pairs = [
        ("Name", user.get_full_name() or user.username), ("Email", user.email),
        ("Phone", user.phone_number), ("Account type", user.get_user_type_display()),
        ("Company or business", name), ("GSTIN", getattr(profile, "gst_number", None)),
        ("Address", address), ("City", getattr(profile, "city", None)),
        ("State", getattr(profile, "state", None)), ("Postal code", getattr(profile, "postal_code", None)),
        ("Country", getattr(profile, "country", None)),
    ]
    return section("Current billing profile", pairs)


def survey_row(payment):
    return [payment.user.email, payment.survey.title, money(payment.amount, payment.currency),
            payment.get_status_display(), survey_mode(payment), display(payment.created_at)]


def host_row(order):
    return [order.host.user.email, str(order.credits_count), money(Decimal(order.amount_paise) / 100, order.currency),
            order.get_status_display(), gateway_mode(order.razorpay_key_id), display(order.created_at)]


def partner_row(subscription):
    return [subscription.user.email, subscription.plan_name, money(subscription.price),
            str(subscription.billing_period_months), str(subscription.paid_cycles), subscription.get_status_display(),
            partner_mode(subscription), display(subscription.created_at)]


def survey_detail(payment):
    return [
        section("Payment details", [
            ("Record ID", payment.pk), ("Survey", payment.survey.title),
            ("Pricing plan", payment.pricing_option.name if payment.pricing_option else None),
            ("Coupon", payment.coupon.code if payment.coupon else None),
            ("Order amount", money(payment.amount, payment.currency)), ("Status", payment.get_status_display()),
            ("Gateway mode", survey_mode(payment)), ("Created at", payment.created_at),
            ("Last updated", payment.updated_at),
        ]),
        section("Gateway references", [
            ("Order ID", payment.razorpay_order_id), ("Payment ID", payment.razorpay_payment_id),
            ("Error code", payment.error_code),
        ]),
        billing_profile(payment.user),
    ]


def host_detail(order):
    return [
        section("Credit purchase", [
            ("Record ID", order.pk), ("Credits purchased", order.credits_count),
            ("Unit price", money(order.unit_price, order.currency)),
            ("Order amount", money(Decimal(order.amount_paise) / 100, order.currency)),
            ("Status", order.get_status_display()), ("Gateway mode", gateway_mode(order.razorpay_key_id)),
            ("Created at", order.created_at), ("Paid at", order.paid_at),
            ("Credit transaction ID", order.credit_transaction_id),
        ]),
        section("Gateway references", [
            ("Order ID", order.razorpay_order_id), ("Payment ID", order.razorpay_payment_id),
        ]),
        billing_profile(order.host.user),
    ]


def partner_detail(subscription):
    return [
        section("Subscription details", [
            ("Record ID", subscription.pk), ("Plan", subscription.plan_name),
            ("Plan price per billing period", money(subscription.price)),
            ("Billing period (months)", subscription.billing_period_months),
            ("Billing cycles", subscription.billing_cycles), ("Paid cycles", subscription.paid_cycles),
            ("Recorded paid-cycle value", money(subscription.price * subscription.paid_cycles)),
            ("Status", subscription.get_status_display()), ("Gateway mode", partner_mode(subscription)),
            ("Renewal mode", subscription.get_renewal_mode_display()),
            ("Created at", subscription.created_at), ("Current period start", subscription.current_period_start),
            ("Current period end", subscription.current_period_end),
            ("Cancel at period end", subscription.cancel_at_period_end),
            ("Checkout cancelled at", subscription.checkout_cancelled_at),
            ("Replaces subscription", subscription.replaces_subscription_id),
        ]),
        section("Gateway references", [
            ("Order ID", subscription.razorpay_order_id), ("Subscription ID", subscription.razorpay_subscription_id),
            ("Payment link ID", subscription.razorpay_payment_link_id),
            ("Refund request ID", subscription.razorpay_refund_id),
        ]),
        billing_profile(subscription.user),
    ]


def amount_fields(queryset, label, amount_field, divisor=1):
    amounts = queryset.values("currency").order_by("currency").annotate(total_amount=Sum(amount_field))
    return [field(label, money(Decimal(row["total_amount"]) / divisor, row["currency"])) for row in amounts]


def survey_summary(queryset):
    paid = queryset.filter(status=SurveyPayment.Status.SUCCESS)
    mock = paid.filter(razorpay_order_id__startswith="order_mock_")
    other = paid.exclude(razorpay_order_id__startswith="order_mock_")
    return [field("Successful payment records", paid.count()),
            *amount_fields(other, "Recorded successful amount (gateway mode unknown)", "amount"),
            *amount_fields(mock, "Mock successful amount", "amount")]


def host_summary(queryset):
    paid = queryset.filter(status=HostEventCreditOrder.Status.PAID)
    live = paid.filter(razorpay_key_id__startswith="rzp_live_")
    test = paid.filter(razorpay_key_id__startswith="rzp_test_")
    other = paid.exclude(Q(razorpay_key_id__startswith="rzp_live_") | Q(razorpay_key_id__startswith="rzp_test_"))
    return [field("Paid purchase records", paid.count()),
            *amount_fields(live, "Recorded paid amount (live gateway)", "amount_paise", 100),
            *amount_fields(test, "Recorded paid amount (test gateway)", "amount_paise", 100),
            *amount_fields(other, "Recorded paid amount (gateway mode unknown)", "amount_paise", 100)]


def partner_summary(queryset):
    paid = paid_partner_subscriptions(queryset)
    groups = [
        ("Live gateway", paid.filter(razorpay_key_id__startswith="rzp_live_")),
        ("Test gateway", paid.filter(razorpay_key_id__startswith="rzp_test_")),
        ("Gateway mode unknown", paid.exclude(Q(razorpay_key_id__startswith="rzp_live_") | Q(razorpay_key_id__startswith="rzp_test_"))),
    ]
    fields = [field("Subscriptions with recorded paid cycles", paid.count()),
              field("Subscriptions with refund references", queryset.filter(razorpay_refund_id__isnull=False).count())]
    for label, group in groups:
        value = group.aggregate(total_amount=Sum(F("price") * F("paid_cycles"), output_field=DecimalField()))["total_amount"]
        if value is not None:
            fields.append(field(f"Recorded paid-cycle value ({label.lower()})", money(value)))
    return fields


def paid_partner_subscriptions(queryset):
    return queryset.filter(GATEWAY_CHECKOUT, is_test=False, price__gt=0, paid_cycles__gt=0,
                           checkout_cancelled_at__isnull=True, razorpay_refund_id__isnull=True)


def revenue_amounts(queryset, amount, *, mode, currency=None, divisor=1):
    if currency is not None:
        queryset = queryset.annotate(currency=Value(currency))
    rows = queryset.annotate(mode=mode).values("currency", "mode").order_by().annotate(
        total=Sum(amount, output_field=DecimalField()),
    )
    return [
        {
            "currency": row["currency"],
            "mode": row["mode"],
            "amount": str(Decimal(row["total"]) / divisor),
        }
        for row in rows
    ]


def dashboard_revenue(params=None):
    """Aggregate recorded payments by source, currency and known gateway mode."""
    dates = date_range(params)
    start, end = dates
    gateway = Case(
        When(razorpay_key_id__startswith="rzp_live_", then=Value("live")),
        When(razorpay_key_id__startswith="rzp_test_", then=Value("test")),
        default=Value("unknown"), output_field=CharField(),
    )
    survey_gateway = Case(
        When(razorpay_order_id__startswith="order_mock_", then=Value("mock")),
        default=Value("unknown"), output_field=CharField(),
    )
    surveys = filter_by_date(SurveyPayment.objects.all(), dates)
    hosts = filter_by_date(HostEventCreditOrder.objects.all(), dates)
    partners = filter_by_date(
        PartnerSubscription.objects.filter(GATEWAY_CHECKOUT, is_test=False, price__gt=0),
        dates,
    )

    survey_paid = surveys.filter(status=SurveyPayment.Status.SUCCESS)
    host_paid = hosts.filter(status=HostEventCreditOrder.Status.PAID)
    partner_paid = paid_partner_subscriptions(partners)
    partner_checkouts = partners.filter(checkout_cancelled_at__isnull=True, razorpay_refund_id__isnull=True)

    sources = [
        {
            "kind": "partner-subscriptions", "label": "Partner subscriptions",
            "amounts": revenue_amounts(partner_paid, F("price") * F("paid_cycles"), mode=gateway, currency="INR"),
            "paid": partner_paid.count(),
            "pending": partner_checkouts.filter(status=PartnerSubscription.Status.PENDING).count(),
            "failed": partner_checkouts.filter(status=PartnerSubscription.Status.PAST_DUE).count(),
        },
        {
            "kind": "host-credit-orders", "label": "Event host credits",
            "amounts": revenue_amounts(host_paid, "amount_paise", mode=gateway, divisor=100),
            "paid": host_paid.count(),
            "pending": hosts.filter(status=HostEventCreditOrder.Status.PENDING).count(),
            "failed": hosts.filter(status=HostEventCreditOrder.Status.FAILED).count(),
        },
        {
            "kind": "survey-payments", "label": "Survey payments",
            "amounts": revenue_amounts(survey_paid, "amount", mode=survey_gateway),
            "paid": survey_paid.count(),
            "pending": surveys.filter(status=SurveyPayment.Status.PENDING).count(),
            "failed": surveys.filter(status=SurveyPayment.Status.FAILED).count(),
        },
    ]
    return {
        "sources": sources,
        "partner_refund_references": partners.filter(razorpay_refund_id__isnull=False).count(),
        "date_from": start.isoformat() if start else None,
        "date_to": end.isoformat() if end else None,
    }


BILLING_KINDS = {
    "survey-payments": {
        "title": "Survey payments", "model": SurveyPayment,
        "related": ("user", "user__customer_profile", "user__vendor_profile", "survey", "pricing_option", "coupon"),
        "headers": ["Account", "Survey", "Amount", "Status", "Gateway mode", "Created"],
        "search": ("user__email", "user__username", "survey__title", "pricing_option__name", "coupon__code", "razorpay_order_id", "razorpay_payment_id"),
        "row": survey_row, "detail": survey_detail, "summary": survey_summary,
    },
    "host-credit-orders": {
        "title": "Host credit purchases", "model": HostEventCreditOrder,
        "related": ("host__user", "host__user__customer_profile"),
        "headers": ["Account", "Credits", "Amount", "Status", "Gateway mode", "Created"],
        "search": ("host__user__email", "host__user__username", "host__company_name", "razorpay_order_id", "razorpay_payment_id"),
        "row": host_row, "detail": host_detail, "summary": host_summary,
    },
    "partner-subscriptions": {
        "title": "Partner subscriptions", "model": PartnerSubscription,
        "related": ("user", "user__customer_profile", "user__vendor_profile"),
        "headers": ["Account", "Plan", "Price per period", "Period (months)", "Paid cycles", "Status", "Gateway mode", "Created"],
        "search": ("user__email", "user__username", "plan_name", "razorpay_order_id", "razorpay_subscription_id", "razorpay_payment_link_id", "razorpay_refund_id"),
        "row": partner_row, "detail": partner_detail, "summary": partner_summary,
    },
}


def billing_kind(kind):
    config = BILLING_KINDS.get(kind)
    if config is None:
        raise NotFound("Unknown billing category.")
    return config


def billing_gateway_filters(kind):
    if kind == "survey-payments":
        mock = Q(razorpay_order_id__startswith="order_mock_")
        return [("mock", "Mock", mock), ("unknown", "Unknown", ~mock)]

    live = Q(razorpay_key_id__startswith="rzp_live_")
    test = Q(razorpay_key_id__startswith="rzp_test_")
    if kind == "host-credit-orders":
        return [("live", "Live", live), ("test", "Gateway test", test), ("unknown", "Unknown", ~(live | test))]

    no_gateway = Q()
    for field_name in ("razorpay_order_id", "razorpay_subscription_id", "razorpay_payment_link_id"):
        no_gateway &= Q(**{f"{field_name}__isnull": True}) | Q(**{field_name: ""})
    real_gateway = Q(is_test=False) & ~no_gateway
    return [
        ("live", "Live", real_gateway & live),
        ("test", "Gateway test", real_gateway & test),
        ("unknown", "Unknown", real_gateway & ~(live | test)),
        ("test-activation", "Test activation", Q(is_test=True)),
        ("no-gateway", "No gateway", Q(is_test=False) & no_gateway),
    ]


def billing_list(request):
    kind = request.query_params.get("kind", "survey-payments")
    config = billing_kind(kind)
    queryset = config["model"].objects.select_related(*config["related"])
    search = request.query_params.get("q", "").strip()[:200]
    if search:
        match = Q()
        for column in config["search"]:
            match |= Q(**{column + "__icontains": search})
        try:
            match |= Q(pk=UUID(search))
        except ValueError:
            pass
        queryset = queryset.filter(match)

    choices = config["model"].Status.choices
    status = request.query_params.get("filter", "")
    if status in dict(choices):
        queryset = queryset.filter(status=status)
    queryset = filter_by_date(queryset, date_range(request.query_params))
    gateway_filters = billing_gateway_filters(kind)
    gateway_mode_filter = request.query_params.get("gateway_mode")
    for value, _, condition in gateway_filters:
        if gateway_mode_filter == value:
            queryset = queryset.filter(condition)
            break
    page = Paginator(queryset.order_by("-created_at", "-pk"), 20).get_page(request.query_params.get("page"))
    return {
        "title": config["title"], "headers": config["headers"],
        "rows": [{"id": str(obj.pk), "values": config["row"](obj)} for obj in page],
        "filters": [{"value": value, "label": label} for value, label in choices],
        "filter_label": "Status", "date_filter_label": "Billing record date",
        "extra_filters": [filter_group("gateway_mode", "Gateway mode", [(value, label) for value, label, _ in gateway_filters])],
        "summary": config["summary"](queryset),
        "page": page.number, "pages": page.paginator.num_pages, "total": page.paginator.count,
    }


def billing_detail(request, kind, pk):
    config = billing_kind(kind)
    try:
        identifier = UUID(str(pk))
    except ValueError:
        raise NotFound("Billing record not found.")
    obj = get_object_or_404(config["model"].objects.select_related(*config["related"]), pk=identifier)
    return {"title": config["title"], "sections": config["detail"](obj)}


def status_totals(queryset):
    counts = dict(queryset.values("status").order_by().annotate(total=Count("pk")).values_list("status", "total"))
    return [(label, counts.get(value, 0)) for value, label in queryset.model._meta.get_field("status").choices]


def reports(request):
    dates = date_range(request.query_params)
    account_rows = [(resource.title, filter_by_date(resource.queryset(), dates,
                     "created_at" if resource.key == "users" else "user__created_at").count()) for resource in RESOURCES.values()
                    if resource.key != "users" or request.user.is_superuser]
    projects = filter_by_date(EventProject.objects.all(), dates)
    inquiries = filter_by_date(VendorInquiry.objects.all(), dates)
    surveys = filter_by_date(Survey.objects.all(), dates)
    responses = filter_by_date(SurveyResponse.objects.all(), dates, "submitted_at")
    sections = [
        section("Accounts", account_rows),
        section("Event projects", [("Total projects", projects.count()), *status_totals(projects)]),
        section("Vendor inquiries", [("Total inquiries", inquiries.count()), *status_totals(inquiries)]),
        section("Surveys", [("Total surveys", surveys.count()), *status_totals(surveys),
                             ("Total responses", responses.count())]),
    ]
    if request.user.is_superuser:
        for config in BILLING_KINDS.values():
            sections.append({"title": config["title"], "fields": config["summary"](filter_by_date(config["model"].objects.all(), dates))})
    return {"title": "Reports", "sections": sections}
