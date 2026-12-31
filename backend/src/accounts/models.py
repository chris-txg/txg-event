import os
import uuid
from typing import Any
from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone

from accounts.validators import validate_gst_number, validate_pan_number, validate_partner_description
from core.model_identifiers import PortalIdentifiedModel


def avatar_upload_path(instance: Any, filename: str) -> str:
    """Generates unique temporary path for newly uploaded avatars before WebP conversion."""
    ext = os.path.splitext(filename)[1].lower()
    return f"avatars/temp/{uuid.uuid4().hex}{ext}"


class UserType(models.TextChoices):
    VENDOR = 'VENDOR', 'Service Provider'
    CUSTOMER = 'CUSTOMER', 'Event Host'
    EVENT_MANAGER = 'EVENT_MANAGER', 'Event Manager'
    PARTICIPANT = 'PARTICIPANT', 'Participant'
    ADMIN = 'ADMIN', 'Admin'
    ADMIN_STAFF = 'ADMIN_STAFF', 'Admin Staff'


class CustomerType(models.TextChoices):
    B2C = 'B2C', 'Business to Consumer (Individual)'
    B2B = 'B2B', 'Business to Business (Corporate)'


class RoleChoices(models.TextChoices):
    ADMIN = 'ADMIN', 'Admin'
    COOPERATE = 'COOPERATE', 'Cooperate'
    ORGANIZER = 'ORGANIZER', 'Organizer'
    STAFF = 'STAFF', 'Staff'
    ATTENDEE = 'ATTENDEE', 'Attendee'


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.PositiveIntegerField(null=True, blank=True, unique=True)
    email = models.EmailField(unique=True, db_index=True)
    # Frontend signup types:
    # Event Host uses CUSTOMER. The stored value is used by existing workflows.
    # Event Manager uses EVENT_MANAGER.
    # Service Provider uses VENDOR.
    user_type = models.CharField(
        max_length=20,
        choices=UserType.choices,
        default=UserType.CUSTOMER,
        db_index=True,
    )
    role = models.CharField(
        max_length=20,
        choices=RoleChoices.choices,
        default=RoleChoices.ATTENDEE,
        db_index=True,
    )
    phone_number = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        db_index=True,
    )
    avatar = models.ImageField(
        upload_to=avatar_upload_path,
        max_length=255,
        null=True,
        blank=True,
        help_text="User profile picture (stored temporarily on upload, converted to WebP via Celery)",
    )
    is_verified = models.BooleanField(default=False, db_index=True)
    activate_on_email_verification = models.BooleanField(default=False)
    notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'User'
        verbose_name_plural = 'Users'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['email', 'is_active']),
            models.Index(fields=['user_type', 'is_active']),
            models.Index(fields=['role', 'is_active']),
            models.Index(fields=['username', 'is_active']),
        ]

    def __str__(self) -> str:
        return f"{self.username} ({self.email}) - {self.user_type}"

    @property
    def is_portal_staff(self) -> bool:
        return not self.is_superuser and self.user_type in (UserType.ADMIN, UserType.ADMIN_STAFF)


class CustomerProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='customer_profile',
    )
    # Historical classification accepted by older clients. Host signup uses one account type.
    customer_type = models.CharField(
        max_length=10,
        choices=CustomerType.choices,
        default=CustomerType.B2C,
        db_index=True,
    )

    # B2B Corporate Details
    company_name = models.CharField(max_length=255, blank=True, null=True)
    gst_number = models.CharField(
        max_length=15,
        blank=True,
        null=True,
        db_index=True,
        validators=[validate_gst_number],
        help_text="15-character GSTIN for B2B Customers",
    )
    pan_number = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        validators=[validate_pan_number],
    )
    industry_type = models.CharField(max_length=100, blank=True, null=True)
    designation = models.CharField(max_length=100, blank=True, null=True)

    # Billing & Location Details
    billing_address = models.TextField(blank=True, null=True)
    city = models.CharField(max_length=100, blank=True, null=True, db_index=True)
    state = models.CharField(max_length=100, blank=True, null=True)
    postal_code = models.CharField(max_length=20, blank=True, null=True)
    country = models.CharField(max_length=100, default='India')

    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Customer Profile'
        verbose_name_plural = 'Customer Profiles'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['customer_type', 'gst_number']),
            models.Index(fields=['city', 'customer_type']),
        ]

    def __str__(self) -> str:
        name = self.company_name or self.user.username
        return f"{name} ({self.customer_type})"


class VendorProfile(PortalIdentifiedModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='vendor_profile',
    )
    business_name = models.CharField(max_length=255, db_index=True)
    # Retained for databases that already store partner type on vendor profiles.
    partner_type = models.CharField(max_length=20, default='SERVICE_PROVIDER', db_index=True)
    # Historical category code retained for existing records. Account categories are the source of truth.
    business_category = models.CharField(max_length=30, default='OTHER', db_index=True)
    description = models.TextField(
        blank=True, null=True, verbose_name="Brief description",
        validators=[validate_partner_description],
        help_text="Numbers and phone numbers are not allowed.",
    )
    gst_number = models.CharField(
        max_length=15,
        blank=True,
        null=True,
        db_index=True,
        validators=[validate_gst_number],
        help_text="15-character GSTIN",
    )
    pan_number = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        validators=[validate_pan_number],
    )
    website = models.URLField(blank=True, null=True)

    # Business Location & Coverage
    business_address = models.TextField(blank=True, null=True)
    city = models.CharField(max_length=100, db_index=True)
    state = models.CharField(max_length=100, blank=True, null=True)
    postal_code = models.CharField(max_length=20, blank=True, null=True)
    country = models.CharField(max_length=100, default='India')

    # Operational & Verification
    is_verified_vendor = models.BooleanField(default=False, db_index=True)
    years_in_business = models.PositiveIntegerField(default=0)
    service_radius_km = models.PositiveIntegerField(default=50, help_text="Operating radius in kilometers")

    # Cached Verified Rating Aggregates (updated atomically when PartnerReview changes)
    average_rating = models.DecimalField(
        max_digits=3,
        decimal_places=2,
        null=True,
        blank=True,
        db_index=True,
    )
    rating_count = models.PositiveIntegerField(default=0, db_index=True)

    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Partner Profile'
        verbose_name_plural = 'Partner Profiles'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['business_category', 'city']),
            models.Index(fields=['is_verified_vendor', 'business_category']),
        ]

    def __str__(self) -> str:
        return self.business_name

    def service_categories(self):
        audience = "for_event_managers" if self.user.user_type == UserType.EVENT_MANAGER else "for_service_providers"
        return [category for category in self.user.partner_categories.all()
                if category.is_active and getattr(category, audience)]

    def service_category_names(self):
        return ", ".join(category.name for category in self.service_categories())

    def primary_service_category(self):
        return next(iter(self.service_categories()), None)

    def service_category_code(self):
        category = self.primary_service_category()
        return (category.legacy_vendor_code or category.name) if category else ""


class AuditAction(models.TextChoices):
    LOGIN_SUCCESS = 'LOGIN_SUCCESS', 'Login Success'
    LOGIN_FAILED = 'LOGIN_FAILED', 'Login Failed'
    LOGOUT = 'LOGOUT', 'Logout'
    REGISTER = 'REGISTER', 'Register'
    EMAIL_VERIFICATION_SENT = 'EMAIL_VERIFICATION_SENT', 'Email Verification Sent'
    EMAIL_VERIFIED = 'EMAIL_VERIFIED', 'Email Verified'
    PASSWORD_CHANGE = 'PASSWORD_CHANGE', 'Password Change'
    PASSWORD_RESET_REQUEST = 'PASSWORD_RESET_REQUEST', 'Password Reset Request'
    PASSWORD_RESET_CONFIRM = 'PASSWORD_RESET_CONFIRM', 'Password Reset Confirm'
    PROFILE_UPDATE = 'PROFILE_UPDATE', 'Profile Update'
    TOKEN_REFRESH = 'TOKEN_REFRESH', 'Token Refresh'
    PARTNER_CHECKOUT_DISCARDED = 'PARTNER_CHECKOUT_DISCARDED', 'Partner checkout discarded'
    PARTNER_CHECKOUT_REFUND = 'PARTNER_CHECKOUT_REFUND', 'Partner checkout refund requested'
    MARKETPLACE_SUBMISSION = 'MARKETPLACE_SUBMISSION', 'Marketplace enquiry submitted'


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs',
        db_index=True,
    )
    action = models.CharField(
        max_length=50,
        choices=AuditAction.choices,
        db_index=True,
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=512, blank=True, default='')
    correlation_id = models.CharField(max_length=64, blank=True, default='', db_index=True)
    details = models.JSONField(default=dict, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = 'Audit Log'
        verbose_name_plural = 'Audit Logs'
        ordering = ['-timestamp']
        indexes = [
            models.Index(fields=['action', 'timestamp']),
            models.Index(fields=['actor', 'timestamp']),
        ]

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise PermissionError("Audit log records are immutable and cannot be updated.")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionError("Audit log records are immutable and cannot be deleted.")

    def __str__(self) -> str:
        actor_name = self.actor.username if self.actor else "Anonymous"
        return f"[{self.timestamp}] {actor_name} - {self.action}"


class InquiryStatus(models.TextChoices):
    NEW = "NEW", "New"
    VIEWED = "VIEWED", "Viewed"
    RESPONDED = "RESPONDED", "Responded"
    DECLINED = "DECLINED", "Declined"
    CLOSED = "CLOSED", "Closed"


class VendorInquiry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    vendor = models.ForeignKey(
        VendorProfile,
        on_delete=models.CASCADE,
        related_name="inquiries",
        db_index=True,
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_vendor_inquiries",
        db_index=True,
    )
    project = models.ForeignKey(
        "projects.EventProject",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="vendor_inquiries",
        db_index=True,
    )
    sender_name = models.CharField(max_length=150)
    sender_email = models.EmailField()
    sender_phone = models.CharField(max_length=30)
    event_date = models.DateField(null=True, blank=True)
    estimated_guests = models.PositiveIntegerField(null=True, blank=True)
    estimated_budget = models.CharField(max_length=100, blank=True, default="")
    message = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=InquiryStatus.choices,
        default=InquiryStatus.NEW,
        db_index=True,
    )
    vendor_notes = models.TextField(blank=True, default="")
    unread_for_vendor = models.BooleanField(default=True, db_index=True)
    unread_for_sender = models.BooleanField(default=False, db_index=True)
    vendor_last_read_at = models.DateTimeField(null=True, blank=True)
    sender_last_read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Vendor Inquiry"
        verbose_name_plural = "Vendor Inquiries"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["vendor", "status", "-created_at"]),
            models.Index(fields=["sender", "-created_at"]),
            models.Index(fields=["project", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"Inquiry from {self.sender_name} to {self.vendor.business_name} ({self.status})"

    @property
    def sender_account_id(self):
        if self.sender_id:
            return self.sender_id
        # Older inquiries were recorded before a sender account was required.
        try:
            return User.objects.values_list("pk", flat=True).get(email__iexact=self.sender_email)
        except (User.DoesNotExist, User.MultipleObjectsReturned):
            return None


class QuotationStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    ACCEPTED = "ACCEPTED", "Accepted"
    DECLINED = "DECLINED", "Declined"
    CANCELLED = "CANCELLED", "Cancelled"
    SUPERSEDED = "SUPERSEDED", "Superseded"


class VendorInquiryReply(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    inquiry = models.ForeignKey(
        VendorInquiry,
        on_delete=models.CASCADE,
        related_name="replies",
        db_index=True,
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="vendor_inquiry_replies",
    )
    sender_name = models.CharField(max_length=150)
    is_vendor_reply = models.BooleanField(default=False)
    body = models.TextField()
    quotation_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    quotation_details = models.JSONField(
        null=True,
        blank=True,
        default=None,
    )
    quotation_status = models.CharField(
        max_length=20,
        choices=QuotationStatus.choices,
        blank=True,
        default="",
        db_index=True,
    )
    quotation_responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "Vendor Inquiry Reply"
        verbose_name_plural = "Vendor Inquiry Replies"
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"Reply by {self.sender_name} on {self.inquiry_id}"


class NotificationCategory(models.TextChoices):
    PROJECT_REQUEST = "PROJECT_REQUEST", "Project Request"
    MARKETPLACE = "MARKETPLACE", "Event Marketplace"
    CHAT = "CHAT", "Chat & Messages"
    QUOTATION = "QUOTATION", "Quotation"
    SURVEY = "SURVEY", "Survey & AI Insights"
    BILLING = "BILLING", "Billing & Plans"
    ACCOUNT = "ACCOUNT", "Account & Security"


class Notification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
        db_index=True,
    )
    category = models.CharField(
        max_length=32,
        choices=NotificationCategory.choices,
        default=NotificationCategory.ACCOUNT,
        db_index=True,
    )
    title = models.CharField(max_length=180)
    message = models.TextField(blank=True, default="")
    link = models.CharField(max_length=500, blank=True, default="")
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    email_next_attempt_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        verbose_name = "Notification"
        verbose_name_plural = "Notifications"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["recipient", "is_read", "-created_at"]),
            models.Index(fields=["recipient", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"[{self.category}] {self.title} -> {self.recipient_id}"

