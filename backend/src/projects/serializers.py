import json
import os
from decimal import Decimal
from typing import Any
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.inquiry_realtime import notify_inquiry_changed
from accounts.models import NotificationCategory, User, UserType, VendorProfile
from accounts.notifications import create_notification, notify_matching_partners_for_new_event
from management_portal.host_credits import apply_event_creation_credit
from projects.assignment_workflow import (
    PENDING_ASSIGNMENT_STATUSES,
    change_assignment_status,
    ensure_inquiry_chat_for_confirmed_assignment,
)
from projects.models import EventProject, EventProjectDocument, EventVendor, PartnerReview
from projects.location_coverage import host_location_error
from projects.reviews import ALLOWED_REVIEW_TAGS, is_assignment_ratable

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
    "event_format",
    "event_category",
    "organiser_name",
    "official_email",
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
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    survey_count = serializers.IntegerField(read_only=True)
    document_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = EventProject
        fields = [
            "id",
            "project_name",
            "status",
            "status_display",
            "visibility",
            "event_segment",
            "event_category",
            "event_subcategory",
            "event_country",
            "event_city",
            "event_format",
            "proposed_date",
            "event_end_date",
            "closed_at",
            "completed_at",
            "cancelled_at",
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
            "visibility",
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
            "event_end_date",
            "duration",
            "expected_attendance",
            "event_format",
            "target_audience",
            "closed_at",
            "completed_at",
            "cancelled_at",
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
            "visibility",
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
            "event_end_date",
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

            event_format = str(
                attrs.get("event_format", getattr(self.instance, "event_format", "")) or ""
            ).strip()
            if event_format != "Virtual / Online":
                event_country = str(
                    attrs.get("event_country", getattr(self.instance, "event_country", "")) or ""
                ).strip()
                event_state = str(
                    attrs.get("event_state", getattr(self.instance, "event_state", "")) or ""
                ).strip()
                event_city = str(
                    attrs.get("event_city", getattr(self.instance, "event_city", "")) or ""
                ).strip()
                event_locality = str(
                    attrs.get("event_locality", getattr(self.instance, "event_locality", "")) or ""
                ).strip()
                if event_state or event_locality or event_city:
                    if not event_country:
                        missing["event_country"] = "Event country is required when setting an offline event location."
                    if not event_city:
                        missing["event_city"] = "Event city is required when setting an offline event location."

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
        if project.estimated_budget_range and not project.initial_budget_range:
            project.initial_budget_range = project.estimated_budget_range
        with transaction.atomic():
            if project.status == EventProject.Status.CREATED:
                location_error = host_location_error(project.owner)
                if location_error:
                    raise ValidationError({"detail": location_error})
                apply_event_creation_credit(project.owner, project.pk, confirmed_price)
            project.save(force_insert=True)
            self._save_documents(project, documents)
            if (
                project.status == EventProject.Status.CREATED
                and project.visibility == EventProject.Visibility.PUBLIC
            ):
                notify_matching_partners_for_new_event(project)
        return project

    def update(self, instance: EventProject, validated_data: dict[str, Any]) -> EventProject:
        from projects.budget_checks import record_project_budget_change

        documents = validated_data.pop("supporting_documents", [])
        confirmed_price = validated_data.pop("test_event_price", None)
        with transaction.atomic():
            instance = EventProject.objects.select_for_update().get(pk=instance.pk)
            was_public_created = (
                instance.status == EventProject.Status.CREATED
                and instance.visibility == EventProject.Visibility.PUBLIC
            )
            was_draft = instance.status == EventProject.Status.DRAFT
            old_budget_range = (instance.estimated_budget_range or "").strip()
            if was_draft and validated_data.get("status") == EventProject.Status.CREATED:
                location_error = host_location_error(instance.owner)
                if location_error:
                    raise ValidationError({"detail": location_error})
                apply_event_creation_credit(instance.owner, instance.pk, confirmed_price)
            project = super().update(instance, validated_data)
            new_budget_range = (project.estimated_budget_range or "").strip()
            if was_draft and project.status == EventProject.Status.CREATED:
                if new_budget_range and not (project.initial_budget_range or "").strip():
                    project.initial_budget_range = new_budget_range
                    project.save(update_fields=["initial_budget_range", "updated_at"])
            elif not was_draft and new_budget_range != old_budget_range:
                if record_project_budget_change(
                    project, old_budget_range, new_budget_range, "Updated in Event Details"
                ):
                    project.save(
                        update_fields=[
                            "initial_budget_range",
                            "budget_change_history",
                            "updated_at",
                        ]
                    )
            self._save_documents(project, documents)
            is_public_created = (
                project.status == EventProject.Status.CREATED
                and project.visibility == EventProject.Visibility.PUBLIC
            )
            if not was_public_created and is_public_created:
                notify_matching_partners_for_new_event(project)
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
    vendor_email = serializers.EmailField(source="partner.email", read_only=True, default="")
    partner_type = serializers.CharField(source="partner.user_type", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    can_rate = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()
    inquiry_id = serializers.SerializerMethodField()

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "project_id",
            "partner_id",
            "partner_type",
            "vendor_id",
            "inquiry_id",
            "vendor_name",
            "vendor_category",
            "vendor_city",
            "is_verified_vendor",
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
            "can_rate",
            "review",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_can_rate(self, assignment: EventVendor) -> bool:
        return is_assignment_ratable(assignment)

    def get_review(self, assignment: EventVendor) -> dict[str, Any] | None:
        try:
            review = assignment.review
        except PartnerReview.DoesNotExist:
            return None
        return PartnerReviewSerializer(review).data

    def get_inquiry_id(self, assignment: EventVendor) -> str | None:
        partner_user_id = assignment.partner_id or (assignment.vendor.user_id if assignment.vendor_id else None)
        if not partner_user_id:
            return None
        inquiry_map = self.context.get("project_inquiry_map")
        if inquiry_map is not None:
            return inquiry_map.get(partner_user_id)
        from accounts.models import VendorInquiry

        inq_id = (
            VendorInquiry.objects.filter(
                project_id=assignment.project_id,
                vendor__user_id=partner_user_id,
            )
            .order_by("-updated_at")
            .values_list("id", flat=True)
            .first()
        )
        return str(inq_id) if inq_id else None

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
        if project.status != EventProject.Status.CREATED:
            raise serializers.ValidationError(
                {
                    "project": (
                        f"New vendors cannot be added because this event is "
                        f"{project.get_status_display().lower()}."
                    )
                }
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
        if project.status != EventProject.Status.CREATED:
            raise serializers.ValidationError(
                {
                    "project": (
                        f"New vendors cannot be added because this event is "
                        f"{project.get_status_display().lower()}."
                    )
                }
            )
        if EventVendor.objects.filter(project=project, partner=partner).exists():
            identifier = "vendor_id" if "vendor_id" in self.initial_data else "partner_id"
            raise serializers.ValidationError({identifier: "This partner is already added to this event project."})
        assignment = EventVendor.objects.create(
            project=project,
            partner=partner,
            created_by=self.context["request"].user,
            **validated_data,
        )
        host_name = project.owner.get_full_name().strip() or project.owner.username
        create_notification(
            recipient=partner,
            category=NotificationCategory.PROJECT_REQUEST,
            title=f"New project request: {project.project_name}",
            message=f"{host_name} requested your {assignment.service_type} services for {project.project_name}.",
            link=f"/vendor-projects/{assignment.id}",
            metadata={"project_id": str(project.id), "assignment_id": str(assignment.id)},
            email=True,
        )
        return assignment


class EventVendorUpdateSerializer(EventVendorWorkflowSerializer):
    increase_budget = serializers.BooleanField(required=False, default=False, write_only=True)
    new_budget = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=1,
        write_only=True,
    )
    cancel_agreement = serializers.BooleanField(required=False, default=False, write_only=True)
    cancellation_reason = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=500,
        write_only=True,
    )

    class Meta:
        model = EventVendor
        fields = [
            "service_type", "status", "agreed_budget", "notes", "created_by", "confirmed_by",
            "confirmed_at", "recipient_id", "increase_budget", "new_budget",
            "cancel_agreement", "cancellation_reason",
        ]
        read_only_fields = ["created_by", "confirmed_by", "confirmed_at", "recipient_id"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if self.instance and self.instance.project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError(
                {"project": "Vendor assignments cannot be modified while the event project is in draft state."}
            )
        if self.instance and self.instance.project.status in (
            EventProject.Status.COMPLETED,
            EventProject.Status.CANCELLED,
        ):
            raise serializers.ValidationError(
                {
                    "project": (
                        f"Vendor assignments cannot be modified because this event is "
                        f"{self.instance.project.get_status_display().lower()}."
                    )
                }
            )
        if self.instance and self.instance.status == EventVendor.BookingStatus.COMPLETED:
            raise serializers.ValidationError(
                {"status": "Completed vendor assignments are locked and cannot be modified."}
            )
        if attrs.get("cancel_agreement"):
            reason = (attrs.get("cancellation_reason") or "").strip()
            attrs["cancellation_reason"] = reason
            if not reason:
                raise serializers.ValidationError(
                    {"cancellation_reason": "Please provide a short reason for cancelling this agreement."}
                )
        return attrs

    @transaction.atomic
    def update(self, instance, validated_data):
        from django.utils import timezone
        from accounts.models import QuotationStatus, VendorInquiry, VendorInquiryReply
        from projects.budget_checks import enforce_event_budget_for_amount

        assignment = EventVendor.objects.select_related("project").select_for_update().get(pk=instance.pk)
        if assignment.project.status == EventProject.Status.DRAFT:
            raise serializers.ValidationError({"project": "Vendor assignments cannot be modified while the event project is in draft state."})
        if assignment.project.status in (
            EventProject.Status.COMPLETED,
            EventProject.Status.CANCELLED,
        ):
            raise serializers.ValidationError(
                {
                    "project": (
                        f"Vendor assignments cannot be modified because this event is "
                        f"{assignment.project.get_status_display().lower()}."
                    )
                }
            )
        if assignment.status == EventVendor.BookingStatus.COMPLETED:
            raise serializers.ValidationError(
                {"status": "Completed vendor assignments are locked and cannot be modified."}
            )

        increase_budget = validated_data.pop("increase_budget", False)
        new_budget = validated_data.pop("new_budget", None)
        cancel_agreement = validated_data.pop("cancel_agreement", False)
        cancellation_reason = (validated_data.pop("cancellation_reason", "") or "").strip()

        if cancel_agreement:
            if assignment.project.status in (EventProject.Status.COMPLETED, EventProject.Status.CANCELLED):
                raise serializers.ValidationError(
                    {"detail": "This event is closed. Accepted agreements can no longer be cancelled."}
                )
            if assignment.status != EventVendor.BookingStatus.CONFIRMED:
                raise serializers.ValidationError(
                    {"detail": "Only an active confirmed assignment can have its agreement cancelled."}
                )
            if assignment.agreed_budget is None or assignment.agreed_budget <= 0:
                raise serializers.ValidationError(
                    {"detail": "There is no active agreed budget to cancel on this vendor."}
                )

            now = timezone.now()
            cancelled_amount = assignment.agreed_budget
            assignment.agreed_budget = None
            assignment.save(update_fields=["agreed_budget", "updated_at"])

            actor = self.context["request"].user
            actor_name = actor.get_full_name().strip() or actor.username
            inquiry = (
                VendorInquiry.objects.select_for_update()
                .filter(project_id=assignment.project_id, vendor__user_id=assignment.partner_id)
                .order_by("-updated_at")
                .first()
            )
            if inquiry is not None:
                VendorInquiryReply.objects.filter(
                    inquiry=inquiry,
                    quotation_status=QuotationStatus.ACCEPTED,
                ).update(
                    quotation_status=QuotationStatus.CANCELLED,
                    quotation_responded_at=now,
                )
                VendorInquiryReply.objects.create(
                    inquiry=inquiry,
                    sender=actor,
                    sender_name=actor_name[:150],
                    is_vendor_reply=False,
                    body=f"Agreement cancelled (₹{cancelled_amount:,.0f}): {cancellation_reason}",
                )
                inquiry.unread_for_vendor = True
                inquiry.unread_for_sender = False
                inquiry.sender_last_read_at = now
                inquiry.save(
                    update_fields=[
                        "unread_for_vendor",
                        "unread_for_sender",
                        "sender_last_read_at",
                        "updated_at",
                    ]
                )
                notify_inquiry_changed(inquiry)

            create_notification(
                recipient_id=assignment.partner_id,
                category=NotificationCategory.QUOTATION,
                title=f"Agreed quotation (₹{cancelled_amount:,.0f}) cancelled",
                message="Open the agreement to view the details.",
                link=f"/inquiries?inquiry={inquiry.id}" if inquiry else f"/vendor-projects/{assignment.id}",
                metadata={"project_id": str(assignment.project_id), "assignment_id": str(assignment.id)},
                email=True,
            )
            return assignment

        was_confirmed = assignment.status == EventVendor.BookingStatus.CONFIRMED
        previous_status = assignment.status
        previous_budget = assignment.agreed_budget
        incoming_status = validated_data.get("status")
        incoming_budget = validated_data.get("agreed_budget")

        if (
            "agreed_budget" in validated_data
            and incoming_budget is not None
            and incoming_budget > 0
            and incoming_status != EventVendor.BookingStatus.DECLINED
        ):
            mode = (
                "accept"
                if (not was_confirmed and incoming_status == EventVendor.BookingStatus.CONFIRMED)
                else "save"
            )
            updated_event_budget = enforce_event_budget_for_amount(
                project_id=assignment.project_id,
                quotation_amount=incoming_budget,
                actor_user=self.context["request"].user,
                is_vendor=False,
                increase_budget=increase_budget,
                new_budget=new_budget,
                mode=mode,
                exclude_partner_id=assignment.partner_id,
                exclude_assignment_id=assignment.id,
            )
            if updated_event_budget is not None:
                assignment.project.refresh_from_db(fields=["estimated_budget_range", "updated_at"])

        if "status" in validated_data:
            change_assignment_status(assignment, validated_data.pop("status"), self.context["request"].user)
        updated = super().update(assignment, validated_data)
        chat = None
        if not was_confirmed and updated.status == EventVendor.BookingStatus.CONFIRMED:
            chat = ensure_inquiry_chat_for_confirmed_assignment(updated, self.context["request"].user)

        proj_name = updated.project.project_name
        if updated.status != previous_status:
            if updated.status == EventVendor.BookingStatus.CONFIRMED:
                create_notification(
                    recipient_id=updated.partner_id,
                    category=NotificationCategory.PROJECT_REQUEST,
                    title=f"Your enquiry for {proj_name} was accepted!",
                    message=f"The event host confirmed your {updated.service_type} assignment. Chat is now open.",
                    link=f"/inquiries?inquiry={chat.id}" if chat else f"/vendor-projects/{updated.id}",
                    metadata={"project_id": str(updated.project_id), "assignment_id": str(updated.id)},
                )
            elif updated.status == EventVendor.BookingStatus.DECLINED:
                create_notification(
                    recipient_id=updated.partner_id,
                    category=NotificationCategory.PROJECT_REQUEST,
                    title=f"Your enquiry for {proj_name} was declined",
                    message=f"The event host declined your {updated.service_type} enquiry for {proj_name}.",
                    link=f"/vendor-projects/{updated.id}",
                    metadata={"project_id": str(updated.project_id), "assignment_id": str(updated.id)},
                )
            elif updated.status == EventVendor.BookingStatus.COMPLETED:
                create_notification(
                    recipient_id=updated.partner_id,
                    category=NotificationCategory.PROJECT_REQUEST,
                    title=f"Project completed: {proj_name}",
                    message=f"The event host marked your {updated.service_type} assignment as completed.",
                    link=f"/vendor-projects/{updated.id}",
                    metadata={"project_id": str(updated.project_id), "assignment_id": str(updated.id)},
                )
        elif updated.agreed_budget != previous_budget and updated.agreed_budget is not None:
            create_notification(
                recipient_id=updated.partner_id,
                category=NotificationCategory.QUOTATION,
                title=f"Agreed budget updated: {proj_name}",
                message=f"The host updated your agreed budget to ₹{updated.agreed_budget:,.0f}.",
                link=f"/vendor-projects/{updated.id}",
                metadata={"project_id": str(updated.project_id), "assignment_id": str(updated.id)},
            )
        return updated


class EventVendorBudgetSummarySerializer(serializers.Serializer):
    total_allocated_budget = serializers.DecimalField(max_digits=14, decimal_places=2)
    total_vendors_count = serializers.IntegerField()
    confirmed_vendors_count = serializers.IntegerField()
    estimated_budget_range = serializers.CharField()
    by_service_type = serializers.DictField()


class VendorAssignmentSerializer(EventVendorWorkflowSerializer):
    """Serializer for a vendor viewing the event projects they are assigned to."""
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    project_status = serializers.CharField(source="project.status", read_only=True)
    project_status_display = serializers.CharField(source="project.get_status_display", read_only=True)
    event_city = serializers.CharField(source="project.event_city", read_only=True)
    event_country = serializers.CharField(source="project.event_country", read_only=True)
    proposed_date = serializers.DateField(source="project.proposed_date", read_only=True)
    event_end_date = serializers.DateField(source="project.event_end_date", read_only=True)
    event_format = serializers.CharField(source="project.event_format", read_only=True)
    organiser_name = serializers.CharField(source="project.organiser_name", read_only=True)
    official_email = serializers.EmailField(source="project.official_email", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = EventVendor
        fields = [
            "id",
            "project_id",
            "project_name",
            "project_status",
            "project_status_display",
            "event_city",
            "event_country",
            "proposed_date",
            "event_end_date",
            "event_format",
            "organiser_name",
            "official_email",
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
            data["official_email"] = ""
        return data


class VendorProjectDetailSerializer(EventVendorWorkflowSerializer):
    """Non-confidential project brief for an assigned vendor."""
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    project_status = serializers.CharField(source="project.status", read_only=True)
    project_status_display = serializers.CharField(source="project.get_status_display", read_only=True)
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
    event_end_date = serializers.DateField(source="project.event_end_date", read_only=True)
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
            "project_status",
            "project_status_display",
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
            "event_end_date",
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


class EventMarketplaceSerializer(serializers.ModelSerializer):
    already_assigned = serializers.SerializerMethodField()
    existing_assignment_id = serializers.UUIDField(read_only=True, allow_null=True)
    existing_assignment_status = serializers.CharField(read_only=True, allow_null=True)

    class Meta:
        model = EventProject
        fields = (
            "id",
            "project_name",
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
        return attrs


class EventMarketplaceQuotaSerializer(serializers.Serializer):
    has_active_plan = serializers.BooleanField()
    monthly_limit = serializers.IntegerField(allow_null=True)
    used = serializers.IntegerField()
    remaining = serializers.IntegerField(allow_null=True)
    period_start = serializers.DateTimeField()
    period_end = serializers.DateTimeField()


class EventMarketplaceAssignmentSerializer(EventVendorWorkflowSerializer):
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


class PartnerReviewSerializer(serializers.ModelSerializer):
    reviewer_name = serializers.SerializerMethodField()
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    event_category = serializers.CharField(source="project.event_category", read_only=True)
    service_type = serializers.CharField(source="assignment.service_type", read_only=True)
    partner_name = serializers.CharField(source="vendor_profile.business_name", read_only=True)
    partner_type = serializers.CharField(source="partner.user_type", read_only=True)
    can_edit = serializers.BooleanField(read_only=True)
    editable_until = serializers.DateTimeField(read_only=True)

    class Meta:
        model = PartnerReview
        fields = [
            "id",
            "assignment_id",
            "project_id",
            "project_name",
            "event_category",
            "service_type",
            "vendor_profile_id",
            "partner_id",
            "partner_name",
            "partner_type",
            "reviewer_name",
            "rating",
            "tags",
            "comment",
            "can_edit",
            "editable_until",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_reviewer_name(self, obj: PartnerReview) -> str:
        full_name = obj.reviewer.get_full_name().strip()
        if full_name:
            return full_name
        return obj.reviewer.username


def _validate_review_tags(value: Any) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise serializers.ValidationError("Tags must be a list of strings.")
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in value:
        if not isinstance(raw, str):
            raise serializers.ValidationError("Each tag must be a string.")
        tag = raw.strip()
        if not tag:
            continue
        if tag not in ALLOWED_REVIEW_TAGS:
            raise serializers.ValidationError(f"Unsupported feedback tag: {tag}")
        if tag not in seen:
            seen.add(tag)
            cleaned.append(tag)
    if len(cleaned) > 6:
        raise serializers.ValidationError("Select at most 6 feedback tags.")
    return cleaned


class PartnerReviewItemInputSerializer(serializers.Serializer):
    assignment_id = serializers.UUIDField(required=True)
    rating = serializers.IntegerField(min_value=1, max_value=5, required=True)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=60),
        required=False,
        default=list,
    )
    comment = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=500,
    )

    def validate_tags(self, value: list[str]) -> list[str]:
        return _validate_review_tags(value)

    def validate_comment(self, value: str) -> str:
        return (value or "").strip()


class PartnerReviewUpdateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5, required=True)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=60),
        required=False,
        default=list,
    )
    comment = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=500,
    )

    def validate_tags(self, value: list[str]) -> list[str]:
        return _validate_review_tags(value)

    def validate_comment(self, value: str) -> str:
        return (value or "").strip()
