"""Read-only operational records for the management portal."""

from dataclasses import dataclass
from uuid import UUID

from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404

from accounts.models import AuditAction, AuditLog, InquiryStatus, UserType, VendorInquiry
from management_portal.services import display_value
from projects.models import EventProject
from survey.models import Question, Survey, SurveyResponse

from .filters import date_range, filter_by_date, filter_group


@dataclass(frozen=True)
class Operation:
    title: str
    model: type
    columns: tuple
    search: tuple
    related: tuple
    order: str
    filter_field: str = ""
    filters: tuple = ()
    count_field: str = ""

    def queryset(self):
        records = self.model.objects.select_related(*self.related).order_by(self.order, "-pk")
        if self.count_field:
            records = records.annotate(related_count=Count(self.count_field))
        return records


OPERATIONS = {
    "event-projects": Operation(
        "Event Projects", EventProject,
        (("project_name", "Project"), ("owner__username", "Owner"), ("event_city", "City"),
         ("proposed_date", "Event date"), ("status", "Status"), ("created_at", "Created")),
        ("project_name", "owner__username", "owner__email", "event_city", "organiser_name"),
        ("owner",), "-created_at", "status", EventProject.Status.choices,
    ),
    "vendor-inquiries": Operation(
        "Vendor Inquiries", VendorInquiry,
        (("sender_name", "Sender"), ("vendor__business_name", "Vendor"), ("project__project_name", "Project"),
         ("status", "Status"), ("created_at", "Created"), ("updated_at", "Last activity")),
        ("sender_name", "sender_email", "vendor__business_name", "project__project_name"),
        ("vendor", "project"), "-updated_at", "status", InquiryStatus.choices,
    ),
    "surveys": Operation(
        "Surveys", Survey,
        (("title", "Survey"), ("created_by__username", "Owner"), ("status", "Status"),
         ("related_count", "Responses"), ("visibility", "Visibility"), ("created_at", "Created")),
        ("title", "created_by__username", "created_by__email", "project__project_name"),
        ("created_by", "project", "pricing_option", "applied_coupon"), "-created_at",
        "status", Survey.Status.choices, "responses",
    ),
    "survey-responses": Operation(
        "Survey Responses", SurveyResponse,
        (("survey__title", "Survey"), ("respondent", "Respondent"),
         ("related_count", "Answers"), ("submitted_at", "Submitted")),
        ("survey__title", "user__username", "user__email"),
        ("survey", "user"), "-submitted_at", "user__isnull",
        (("anonymous", "Anonymous"), ("registered", "Registered")), "answers",
    ),
    "activity-logs": Operation(
        "Activity Logs", AuditLog,
        (("timestamp", "Time"), ("actor__username", "Actor"), ("action", "Action"),
         ("correlation_id", "Correlation ID")),
        ("actor__username", "actor__email", "action", "correlation_id"),
        ("actor",), "-timestamp", "action", AuditAction.choices,
    ),
}


def get_operation(key):
    operation = OPERATIONS.get(key)
    if operation is None:
        raise Http404
    return operation


def record_value(record, path):
    if path == "respondent":
        return record.user.username if record.user else "Anonymous"
    if "__" in path:
        field, remaining = path.split("__", 1)
        related = getattr(record, field)
        return record_value(related, remaining) if related is not None else "—"
    if getattr(record, path) in (None, ""):
        return "—"
    return display_value(record, path)


def fields(record, columns):
    return [{"label": label, "value": record_value(record, path)} for path, label in columns]


def section(title, record, columns):
    return {"title": title, "fields": fields(record, columns)}


def operations_list(request, key):
    operation = get_operation(key)
    records = operation.queryset()
    params = request.query_params
    query = params.get("q", "").strip()[:200]
    if query:
        match = Q()
        for path in operation.search:
            match |= Q(**{f"{path}__icontains": query})
        try:
            match |= Q(pk=UUID(query))
        except ValueError:
            pass
        records = records.filter(match)

    selected = params.get("filter", "")
    if selected in dict(operation.filters):
        value = selected == "anonymous" if key == "survey-responses" else selected
        records = records.filter(**{operation.filter_field: value})

    date_field, date_label = {
        "event-projects": ("proposed_date", "Event date"),
        "vendor-inquiries": ("created_at", "Inquiry creation date"),
        "surveys": ("created_at", "Survey creation date"),
        "survey-responses": ("submitted_at", "Submission date"),
        "activity-logs": ("timestamp", "Activity date"),
    }[key]
    is_event_date = key == "event-projects"
    records = filter_by_date(records, date_range(params, include_future=is_event_date), date_field, is_date=is_event_date)
    extra_filters = []
    if key == "event-projects":
        categories = tuple((category, category) for category in EventProject.objects.exclude(event_category="")
                           .order_by("event_category").values_list("event_category", flat=True).distinct())
        extra_filters = [
            filter_group("visibility", "Visibility", EventProject.Visibility.choices),
            filter_group("category", "Category", categories),
        ]
        if params.get("visibility") in EventProject.Visibility.values:
            records = records.filter(visibility=params["visibility"])
        if params.get("category") in dict(categories):
            records = records.filter(event_category=params["category"])
    elif key == "vendor-inquiries":
        partner_types = ((UserType.VENDOR, "Service Provider"), (UserType.EVENT_MANAGER, "Event Manager"))
        extra_filters = [filter_group("partner_type", "Partner type", partner_types)]
        if params.get("partner_type") in dict(partner_types):
            records = records.filter(vendor__user__user_type=params["partner_type"])
    elif key == "surveys":
        extra_filters = [
            filter_group("visibility", "Visibility", Survey.Visibility.choices),
            filter_group("payment_status", "Payment status", (("paid", "Paid"), ("unpaid", "Unpaid"))),
        ]
        if params.get("visibility") in Survey.Visibility.values:
            records = records.filter(visibility=params["visibility"])
        if params.get("payment_status") in ("paid", "unpaid"):
            records = records.filter(is_paid=params["payment_status"] == "paid")

    page = Paginator(records, 20).get_page(params.get("page"))
    return {
        "title": operation.title,
        "headers": [label for _, label in operation.columns],
        "rows": [{"id": str(record.pk), "values": [record_value(record, path) for path, _ in operation.columns]}
                 for record in page],
        "page": page.number,
        "pages": page.paginator.num_pages,
        "total": page.paginator.count,
        "filters": [{"value": value, "label": label} for value, label in operation.filters],
        "filter_label": {"survey-responses": "Respondent type", "activity-logs": "Action"}.get(key, "Status"),
        "date_filter_label": date_label,
        "extra_filters": extra_filters,
    }


def project_sections(record):
    sections = [
        section("Project information", record, (
            ("id", "Record ID"), ("project_name", "Project name"), ("owner__username", "Owner"),
            ("owner__email", "Owner email"), ("status", "Status"), ("visibility", "Visibility"),
            ("event_segment", "Event segment"), ("event_category", "Event category"),
            ("event_subcategory", "Event subcategory"), ("project_description", "Description"),
            ("event_objective", "Objective"), ("created_at", "Created"), ("updated_at", "Updated"),
        )),
        section("Organiser", record, (
            ("organiser_name", "Name"), ("designation", "Designation"), ("official_email", "Email"),
            ("contact_number", "Contact number"), ("organiser_country", "Country"),
            ("organiser_region", "Region"),
        )),
        section("Event details", record, (
            ("event_country", "Country"), ("event_state", "State"), ("event_city", "City"),
            ("event_locality", "Locality"), ("proposed_date", "Proposed date"), ("duration", "Duration"),
            ("expected_attendance", "Expected attendance"), ("event_format", "Format"),
            ("target_audience", "Target audience"), ("estimated_budget_range", "Estimated budget"),
            ("currency", "Currency"), ("required_services", "Required services"),
        )),
        section("Research requirements", record, (
            ("research_objective", "Objective"), ("research_start_date", "Start date"),
            ("research_end_date", "End date"),
        )),
    ]
    sections.append({"title": "Related records", "fields": [
        {"label": "Vendor assignments", "value": str(record.event_vendors.count())},
        {"label": "Vendor inquiries", "value": str(record.vendor_inquiries.count())},
        {"label": "Surveys", "value": str(record.surveys.count())},
        {"label": "Documents", "value": str(record.documents.count())},
    ]})
    return sections


def inquiry_sections(record):
    sections = [section("Inquiry details", record, (
        ("id", "Record ID"), ("sender_name", "Sender"), ("sender_email", "Sender email"),
        ("sender_phone", "Sender phone"), ("vendor__business_name", "Vendor"),
        ("project__project_name", "Project"), ("status", "Status"), ("event_date", "Event date"),
        ("estimated_guests", "Estimated guests"), ("estimated_budget", "Estimated budget"),
        ("message", "Message"), ("created_at", "Created"), ("updated_at", "Updated"),
    ))]
    for index, reply in enumerate(record.replies.order_by("created_at", "pk"), start=1):
        sections.append(section(f"Reply {index}", reply, (
            ("sender_name", "Sender"), ("is_vendor_reply", "Vendor reply"), ("body", "Message"),
            ("quotation_amount", "Quotation amount (INR)"), ("quotation_status", "Quotation status"),
            ("created_at", "Sent"),
        )))
    return sections


def survey_sections(record):
    sections = [section("Survey details", record, (
        ("id", "Record ID"), ("title", "Title"), ("description", "Description"),
        ("created_by__username", "Owner"), ("created_by__email", "Owner email"),
        ("project__project_name", "Project"), ("status", "Status"), ("visibility", "Visibility"),
        ("allow_anonymous", "Anonymous responses allowed"), ("duplicate_rule", "Duplicate rule"),
        ("start_date", "Start date"), ("end_date", "End date"), ("related_count", "Responses"),
        ("created_at", "Created"), ("updated_at", "Updated"),
    )), section("Publishing and AI credits", record, (
        ("pricing_option__name", "Pricing plan"), ("applied_coupon__code", "Coupon"),
        ("is_paid", "Publishing fee paid"), ("ai_credits_allocated", "AI credits allocated"),
        ("ai_credits_used", "AI credits used"), ("ai_credits_remaining", "AI credits remaining"),
    ))]
    for index, question in enumerate(record.questions.prefetch_related("choices"), start=1):
        question_section = section(f"Question {index}", question, (
            ("text", "Question"), ("question_type", "Type"), ("is_required", "Required"),
        ))
        if question.is_rating:
            question_section["fields"].extend(fields(question, (("min_rating", "Minimum rating"), ("max_rating", "Maximum rating"))))
        choices = [choice.text for choice in question.choices.all()]
        if choices:
            question_section["fields"].append({"label": "Choices", "value": "\n".join(choices)})
        sections.append(question_section)
    return sections


def answer_value(answer):
    if answer.question.question_type in (Question.QuestionType.SINGLE, Question.QuestionType.MULTIPLE):
        choices = {str(choice.pk): choice.text for choice in answer.question.choices.all()}
        values = answer.value if isinstance(answer.value, list) else [answer.value]
        return ", ".join(choices.get(str(value), str(value)) for value in values) or "—"
    return record_value(answer, "value")


def response_sections(record):
    answers = record.answers.select_related("question").prefetch_related("question__choices").order_by("question__order", "question__created_at", "pk")
    return [section("Response details", record, (
        ("id", "Record ID"), ("survey__title", "Survey"), ("respondent", "Respondent"),
        ("submitted_at", "Submitted"), ("related_count", "Answers"),
    )), {"title": "Answers", "fields": [
        {"label": f"{index}. {answer.question.text}", "value": answer_value(answer)}
        for index, answer in enumerate(answers, start=1)
    ]}]


def audit_sections(record):
    sections = [section("Activity details", record, (
        ("id", "Record ID"), ("action", "Action"), ("actor__username", "Actor"),
        ("actor__email", "Actor email"), ("timestamp", "Timestamp"),
        ("correlation_id", "Correlation ID"),
    ))]
    details = record.details
    if isinstance(details, dict) and details.get("source") == "management_portal":
        context = [{"label": "Source", "value": "Admin portal"}]
        if details.get("resource") in ("survey-pricing", "coupons"):
            context.append({"label": "Resource", "value": details["resource"]})
            if details.get("operation") in ("create", "update"):
                context.append({"label": "Operation", "value": details["operation"]})
            if isinstance(details.get("object_id"), str):
                context.append({"label": "Record ID", "value": details["object_id"]})
        sections.append({"title": "Portal activity", "fields": context})
    return sections


def operations_detail(request, key, pk):
    record = get_object_or_404(get_operation(key).queryset(), pk=pk)
    if key == "event-projects":
        title, sections = record.project_name, project_sections(record)
    elif key == "vendor-inquiries":
        title, sections = f"Inquiry from {record.sender_name}", inquiry_sections(record)
    elif key == "surveys":
        title, sections = record.title, survey_sections(record)
    elif key == "survey-responses":
        title, sections = f"Response to {record.survey.title}", response_sections(record)
    else:
        title, sections = record.get_action_display(), audit_sections(record)
    return {"title": title, "sections": sections}
