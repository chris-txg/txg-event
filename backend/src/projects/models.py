import os
import uuid
from datetime import timedelta
from typing import Any
from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


def project_document_upload_path(instance: Any, filename: str) -> str:
    """Stores supporting project documents under a project-scoped UUID path."""
    ext = os.path.splitext(filename)[1].lower()
    return f"projects/{instance.project_id}/documents/{uuid.uuid4().hex}{ext}"


class EventProject(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        CREATED = "created", "Open"
        CLOSED = "closed", "Enquiries Closed"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class Visibility(models.TextChoices):
        PUBLIC = "public", "Public"
        PRIVATE = "private", "Private"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="event_projects",
        db_index=True,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.CREATED,
        db_index=True,
    )
    visibility = models.CharField(
        max_length=20,
        choices=Visibility.choices,
        default=Visibility.PUBLIC,
        db_index=True,
    )

    # A. Basic project information
    project_name = models.CharField(max_length=255, db_index=True)
    event_segment = models.CharField(max_length=120, blank=True, default="")
    event_category = models.CharField(max_length=120, blank=True, default="")
    event_subcategory = models.CharField(max_length=120, blank=True, default="")
    project_description = models.TextField(blank=True, default="")
    event_objective = models.TextField(blank=True, default="")
    organiser_name = models.CharField(max_length=150, blank=True, default="")
    designation = models.CharField(max_length=150, blank=True, default="")
    official_email = models.EmailField(blank=True, default="")
    contact_number = models.CharField(max_length=30, blank=True, default="")

    # B. Event location & Organiser location
    event_country = models.CharField(max_length=100, blank=True, default="")
    event_state = models.CharField(max_length=100, blank=True, default="")
    event_city = models.CharField(max_length=100, blank=True, default="", db_index=True)
    event_locality = models.CharField(max_length=150, blank=True, default="")
    organiser_country = models.CharField(max_length=100, blank=True, default="")
    organiser_region = models.CharField(max_length=100, blank=True, default="")

    # C. Proposed event details
    proposed_date = models.DateField(null=True, blank=True)
    event_end_date = models.DateField(null=True, blank=True)
    duration = models.CharField(max_length=100, blank=True, default="")
    expected_attendance = models.CharField(max_length=100, blank=True, default="")
    event_format = models.CharField(max_length=100, blank=True, default="")
    target_audience = models.TextField(blank=True, default="")

    closed_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    # D. Budget and services
    estimated_budget_range = models.CharField(max_length=120, blank=True, default="")
    initial_budget_range = models.CharField(max_length=120, blank=True, default="")
    budget_change_history = models.JSONField(default=list, blank=True)
    currency = models.CharField(max_length=20, blank=True, default="")
    required_services = models.JSONField(default=list, blank=True)

    # E. Research requirements
    research_objective = models.TextField(blank=True, default="")
    research_start_date = models.DateField(null=True, blank=True)
    research_end_date = models.DateField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Event Project"
        verbose_name_plural = "Event Projects"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["owner", "status", "-created_at"]),
            models.Index(fields=["status", "visibility", "event_city"]),
            models.Index(fields=["status", "visibility", "proposed_date"]),
            GinIndex(fields=["required_services"]),
        ]

    def __str__(self) -> str:
        return f"{self.project_name} ({self.get_status_display()})"

    def clean(self) -> None:
        if (
            self.proposed_date
            and self.event_end_date
            and self.proposed_date > self.event_end_date
        ):
            raise ValidationError(
                {"event_end_date": "Event end date cannot be earlier than the start date."}
            )
        if (
            self.research_start_date
            and self.research_end_date
            and self.research_start_date > self.research_end_date
        ):
            raise ValidationError(
                {"research_end_date": "Research end date cannot be earlier than research start date."}
            )


class EventProjectDocument(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(
        EventProject,
        on_delete=models.CASCADE,
        related_name="documents",
        db_index=True,
    )
    file = models.FileField(upload_to=project_document_upload_path, max_length=255)
    original_filename = models.CharField(max_length=255)
    file_size = models.PositiveBigIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "Event Project Document"
        verbose_name_plural = "Event Project Documents"
        ordering = ["-uploaded_at"]

    def __str__(self) -> str:
        return f"{self.original_filename} ({self.project_id})"


class EventVendor(models.Model):
    class BookingStatus(models.TextChoices):
        SHORTLISTED = "SHORTLISTED", "Shortlisted"
        INQUIRY_SENT = "INQUIRY_SENT", "Inquiry Sent"
        QUOTED = "QUOTED", "Quoted"
        CONFIRMED = "CONFIRMED", "Confirmed / Hired"
        DECLINED = "DECLINED", "Declined"
        COMPLETED = "COMPLETED", "Completed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(
        EventProject,
        on_delete=models.CASCADE,
        related_name="event_vendors",
        db_index=True,
    )
    vendor = models.ForeignKey(
        "accounts.VendorProfile",
        on_delete=models.CASCADE,
        related_name="event_assignments",
        db_index=True,
        null=True,
        blank=True,
    )
    partner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="event_partner_assignments",
        blank=True,
        null=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="created_event_assignments", editable=False,
    )
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="confirmed_event_assignments", editable=False,
    )
    confirmed_at = models.DateTimeField(null=True, blank=True, editable=False)
    service_type = models.CharField(
        max_length=120,
        db_index=True,
        help_text="Service label recorded for this assignment.",
    )
    status = models.CharField(
        max_length=25,
        choices=BookingStatus.choices,
        default=BookingStatus.SHORTLISTED,
        db_index=True,
    )
    agreed_budget = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Agreed budget or quote for this vendor in INR",
    )
    proposed_quote = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    marketplace_message = models.TextField(blank=True, default="")
    marketplace_submitted_at = models.DateTimeField(null=True, blank=True, editable=False)
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Event Vendor"
        verbose_name_plural = "Event Vendors"
        ordering = ["-created_at"]
        unique_together = ("project", "vendor")
        constraints = [
            models.UniqueConstraint(fields=["project", "partner"], name="unique_event_partner_assignment"),
        ]
        indexes = [
            models.Index(fields=["project", "service_type"]),
            models.Index(fields=["project", "status"]),
            models.Index(fields=["vendor", "status"]),
        ]

    @property
    def partner_profile(self):
        if self.vendor_id:
            return self.vendor
        return getattr(self.partner, "vendor_profile", None)

    @property
    def can_access_organiser_details(self):
        return self.marketplace_submitted_at is None or self.status in (self.BookingStatus.CONFIRMED, self.BookingStatus.COMPLETED)

    @property
    def recipient_id(self):
        if self.marketplace_submitted_at is not None or self.created_by_id == self.partner_id:
            return self.project.owner_id
        return self.partner_id

    def clean(self):
        super().clean()
        if self.vendor_id and self.partner_id and self.vendor.user_id != self.partner_id:
            raise ValidationError({"partner": "The vendor must belong to the selected partner."})
        if not self.vendor_id and not self.partner_id:
            raise ValidationError({"partner": "Select a partner or vendor."})

    def save(self, *args, **kwargs):
        # Preserve existing host workflows that create assignments by vendor profile.
        if self.vendor_id:
            if self.partner_id and self.vendor.user_id != self.partner_id:
                raise ValidationError({"partner": "The vendor must belong to the selected partner."})
            self.partner_id = self.vendor.user_id
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        profile = self.partner_profile
        name = profile.business_name if profile else self.partner.username
        return f"{self.project.project_name} - {name} ({self.service_type}: {self.status})"


class PartnerReview(models.Model):
    """
    Verified post-event rating submitted by an event host for a confirmed or
    completed Vendor / Event Manager assignment. Editable for 24 hours.
    """
    EDIT_WINDOW_HOURS = 24

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    assignment = models.OneToOneField(
        EventVendor,
        on_delete=models.CASCADE,
        related_name="review",
        db_index=True,
    )
    project = models.ForeignKey(
        EventProject,
        on_delete=models.CASCADE,
        related_name="partner_reviews",
        db_index=True,
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="given_partner_reviews",
        db_index=True,
    )
    partner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="received_partner_reviews",
        db_index=True,
    )
    vendor_profile = models.ForeignKey(
        "accounts.VendorProfile",
        on_delete=models.CASCADE,
        related_name="reviews",
        db_index=True,
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
        db_index=True,
    )
    tags = models.JSONField(default=list, blank=True)
    comment = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Partner Review"
        verbose_name_plural = "Partner Reviews"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["vendor_profile", "-created_at"]),
            models.Index(fields=["partner", "-created_at"]),
            models.Index(fields=["reviewer", "-created_at"]),
        ]

    @property
    def editable_until(self):
        return self.created_at + timedelta(hours=self.EDIT_WINDOW_HOURS)

    @property
    def can_edit(self) -> bool:
        return timezone.now() <= self.editable_until

    def __str__(self) -> str:
        return f"{self.rating}★ for {self.vendor_profile.business_name} on {self.project.project_name}"




