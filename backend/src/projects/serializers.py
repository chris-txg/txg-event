import json
import os
import re
from decimal import Decimal
from typing import Any
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from accounts.models import User, UserType, VendorProfile
from management_portal.host_credits import apply_event_creation_credit
from projects.assignment_workflow import PENDING_ASSIGNMENT_STATUSES, change_assignment_status
from projects.models import EventProject, EventProjectDocument, EventVendor

MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
BLOCKED_DOCUMENT_EXTENSIONS = {
    ".exe",
    ".bat",
    ".cmd",
    ".sh",
    ".ps1",
    ".msi",
    ".dll",
    ".js",
    ".vbs",
    ".php",
}

REQUIRED_PROJECT_FIELDS = (
    "project_name",
    "event_segment",
    "event_category",
    "project_description",
    "event_objective",
    "organiser_name",
    "official_email",
    "event_country",
    "event_city",
    "event_format",
    "research_objective",
)


def validate_supporting_document(file_obj: Any) -> None:
    """Validates supporting document size and blocks dangerous executable extensions."""
    if file_obj.size > MAX_DOCUMENT_SIZE_BYTES:
        raise serializers.ValidationError("Supporting document size cannot exceed 10 MB.")
    ext = os.path.splitext(getattr(file_obj, "name", ""))[1].lower()
    if ext in BLOCKED_DOCUMENT_EXTENSIONS:
        raise serializers.ValidationError(f"File extension '{ext}' is not allowed for security reasons.")


class EventProjectDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = EventProjectDocument
        fields = [
            "id",
            "file",
            "original_filename",
            "file_size",
            "uploaded_at",
        ]
        read_only_fields = fields


class EventProjectListSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source="owner.username", read_only=True)
    survey_count = serializers.IntegerField(read_only=True)
    document_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = EventProject
        fields = [
            "id",
            "project_name",
            "status",
            "event_segment",
            "event_category",
            "event_subcategory",
            "event_country",
            "event_city",
            "event_format",
            "proposed_date",
            "currency",
            "estimated_budget_range",
            "required_services",
            "owner_username",
            "survey_count",
            "document_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class EventProjectDetailSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source="owner.username", read_only=True)
    documents = EventProjectDocumentSerializer(many=True, read_only=True)
    survey_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = EventProject
        fields = [
            "id",
            "status",
            "owner_username",
            # A. Basic project information
            "project_name",
            "event_segment",
            "event_category",
            "event_subcategory",
            "project_description",
            "event_objective",
            "organiser_name",
            "designation",
            "official_email",
            "contact_number",
            # B. Event & Organiser location
            "event_country",
            "event_state",
            "event_city",
            "event_locality",
            "organiser_country",
            "organiser_region",
            # C. Proposed event details
            "proposed_date",
            "duration",
            "expected_attendance",
            "event_format",
            "target_audience",
            # D. Budget and services
            "estimated_budget_range",
            "currency",
            "required_services",
            # E. Research requirements
            "research_objective",
            "research_start_date",
            "research_end_date",
            "documents",
            "survey_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class EventProjectCreateUpdateSerializer(serializers.ModelSerializer):
    test_event_price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, write_only=True)
    supporting_documents = serializers.ListField(
        child=serializers.FileField(),
        required=False,
        write_only=True,
        help_text="Optional list of supporting document files (max 10 MB each).",
    )
    required_services = serializers.JSONField(required=False, default=list)

    class Meta:
        model = EventProject
        fields = [
            "id",
            "status",
            "test_event_price",
            # A. Basic project information
            "project_name",
            "event_segment",
            "event_category",
            "event_subcategory",
            "project_description",
            "event_objective",
            "organiser_name",
            "designation",
            "official_email",
            "contact_number",
            # B. Event & Organiser location
            "event_country",
            "event_state",
            "event_city",
            "event_locality",
            "organiser_country",
            "organiser_region",
            # C. Proposed event details
            "proposed_date",
            "duration",
            "expected_attendance",
            "event_format",
            "target_audience",
            # D. Budget and services
            "estimated_budget_range",
            "currency",
            "required_services",
            # E. Research requirements
            "research_objective",
            "research_start_date",
            "research_end_date",
            "supporting_documents",
        ]
        read_only_fields = ["id"]

    def validate_required_services(self, value: Any) -> list[str]:
        if value is None or value == "":
            return []
        if isinstance(value, str):
            try:
                parsed = json.loads(value)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            except json.JSONDecodeError:
                return [item.strip() for item in value.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        raise serializers.ValidationError("required_services must be a list of service names.")

    def validate_supporting_documents(self, files: list[Any]) -> list[Any]:
        for file_obj in files:
            validate_supporting_document(file_obj)
        return files

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        import re

        request = self.context.get("request")
        publishing_draft = (
            self.instance is not None
            and self.instance.status == EventProject.Status.DRAFT
            and attrs.get("status") == EventProject.Status.CREATED
        )
        if (
            request is not None
            and getattr(request.user, "user_type", None) in (UserType.VENDOR, UserType.EVENT_MANAGER)
            and (self.instance is None or publishing_draft)
        ):
            raise PermissionDenied("Service Providers and Event Managers can join events through project assignments.")

        person_pattern = re.compile(r"^[A-Za-z][A-Za-z\s.'-]*$")
        place_pattern = re.compile(r"^[A-Za-z][A-Za-z\s.-]*$")

        field_errors: dict[str, str] = {}
        for field in ("organiser_name", "designation"):
            val = str(attrs.get(field) or "").strip()
            if val and not person_pattern.match(val):
                field_errors[field] = "Must contain only letters and valid punctuation."

        for field in ("organiser_country", "organiser_region", "event_country", "event_state", "event_city"):
            val = str(attrs.get(field) or "").strip()
            if val and not place_pattern.match(val):
                field_errors[field] = "Must contain only letters."

        expected_attendance = attrs.get("expected_attendance", "")
        if re.fullmatch(r"-?\d+(?:\.\d+)?", expected_attendance) and Decimal(expected_attendance) <= 0:
            field_errors["expected_attendance"] = "Expected attendance must be greater than 0."

        duration = str(attrs.get("duration") or "").strip()
        if duration and re.match(r"^0+(?:\.0+)?(?:\s|$)", duration):
            field_errors["duration"] = "Duration must be greater than 0."

        if field_errors:
            raise serializers.ValidationError(field_errors)

        research_start = attrs.get("research_start_date", getattr(self.instance, "research_start_date", None))
        research_end = attrs.get("research_end_date", getattr(self.instance, "research_end_date", None))
        if research_start and research_end and research_start > research_end:
            raise serializers.ValidationError(
                {"research_end_date": "Research end date cannot be earlier than research start date."}
            )

        target_status = attrs.get(
            "status",
            getattr(self.instance, "status", EventProject.Status.CREATED),
        )
        if target_status == EventProject.Status.CREATED:
            missing: dict[str, str] = {}
            for field in REQUIRED_PROJECT_FIELDS:
                val = attrs.get(field, getattr(self.instance, field, ""))
                if not str(val or "").strip():
                    missing[field] = "This field is required when creating a project."
            if missing:
                raise serializers.ValidationError(missing)

        return attrs

    def _save_documents(self, project: EventProject, files: list[Any]) -> None:
        for file_obj in files:
            EventProjectDocument.objects.create(
                project=project,
                file=file_obj,
                original_filename=getattr(file_obj, "name", "document")[:255],
                file_size=getattr(file_obj, "size", 0),
            )

    def create(self, validated_data: dict[str, Any]) -> EventProject:
        documents = validated_data.pop("supporting_documents", [])
        confirmed_price = validated_data.pop("test_event_price", None)
        project = EventProject(**validated_data)
        with transaction.atomic():
            if project.status == EventProject.Status.CREATED:
                apply_event_creation_credit(project.owner, project.pk, confirmed_price)
            project.save(force_insert=True)
            self._save_documents(project, documents)
        return project

    def update(self, instance: EventProject, validated_data: dict[str, Any]) -> EventProject:
        documents = validated_data.pop("supporting_documents", [])
        confirmed_price = validated_data.pop("test_event_price", None)
        with transaction.atomic():
            instance = EventProject.objects.select_for_update().get(pk=instance.pk)
            if instance.status == EventProject.Status.DRAFT and validated_data.get("status") == EventProject.Status.CREATED:
                apply_event_creation_credit(instance.owner, instance.pk, confirmed_price)
            project = super().update(instance, validated_data)
            self._save_documents(project, documents)
        return project


class EventVendorWorkflowSerializer(serializers.ModelSerializer):
    recipient_id = serializers.UUIDField(read_only=True)


class EventVendorListSerializer(EventVendorWorkflowSerializer):
    partner_id = serializers.UUIDField(read_only=True)
    vendor_id = serializers.SerializerMethodField()
    vendor_name = serializers.SerializerMethodField()
    vendor_category = serializers.SerializerMethodField()
    vendor_city = serializers.CharField(source="partner_profile.city", read_only=True, default="")
    is_verified_vendor = serializers.BooleanField(source="partner_profile.is_verified_vendor", read_only=True, default=False)
    vendor_phone = serializers.CharField(source="partner.phone_number", read_only=True, default="")
    vendor_email = serializers.EmailField(source="partner.email", read_only=True, default="")
    partner_type = serializers.CharField(source="partner.user_type", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "project_id",
            "partner_id",
            "partner_type",
            "vendor_id",
            "vendor_name",
            "vendor_category",
            "vendor_city",
            "is_verified_vendor",
            "vendor_phone",
            "vendor_email",
            "service_type",
            "status",
            "status_display",
            "agreed_budget",
            "proposed_quote",
            "marketplace_message",
            "marketplace_submitted_at",
            "created_by",
            "confirmed_by",
            "confirmed_at",
            "recipient_id",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_vendor_name(self, assignment) -> str:
        profile = assignment.partner_profile
        return profile.business_name if profile else assignment.partner.username

    def get_vendor_id(self, assignment) -> str:
        profile = assignment.partner_profile
        return str(profile.pk if profile else assignment.partner_id)

    def get_vendor_category(self, assignment) -> str:
        profile = assignment.partner_profile
        if profile:
            return profile.service_category_names()
        return ", ".join(category.name for category in assignment.partner.partner_categories.all()
                         if category.is_active and category.for_event_managers)


class EventVendorCreateSerializer(EventVendorListSerializer):
    vendor_id = serializers.UUIDField(required=False, write_only=True)
    partner_id = serializers.UUIDField(required=False)
    category_id = serializers.UUIDField(required=False, write_only=True)
    service_type = serializers.CharField(required=False, allow_blank=True, default="", max_length=120)

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "vendor_id",
            "partner_id",
            "vendor_name",
            "vendor_category",
            "category_id",
            "service_type",
            "status",
            "agreed_budget",
            "notes",
            "created_by",
            "confirmed_by",
            "confirmed_at",
            "recipient_id",
            "created_at",
        ]
        read_only_fields = [
            "id", "vendor_name", "vendor_category", "created_at", "created_by", "confirmed_by", "confirmed_at",
            "recipient_id",
        ]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        project = self.context["project"]
        if project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError(
                {"project": "Vendors cannot be assigned while the event project is in draft state."}
            )
        if attrs.get("status", EventVendor.BookingStatus.SHORTLISTED) not in PENDING_ASSIGNMENT_STATUSES:
            raise serializers.ValidationError({"status": "A new request must be pending until the recipient accepts it."})

        vendor_id = attrs.pop("vendor_id", None)
        partner_id = attrs.pop("partner_id", None)
        if bool(vendor_id) == bool(partner_id):
            raise serializers.ValidationError({"partner_id": "Provide either a partner account ID or a vendor profile ID."})
        identifier = "vendor_id" if vendor_id else "partner_id"
        if vendor_id:
            profile = VendorProfile.objects.select_related("user").filter(pk=vendor_id, user__user_type__in=(UserType.VENDOR, UserType.EVENT_MANAGER)).first()
            if profile is None:
                raise serializers.ValidationError({identifier: "The specified partner profile does not exist."})
            partner = profile.user
        else:
            partner = User.objects.filter(pk=partner_id, user_type__in=(UserType.VENDOR, UserType.EVENT_MANAGER)).first()
            if partner is None:
                raise serializers.ValidationError({identifier: "The specified partner account does not exist."})
            profile = getattr(partner, "vendor_profile", None)
            if profile is None:
                raise serializers.ValidationError({identifier: "The partner must have a business profile."})
        if project.owner_id == partner.pk:
            raise serializers.ValidationError({identifier: "You cannot assign your own account to your event."})
        if EventVendor.objects.filter(project=project, partner=partner).exists():
            raise serializers.ValidationError(
                {identifier: "This partner is already added to this event project."}
            )
        attrs["partner_id"] = partner.pk
        attrs["vendor_id"] = profile.pk if partner.user_type == UserType.VENDOR else None
        category_id = attrs.pop("category_id", None)
        if category_id or not attrs.get("service_type"):
            categories = profile.service_categories()
            if category_id:
                category = next((category for category in categories if category.pk == category_id), None)
                if not category:
                    raise serializers.ValidationError({"category_id": "Choose an active category offered by this partner."})
                attrs["service_type"] = category.name
            elif partner.user_type == UserType.VENDOR:
                attrs["service_type"] = profile.service_category_code() or "Uncategorized"
            else:
                attrs["service_type"] = categories[0].name if categories else "Event Manager"
        return attrs

    @transaction.atomic
    def create(self, validated_data: dict[str, Any]) -> EventVendor:
        partner = User.objects.select_for_update().get(pk=validated_data.pop("partner_id"))
        project = EventProject.objects.select_for_update().get(pk=self.context["project"].pk)
        if project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError({"project": "Vendors cannot be assigned while the event project is in draft state."})
        if EventVendor.objects.filter(project=project, partner=partner).exists():
            identifier = "vendor_id" if "vendor_id" in self.initial_data else "partner_id"
            raise serializers.ValidationError({identifier: "This partner is already added to this event project."})
        return EventVendor.objects.create(
            project=project,
            partner=partner,
            created_by=self.context["request"].user,
            **validated_data,
        )


class EventVendorUpdateSerializer(EventVendorWorkflowSerializer):
    class Meta:
        model = EventVendor
        fields = [
            "service_type", "status", "agreed_budget", "notes", "created_by", "confirmed_by",
            "confirmed_at", "recipient_id",
        ]
        read_only_fields = ["created_by", "confirmed_by", "confirmed_at", "recipient_id"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if self.instance and self.instance.project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError(
                {"project": "Vendor assignments cannot be modified while the event project is in draft state."}
            )
        return attrs

    @transaction.atomic
    def update(self, instance, validated_data):
        assignment = EventVendor.objects.select_related("project").select_for_update().get(pk=instance.pk)
        if assignment.project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError({"project": "Vendor assignments cannot be modified while the event project is in draft state."})
        if "status" in validated_data:
            change_assignment_status(assignment, validated_data.pop("status"), self.context["request"].user)
        return super().update(assignment, validated_data)


class EventVendorBudgetSummarySerializer(serializers.Serializer):
    total_allocated_budget = serializers.DecimalField(max_digits=14, decimal_places=2)
    total_vendors_count = serializers.IntegerField()
    confirmed_vendors_count = serializers.IntegerField()
    estimated_budget_range = serializers.CharField()
    by_service_type = serializers.DictField()


CONTACT_EMAIL = re.compile(r"[\w.!#$%&'*+/=?^_`{|}~-]+@[\w.-]+\.[a-z]{2,}", re.IGNORECASE)
CONTACT_PHONE = re.compile(r"(?<!\w)\+?\(?\d(?:[ .()\t-]*\d){9,14}(?!\w)")


def redact_contact_text(value: str) -> str:
    value = CONTACT_EMAIL.sub("[contact hidden]", value)
    return CONTACT_PHONE.sub("[contact hidden]", value)


class PartnerEventContactPrivacyMixin:
    """Keep recognizable contact details out of partner event previews and briefs."""

    contact_text_fields = (
        "project_name", "project_description", "event_objective", "target_audience",
        "organiser_name", "designation", "event_segment", "event_category", "event_subcategory",
        "event_country", "event_state", "event_city", "event_locality", "event_format",
        "duration", "expected_attendance", "service_type", "marketplace_message", "message", "notes",
    )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for field in self.contact_text_fields:
            if isinstance(data.get(field), str):
                data[field] = redact_contact_text(data[field])
        if isinstance(data.get("required_services"), list):
            data["required_services"] = [
                redact_contact_text(service) if isinstance(service, str) else service
                for service in data["required_services"]
            ]
        return data


class VendorAssignmentSerializer(PartnerEventContactPrivacyMixin, EventVendorWorkflowSerializer):
    """Serializer for a vendor viewing the event projects they are assigned to."""
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    project_created_at = serializers.DateTimeField(source="project.created_at", read_only=True)
    event_city = serializers.CharField(source="project.event_city", read_only=True)
    event_country = serializers.CharField(source="project.event_country", read_only=True)
    proposed_date = serializers.DateField(source="project.proposed_date", read_only=True)
    event_format = serializers.CharField(source="project.event_format", read_only=True)
    organiser_name = serializers.CharField(source="project.organiser_name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "project_id",
            "project_name",
            "project_created_at",
            "event_city",
            "event_country",
            "proposed_date",
            "event_format",
            "organiser_name",
            "service_type",
            "status",
            "status_display",
            "agreed_budget",
            "proposed_quote",
            "marketplace_message",
            "marketplace_submitted_at",
            "created_by",
            "confirmed_by",
            "confirmed_at",
            "recipient_id",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not instance.can_access_organiser_details:
            data["organiser_name"] = ""
        return data


class VendorProjectDetailSerializer(PartnerEventContactPrivacyMixin, EventVendorWorkflowSerializer):
    """Non-confidential project brief for an assigned vendor."""
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    project_created_at = serializers.DateTimeField(source="project.created_at", read_only=True)
    event_segment = serializers.CharField(source="project.event_segment", read_only=True)
    event_category = serializers.CharField(source="project.event_category", read_only=True)
    event_subcategory = serializers.CharField(source="project.event_subcategory", read_only=True)
    project_description = serializers.CharField(source="project.project_description", read_only=True)
    event_objective = serializers.CharField(source="project.event_objective", read_only=True)
    organiser_name = serializers.CharField(source="project.organiser_name", read_only=True)
    designation = serializers.CharField(source="project.designation", read_only=True)
    event_country = serializers.CharField(source="project.event_country", read_only=True)
    event_state = serializers.CharField(source="project.event_state", read_only=True)
    event_city = serializers.CharField(source="project.event_city", read_only=True)
    event_locality = serializers.CharField(source="project.event_locality", read_only=True)
    proposed_date = serializers.DateField(source="project.proposed_date", read_only=True)
    duration = serializers.CharField(source="project.duration", read_only=True)
    expected_attendance = serializers.CharField(source="project.expected_attendance", read_only=True)
    event_format = serializers.CharField(source="project.event_format", read_only=True)
    target_audience = serializers.CharField(source="project.target_audience", read_only=True)
    required_services = serializers.JSONField(source="project.required_services", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "project_id",
            "project_name",
            "project_created_at",
            "event_segment",
            "event_category",
            "event_subcategory",
            "project_description",
            "event_objective",
            "organiser_name",
            "designation",
            "event_country",
            "event_state",
            "event_city",
            "event_locality",
            "proposed_date",
            "duration",
            "expected_attendance",
            "event_format",
            "target_audience",
            "required_services",
            "service_type",
            "status",
            "status_display",
            "agreed_budget",
            "proposed_quote",
            "marketplace_message",
            "marketplace_submitted_at",
            "created_by",
            "confirmed_by",
            "confirmed_at",
            "recipient_id",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not instance.can_access_organiser_details:
            for field in ("organiser_name", "designation", "event_objective", "target_audience"):
                data[field] = ""
        return data


class EventMarketplaceSerializer(PartnerEventContactPrivacyMixin, serializers.ModelSerializer):
    already_assigned = serializers.SerializerMethodField()
    existing_assignment_id = serializers.UUIDField(read_only=True, allow_null=True)
    existing_assignment_status = serializers.CharField(read_only=True, allow_null=True)

    class Meta:
        model = EventProject
        fields = (
            "id",
            "project_name",
            "created_at",
            "event_category",
            "event_city",
            "event_state",
            "event_country",
            "proposed_date",
            "estimated_budget_range",
            "currency",
            "expected_attendance",
            "required_services",
            "already_assigned",
            "existing_assignment_id",
            "existing_assignment_status",
        )
        read_only_fields = fields

    def get_already_assigned(self, event) -> bool:
        return event.existing_assignment_id is not None


class EventMarketplaceDetailSerializer(EventMarketplaceSerializer):
    class Meta(EventMarketplaceSerializer.Meta):
        fields = EventMarketplaceSerializer.Meta.fields + (
            "project_description",
            "event_segment",
            "event_subcategory",
            "event_locality",
            "event_format",
            "duration",
        )
        read_only_fields = fields


class EventMarketplaceFiltersSerializer(serializers.Serializer):
    search = serializers.CharField(required=False, allow_blank=True)
    city = serializers.CharField(required=False, allow_blank=True)
    category = serializers.ListField(child=serializers.CharField(allow_blank=True), required=False)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)

    def validate(self, attrs):
        date_from = attrs.get("date_from")
        date_to = attrs.get("date_to")
        if date_from and date_to and date_from > date_to:
            raise serializers.ValidationError({"date_to": "End date must be on or after the start date."})
        return attrs


class EventMarketplaceEnquirySerializer(serializers.Serializer):
    message = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    quoted_amount = serializers.DecimalField(
        source="proposed_quote", max_digits=12, decimal_places=2, min_value=Decimal("0.01"),
        required=False, allow_null=True,
    )
    category_id = serializers.UUIDField(required=False)

    def validate(self, attrs):
        if not attrs["message"] and attrs.get("proposed_quote") is None:
            raise serializers.ValidationError({"message": "Enter a message or quotation amount."})
        if redact_contact_text(attrs["message"]) != attrs["message"]:
            raise serializers.ValidationError({"message": "Share email addresses and phone numbers through chat."})
        return attrs


class EventMarketplaceQuotaSerializer(serializers.Serializer):
    has_active_plan = serializers.BooleanField()
    monthly_limit = serializers.IntegerField(allow_null=True)
    used = serializers.IntegerField()
    remaining = serializers.IntegerField(allow_null=True)
    period_start = serializers.DateTimeField(allow_null=True)
    period_end = serializers.DateTimeField(allow_null=True)


class EventMarketplaceAssignmentSerializer(PartnerEventContactPrivacyMixin, EventVendorWorkflowSerializer):
    project_id = serializers.UUIDField(read_only=True)
    partner_id = serializers.UUIDField(read_only=True)
    message = serializers.CharField(source="marketplace_message", read_only=True)
    quoted_amount = serializers.DecimalField(source="proposed_quote", max_digits=12, decimal_places=2, read_only=True)
    currency = serializers.CharField(source="project.currency", read_only=True)

    class Meta:
        model = EventVendor
        fields = ("id", "project_id", "partner_id", "service_type", "status", "message",
                  "quoted_amount", "currency", "marketplace_submitted_at", "created_by",
                  "confirmed_by", "confirmed_at", "recipient_id")
        read_only_fields = fields


class EventMarketplaceSubmissionSerializer(EventMarketplaceAssignmentSerializer):
    quota = EventMarketplaceQuotaSerializer(read_only=True)

    class Meta(EventMarketplaceAssignmentSerializer.Meta):
        fields = EventMarketplaceAssignmentSerializer.Meta.fields + ("quota",)
        read_only_fields = fields
