import os
from decimal import Decimal
from typing import Any, Optional
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import (
    AuditLog,
    CustomerProfile,
    InquiryStatus,
    Notification,
    NotificationCategory,
    RoleChoices,
    UserType,
    VendorInquiry,
    VendorInquiryReply,
    VendorProfile,
)
from accounts.notifications import INQUIRY_NOTIFICATION_MESSAGE
from accounts.partner_categories import resolve_partner_categories
from accounts.services import AuthService
from accounts.validators import validate_gst_number, validate_pan_number
from core.utils.images import validate_image_file
from management_portal.api.identifiers import PortalIDField

User = get_user_model()


def _validate_unique_email(value: str) -> str:
    cleaned = value.lower().strip()
    if User.objects.filter(email__iexact=cleaned).exists():
        raise serializers.ValidationError("An account with this email address already exists.")
    return cleaned


def _validate_alpha_name(value: str, label: str, *, required: bool = False) -> str:
    cleaned = (value or "").strip()
    if required and not cleaned:
        raise serializers.ValidationError(f"{label} is required.")
    if cleaned and not cleaned.isalpha():
        raise serializers.ValidationError(f"{label} must contain only alphabets.")
    return cleaned


def _validate_vendor_requirements(vendor_data: Optional[dict[str, Any]]) -> None:
    if not vendor_data:
        raise serializers.ValidationError(
            {"vendor_profile": "Vendor profile details (business_name, city, category) are required for vendors."}
        )
    if not vendor_data.get("business_name"):
        raise serializers.ValidationError(
            {"vendor_profile": {"business_name": "Business name is required for vendors."}}
        )


class CustomerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerProfile
        fields = [
            "id",
            "customer_type",
            "company_name",
            "gst_number",
            "pan_number",
            "industry_type",
            "designation",
            "billing_address",
            "city",
            "state",
            "postal_code",
            "country",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "customer_type", "created_at", "updated_at"]

    def validate_gst_number(self, value: Optional[str]) -> Optional[str]:
        if value:
            return validate_gst_number(value)
        return value

    def validate_pan_number(self, value: Optional[str]) -> Optional[str]:
        if value:
            return validate_pan_number(value)
        return value


class PartnerCategoryLabelSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    name = serializers.CharField(read_only=True)


class VendorProfileSerializer(serializers.ModelSerializer):
    categories = PartnerCategoryLabelSerializer(source="service_categories", many=True, read_only=True)
    category_ids = serializers.ListField(child=PortalIDField(), allow_empty=False, required=False, write_only=True)
    business_category = serializers.CharField(max_length=120, required=False, allow_blank=True)

    class Meta:
        model = VendorProfile
        fields = [
            "id",
            "business_name",
            "business_category",
            "categories",
            "category_ids",
            "description",
            "gst_number",
            "pan_number",
            "website",
            "business_address",
            "city",
            "state",
            "postal_code",
            "country",
            "is_verified_vendor",
            "years_in_business",
            "service_radius_km",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "is_verified_vendor", "created_at", "updated_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["business_category"] = instance.service_category_code()
        return data

    @transaction.atomic
    def update(self, instance, validated_data):
        ids = validated_data.pop("category_ids", None)
        legacy_code = validated_data.pop("business_category", None)
        categories = resolve_partner_categories(instance.user.user_type, ids, legacy_code) if ids is not None or legacy_code else None
        profile = super().update(instance, validated_data)
        if categories is not None:
            profile.user.partner_categories.set(categories)
        return profile

    def validate_gst_number(self, value: Optional[str]) -> Optional[str]:
        if value:
            return validate_gst_number(value)
        return value

    def validate_pan_number(self, value: Optional[str]) -> Optional[str]:
        if value:
            return validate_pan_number(value)
        return value


class UserSummarySerializer(serializers.ModelSerializer):
    """Lean serializer for authentication responses."""

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "user_type",
            "role",
            "avatar",
            "is_verified",
            "is_superuser",
            "is_staff",
        ]
        read_only_fields = fields


class UserProfileSerializer(serializers.ModelSerializer):
    """Detailed serializer for current user profile view and updates."""
    customer_profile = CustomerProfileSerializer(read_only=True)
    vendor_profile = VendorProfileSerializer(read_only=True)
    event_manager_profile = serializers.SerializerMethodField()
    avatar = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "user_type",
            "role",
            "avatar",
            "phone_number",
            "is_verified",
            "notes",
            "is_superuser",
            "is_staff",
            "customer_profile",
            "vendor_profile",
            "event_manager_profile",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "username", "email", "user_type", "role", "is_verified", "is_superuser", "is_staff", "created_at", "updated_at"]

    def get_event_manager_profile(self, user):
        if user.user_type == UserType.EVENT_MANAGER and hasattr(user, "vendor_profile"):
            return VendorProfileSerializer(user.vendor_profile, context=self.context).data
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.user_type == UserType.EVENT_MANAGER:
            data["vendor_profile"] = None
        return data

    def validate_avatar(self, value: Any) -> Any:
        if value:
            try:
                validate_image_file(value)
            except DjangoValidationError as exc:
                raise serializers.ValidationError(exc.messages if hasattr(exc, "messages") else str(exc))
        return value

    def update(self, instance: Any, validated_data: dict[str, Any]) -> Any:
        avatar_uploaded = "avatar" in validated_data
        new_avatar = validated_data.get("avatar")
        old_avatar_path = None
        if avatar_uploaded and instance.avatar:
            try:
                old_avatar_path = instance.avatar.path
            except (ValueError, OSError):
                old_avatar_path = None

        with transaction.atomic():
            for name, value in validated_data.items():
                setattr(instance, name, value)
            instance.save(update_fields=[*validated_data, "updated_at"])
            if avatar_uploaded:
                if old_avatar_path and os.path.exists(old_avatar_path):
                    try:
                        new_path = getattr(instance.avatar, "path", None)
                        if new_path != old_avatar_path:
                            os.remove(old_avatar_path)
                    except OSError:
                        pass

                if new_avatar:
                    from accounts.tasks import process_user_avatar_to_webp
                    user_id = str(instance.id)
                    transaction.on_commit(lambda: process_user_avatar_to_webp.delay(user_id))

        return instance


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=True, style={"input_type": "password"})
    password_confirm = serializers.CharField(write_only=True, required=True, style={"input_type": "password"})
    customer_profile = CustomerProfileSerializer(required=False)
    vendor_profile = VendorProfileSerializer(required=False)
    event_manager_profile = VendorProfileSerializer(required=False, write_only=True)
    category_ids = serializers.ListField(
        child=PortalIDField(),
        allow_empty=False, required=False, write_only=True,
    )
    avatar = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "password",
            "password_confirm",
            "first_name",
            "last_name",
            "user_type",
            "avatar",
            "phone_number",
            "customer_profile",
            "vendor_profile",
            "event_manager_profile",
            "category_ids",
        ]

    def validate_avatar(self, value: Any) -> Any:
        if value:
            try:
                validate_image_file(value)
            except DjangoValidationError as exc:
                raise serializers.ValidationError(exc.messages if hasattr(exc, "messages") else str(exc))
        return value

    def validate_email(self, value: str) -> str:
        return _validate_unique_email(value)

    def validate_first_name(self, value: str) -> str:
        return _validate_alpha_name(value, "First name")

    def validate_last_name(self, value: str) -> str:
        return _validate_alpha_name(value, "Last name")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})

        # Run Django's configured password validators
        user_instance = User(username=attrs.get("username"), email=attrs.get("email"))
        validate_password(attrs["password"], user=user_instance)

        user_type = attrs.get("user_type", UserType.CUSTOMER)
        vendor_data = attrs.get("vendor_profile")
        category_ids = attrs.get("category_ids")

        if user_type in (UserType.ADMIN, UserType.ADMIN_STAFF):
            raise serializers.ValidationError({"user_type": "Cannot self-register as an Admin account."})

        if user_type == UserType.VENDOR:
            _validate_vendor_requirements(vendor_data)
            if category_ids is None:
                category_ids = vendor_data.get("category_ids")
            attrs["partner_categories"] = resolve_partner_categories(user_type, category_ids, vendor_data.get("business_category"))
        elif user_type == UserType.EVENT_MANAGER:
            manager_data = attrs.get("event_manager_profile") or vendor_data
            if not manager_data:
                raise serializers.ValidationError({"event_manager_profile": {"business_name": "Provide your studio or business details."}})
            if category_ids is None:
                category_ids = manager_data.get("category_ids")
            attrs["partner_categories"] = resolve_partner_categories(user_type, category_ids)
        elif user_type == UserType.PARTICIPANT:
            attrs.pop("customer_profile", None)
            attrs.pop("vendor_profile", None)
            attrs["role"] = RoleChoices.ATTENDEE

        if category_ids is not None and user_type not in (UserType.VENDOR, UserType.EVENT_MANAGER):
            raise serializers.ValidationError({"category_ids": "Categories are only available to partner accounts."})

        return attrs

    def create(self, validated_data: dict[str, Any]) -> Any:
        request = self.context.get("request")
        return AuthService.register_user(validated_data, request=request)


class ParticipantRegisterSerializer(serializers.ModelSerializer):
    """
    Lightweight registration serializer for survey participants / basic users
    who do not onboard as Event Organizers or Vendors initially.
    """

    first_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    last_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    phone_number = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=20)
    password = serializers.CharField(write_only=True, required=True, style={"input_type": "password"})
    password_confirm = serializers.CharField(write_only=True, required=True, style={"input_type": "password"})

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone_number",
            "password",
            "password_confirm",
        ]

    def validate_email(self, value: str) -> str:
        return _validate_unique_email(value)

    def validate_first_name(self, value: str) -> str:
        return _validate_alpha_name(value, "First name", required=True)

    def validate_last_name(self, value: str) -> str:
        return _validate_alpha_name(value, "Last name", required=True)

    def validate_phone_number(self, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})

        user_instance = User(username=attrs.get("username"), email=attrs.get("email"))
        validate_password(attrs["password"], user=user_instance)
        attrs["user_type"] = UserType.PARTICIPANT
        attrs["role"] = RoleChoices.ATTENDEE
        return attrs

    def create(self, validated_data: dict[str, Any]) -> Any:
        request = self.context.get("request")
        return AuthService.register_user(validated_data, request=request)


class RoleUpgradeSerializer(serializers.Serializer):
    """
    Allows an authenticated PARTICIPANT user to upgrade into an Event Organizer (CUSTOMER)
    or Service Vendor (VENDOR) when ready.
    """

    target_user_type = serializers.ChoiceField(
        choices=[
            (UserType.CUSTOMER, "Event Host"),
            (UserType.VENDOR, "Service Provider"),
        ],
        required=True,
    )
    customer_profile = CustomerProfileSerializer(required=False)
    vendor_profile = VendorProfileSerializer(required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["target_user_type"] == UserType.VENDOR:
            vendor_data = attrs.get("vendor_profile")
            _validate_vendor_requirements(vendor_data)
            attrs["partner_categories"] = resolve_partner_categories(
                UserType.VENDOR, vendor_data.get("category_ids"), vendor_data.get("business_category"),
            )
        return attrs


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        required=True,
        help_text="Enter your username or email address.",
    )
    password = serializers.CharField(
        required=True,
        write_only=True,
        style={"input_type": "password"},
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        request = self.context.get("request")
        identifier = attrs["identifier"].strip()
        password = attrs["password"]

        user = AuthService.authenticate_by_credentials(identifier, password, request=request)
        if not user:
            raise serializers.ValidationError("Check your credentials and try again.")

        refresh = RefreshToken.for_user(user)
        refresh["user_type"] = user.user_type
        refresh["role"] = user.role
        refresh["username"] = user.username

        return {
            "user": user,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        }


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(required=True, help_text="Refresh token to blacklist.")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        refresh_token = attrs["refresh"]
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except Exception:
            raise serializers.ValidationError({"refresh": "Invalid, expired, or blacklisted token."})
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True, style={"input_type": "password"})
    new_password = serializers.CharField(required=True, write_only=True, style={"input_type": "password"})
    new_password_confirm = serializers.CharField(required=True, write_only=True, style={"input_type": "password"})

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError({"new_password_confirm": "New passwords do not match."})
        if attrs["old_password"] == attrs["new_password"]:
            raise serializers.ValidationError({"new_password": "New password cannot be the same as old password."})
        return attrs


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(required=True)

    def validate_email(self, value: str) -> str:
        return value.lower().strip()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(required=True)
    token = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True, write_only=True, style={"input_type": "password"})
    new_password_confirm = serializers.CharField(required=True, write_only=True, style={"input_type": "password"})

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError({"new_password_confirm": "New passwords do not match."})
        return attrs


class VerifyEmailSerializer(serializers.Serializer):
    uid = serializers.CharField(required=True, help_text="Base64 encoded User UUID.")
    token = serializers.CharField(required=True, help_text="Cryptographically secure email verification token.")


class ResendVerificationEmailSerializer(serializers.Serializer):
    email = serializers.EmailField(required=True, help_text="Registered email address to re-receive verification link.")
    password = serializers.CharField(required=False, write_only=True, trim_whitespace=False, style={"input_type": "password"})

    def validate_email(self, value: str) -> str:
        return value.lower().strip()


class AuditLogSerializer(serializers.ModelSerializer):
    actor_username = serializers.CharField(source="actor.username", read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_username",
            "action",
            "ip_address",
            "user_agent",
            "correlation_id",
            "details",
            "timestamp",
        ]
        read_only_fields = fields


class VendorDirectorySerializer(serializers.ModelSerializer):
    """Public serializer for listing and exploring vendors in the directory."""
    avatar = serializers.ImageField(source="user.avatar", read_only=True)
    categories = PartnerCategoryLabelSerializer(source="service_categories", many=True, read_only=True)
    business_category = serializers.CharField(source="service_category_code", read_only=True)
    category_display = serializers.CharField(source="service_category_names", read_only=True)

    class Meta:
        model = VendorProfile
        fields = [
            "id",
            "business_name",
            "business_category",
            "category_display",
            "categories",
            "description",
            "city",
            "state",
            "country",
            "website",
            "is_verified_vendor",
            "years_in_business",
            "service_radius_km",
            "average_rating",
            "rating_count",
            "avatar",
            "created_at",
        ]
        read_only_fields = fields


class VendorPublicDetailSerializer(VendorDirectorySerializer):
    """
    Public detail serializer for a single vendor profile.
    Includes per-caller, per-project request acceptance state so hosts can
    re-request a vendor for a new event while keeping inquiry buttons scoped
    to each event's acceptance status.
    """
    can_send_inquiry = serializers.SerializerMethodField()
    has_pending_project_request = serializers.SerializerMethodField()
    accepted_project_ids = serializers.SerializerMethodField()
    pending_project_ids = serializers.SerializerMethodField()
    declined_project_ids = serializers.SerializerMethodField()
    assigned_project_ids = serializers.SerializerMethodField()
    project_inquiry_map = serializers.SerializerMethodField()
    latest_inquiry_id = serializers.SerializerMethodField()

    class Meta(VendorDirectorySerializer.Meta):
        fields = [
            *VendorDirectorySerializer.Meta.fields,
            "can_send_inquiry",
            "has_pending_project_request",
            "accepted_project_ids",
            "pending_project_ids",
            "declined_project_ids",
            "assigned_project_ids",
            "project_inquiry_map",
            "latest_inquiry_id",
        ]
        read_only_fields = fields

    def _get_caller_assignment_rows(self, obj: VendorProfile) -> list[tuple[Any, str]]:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            return []
        cache_key = (obj.pk, user.pk)
        cache = getattr(self, "_assignment_rows_cache", None)
        if cache is None:
            cache = {}
            self._assignment_rows_cache = cache
        if cache_key not in cache:
            from projects.models import EventProject, EventVendor

            cache[cache_key] = list(
                EventVendor.objects.filter(
                    project__owner=user,
                    partner_id=obj.user_id,
                )
                .exclude(project__status=EventProject.Status.DRAFT)
                .values_list("project_id", "status")
            )
        return cache[cache_key]

    def get_accepted_project_ids(self, obj: VendorProfile) -> list[str]:
        from projects.models import EventVendor

        accepted_statuses = (
            EventVendor.BookingStatus.CONFIRMED,
            EventVendor.BookingStatus.COMPLETED,
        )
        return [
            str(project_id)
            for project_id, booking_status in self._get_caller_assignment_rows(obj)
            if booking_status in accepted_statuses
        ]

    def get_pending_project_ids(self, obj: VendorProfile) -> list[str]:
        from projects.assignment_workflow import PENDING_ASSIGNMENT_STATUSES

        return [
            str(project_id)
            for project_id, booking_status in self._get_caller_assignment_rows(obj)
            if booking_status in PENDING_ASSIGNMENT_STATUSES
        ]

    def get_declined_project_ids(self, obj: VendorProfile) -> list[str]:
        from projects.models import EventVendor

        return [
            str(project_id)
            for project_id, booking_status in self._get_caller_assignment_rows(obj)
            if booking_status == EventVendor.BookingStatus.DECLINED
        ]

    def get_assigned_project_ids(self, obj: VendorProfile) -> list[str]:
        return [str(project_id) for project_id, _ in self._get_caller_assignment_rows(obj)]

    def get_can_send_inquiry(self, obj: VendorProfile) -> bool:
        return len(self.get_accepted_project_ids(obj)) > 0

    def get_has_pending_project_request(self, obj: VendorProfile) -> bool:
        return len(self.get_pending_project_ids(obj)) > 0

    def get_project_inquiry_map(self, obj: VendorProfile) -> dict[str, str]:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            return {}
        rows = (
            VendorInquiry.objects.filter(vendor=obj, sender=user, project_id__isnull=False)
            .order_by("-updated_at")
            .values_list("project_id", "id")
        )
        mapping: dict[str, str] = {}
        for project_id, inquiry_id in rows:
            pid = str(project_id)
            if pid not in mapping:
                mapping[pid] = str(inquiry_id)
        return mapping

    def get_latest_inquiry_id(self, obj: VendorProfile) -> str | None:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            return None
        inquiry_id = (
            VendorInquiry.objects.filter(vendor=obj, sender=user)
            .order_by("-updated_at")
            .values_list("id", flat=True)
            .first()
        )
        return str(inquiry_id) if inquiry_id else None


class EventManagerDirectorySerializer(serializers.ModelSerializer):
    categories = PartnerCategoryLabelSerializer(source="user.marketplace_categories", many=True, read_only=True)

    class Meta:
        model = VendorProfile
        fields = ("id", "business_name", "city", "categories", "description", "average_rating", "rating_count")
        read_only_fields = fields


class VendorInquiryCreateSerializer(serializers.ModelSerializer):
    project_id = serializers.UUIDField(required=False, allow_null=True)

    class Meta:
        model = VendorInquiry
        fields = [
            "id",
            "project_id",
            "sender_name",
            "sender_email",
            "sender_phone",
            "event_date",
            "estimated_guests",
            "estimated_budget",
            "message",
        ]

    def validate_sender_name(self, value: str) -> str:
        import re

        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Your name is required.")
        if not re.match(r"^[A-Za-z][A-Za-z\s.'-]*$", cleaned):
            raise serializers.ValidationError("Name must contain only letters and valid punctuation.")
        return cleaned

    def validate_sender_email(self, value: str) -> str:
        return value.lower().strip()

    def validate_sender_phone(self, value: str) -> str:
        import re

        cleaned = value.strip()
        digits = re.sub(r"\D", "", cleaned)
        if not re.match(r"^\+?[\d\s\-()]{7,20}$", cleaned) or len(digits) < 7 or len(digits) > 15:
            raise serializers.ValidationError("Please enter a valid phone number (7 to 15 digits).")
        return cleaned

    def validate_event_date(self, value: Any) -> Any:
        from django.utils import timezone

        if value and value < timezone.localdate():
            raise serializers.ValidationError("Event date cannot be in the past.")
        return value

    def validate_estimated_guests(self, value: Any) -> Any:
        if value is not None and value <= 0:
            raise serializers.ValidationError("Estimated guests must be greater than 0.")
        return value

    def validate_estimated_budget(self, value: str) -> str:
        import re

        cleaned = (value or "").strip()
        if not cleaned:
            return ""
        digits = re.sub(r"[^0-9.]", "", cleaned)
        try:
            if not digits or float(digits) <= 0:
                raise ValueError
        except ValueError:
            raise serializers.ValidationError("Estimated budget must contain a positive amount greater than 0.")
        return cleaned

    def validate_message(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 10:
            raise serializers.ValidationError("Message must be at least 10 characters.")
        return cleaned


class QuotationLineItemSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    qty = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    unit = serializers.CharField(max_length=32, required=False, allow_blank=True, default="Package")
    rate = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))

    def validate_name(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Line item name cannot be empty.")
        return cleaned

    def validate_unit(self, value: str) -> str:
        return (value or "").strip() or "Package"


class StructuredQuotationInputSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=180)
    valid_until = serializers.DateField(required=False, allow_null=True)
    items = QuotationLineItemSerializer(many=True, min_length=1, max_length=30)
    discount_type = serializers.ChoiceField(
        choices=["flat", "percent"],
        required=False,
        default="flat",
    )
    discount_value = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        default=Decimal("0"),
        min_value=Decimal("0"),
    )
    gst_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        default=Decimal("0"),
        min_value=Decimal("0"),
        max_value=Decimal("100"),
    )
    gst_type = serializers.ChoiceField(
        choices=["cgst_sgst", "igst"],
        required=False,
        default="cgst_sgst",
    )
    cgst_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=None,
        min_value=Decimal("0"),
        max_value=Decimal("100"),
    )
    sgst_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=None,
        min_value=Decimal("0"),
        max_value=Decimal("100"),
    )
    credit_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        default=Decimal("0"),
        min_value=Decimal("0"),
    )
    gst_included_preference = serializers.ChoiceField(
        choices=["inclusive", "exclusive"],
        required=False,
        allow_null=True,
        default=None,
    )
    is_gst_counter_quote = serializers.BooleanField(
        required=False,
        default=False,
    )
    payment_terms = serializers.CharField(
        max_length=160,
        required=False,
        allow_blank=True,
        default="50% Advance • 50% Event Day",
    )
    advance_percent = serializers.IntegerField(
        required=False,
        default=50,
        min_value=0,
        max_value=100,
    )
    delivery_timeline = serializers.CharField(
        max_length=300,
        required=False,
        allow_blank=True,
        default="",
    )
    cancellation_policy = serializers.CharField(
        max_length=240,
        required=False,
        allow_blank=True,
        default="",
    )
    inclusions = serializers.ListField(
        child=serializers.CharField(max_length=120),
        required=True,
        min_length=1,
        max_length=20,
    )
    exclusions = serializers.ListField(
        child=serializers.CharField(max_length=120),
        required=True,
        min_length=1,
        max_length=20,
    )
    notes = serializers.CharField(
        max_length=1500,
        required=False,
        allow_blank=True,
        default="",
    )

    def validate_title(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Quotation title must be at least 2 characters.")
        return cleaned

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        import secrets
        from datetime import date
        from decimal import ROUND_HALF_UP

        q2 = Decimal("0.01")
        normalized_items = []
        subtotal = Decimal("0.00")

        for item in attrs["items"]:
            qty = Decimal(item["qty"])
            rate = Decimal(item["rate"])
            amount = (qty * rate).quantize(q2, rounding=ROUND_HALF_UP)
            subtotal += amount
            normalized_items.append(
                {
                    "name": item["name"],
                    "qty": float(qty) if qty % 1 != 0 else int(qty),
                    "unit": item["unit"],
                    "rate": float(rate.quantize(q2, rounding=ROUND_HALF_UP)),
                    "amount": float(amount),
                }
            )

        discount_type = attrs.get("discount_type", "flat")
        discount_value = Decimal(attrs.get("discount_value") or 0)
        if discount_type == "percent":
            if discount_value > Decimal("100"):
                raise serializers.ValidationError(
                    {"discount_value": "Percentage discount cannot exceed 100%."}
                )
            discount_amount = ((subtotal * discount_value) / Decimal("100")).quantize(
                q2, rounding=ROUND_HALF_UP
            )
        else:
            discount_amount = min(subtotal, discount_value.quantize(q2, rounding=ROUND_HALF_UP))

        taxable = max(Decimal("0.00"), subtotal - discount_amount)
        gst_rate = Decimal(attrs.get("gst_rate") or 0)
        gst_type = attrs.get("gst_type", "cgst_sgst")
        custom_cgst = attrs.get("cgst_rate")
        custom_sgst = attrs.get("sgst_rate")

        if gst_type == "igst":
            gst_amount = ((taxable * gst_rate) / Decimal("100")).quantize(
                q2, rounding=ROUND_HALF_UP
            )
            cgst_rate = Decimal("0.00")
            sgst_rate = Decimal("0.00")
            cgst_amount = Decimal("0.00")
            sgst_amount = Decimal("0.00")
            igst_rate = gst_rate.quantize(q2, rounding=ROUND_HALF_UP) if gst_rate > 0 else Decimal("0.00")
            igst_amount = gst_amount if gst_rate > 0 else Decimal("0.00")
        else:
            gst_type = "cgst_sgst"
            if custom_cgst is not None or custom_sgst is not None:
                cgst_rate = Decimal(custom_cgst or 0).quantize(q2, rounding=ROUND_HALF_UP)
                sgst_rate = Decimal(custom_sgst or 0).quantize(q2, rounding=ROUND_HALF_UP)
                combined = (cgst_rate + sgst_rate).quantize(q2, rounding=ROUND_HALF_UP)
                if combined > Decimal("100.00"):
                    raise serializers.ValidationError(
                        {"cgst_rate": "Combined CGST + SGST percentage cannot exceed 100%."}
                    )
                gst_rate = combined
                cgst_amount = ((taxable * cgst_rate) / Decimal("100")).quantize(
                    q2, rounding=ROUND_HALF_UP
                )
                sgst_amount = ((taxable * sgst_rate) / Decimal("100")).quantize(
                    q2, rounding=ROUND_HALF_UP
                )
                gst_amount = (cgst_amount + sgst_amount).quantize(q2, rounding=ROUND_HALF_UP)
            elif gst_rate > Decimal("0"):
                gst_amount = ((taxable * gst_rate) / Decimal("100")).quantize(
                    q2, rounding=ROUND_HALF_UP
                )
                half_rate = (gst_rate / Decimal("2")).quantize(q2, rounding=ROUND_HALF_UP)
                cgst_rate = half_rate
                sgst_rate = half_rate
                cgst_amount = (gst_amount / Decimal("2")).quantize(q2, rounding=ROUND_HALF_UP)
                sgst_amount = (gst_amount - cgst_amount).quantize(q2, rounding=ROUND_HALF_UP)
            else:
                gst_amount = Decimal("0.00")
                cgst_rate = Decimal("0.00")
                sgst_rate = Decimal("0.00")
                cgst_amount = Decimal("0.00")
                sgst_amount = Decimal("0.00")
            igst_rate = Decimal("0.00")
            igst_amount = Decimal("0.00")

        gross_total = (taxable + gst_amount).quantize(q2, rounding=ROUND_HALF_UP)
        raw_credit = Decimal(attrs.get("credit_amount") or 0).quantize(q2, rounding=ROUND_HALF_UP)
        if raw_credit >= gross_total and gross_total > Decimal("0.00"):
            raise serializers.ValidationError(
                {"credit_amount": "Credit deduction must be less than the quotation total."}
            )
        credit_amount = min(gross_total, max(Decimal("0.00"), raw_credit))
        grand_total = (gross_total - credit_amount).quantize(q2, rounding=ROUND_HALF_UP)

        if grand_total <= Decimal("0.00"):
            raise serializers.ValidationError(
                {"items": "Quotation net payable total must be greater than ₹0."}
            )

        advance_percent = int(attrs.get("advance_percent", 50))
        advance_amount = ((grand_total * Decimal(advance_percent)) / Decimal("100")).quantize(
            q2, rounding=ROUND_HALF_UP
        )
        balance_amount = (grand_total - advance_amount).quantize(q2, rounding=ROUND_HALF_UP)

        clean_inclusions = [s.strip() for s in (attrs.get("inclusions") or []) if s and s.strip()]
        clean_exclusions = [s.strip() for s in (attrs.get("exclusions") or []) if s and s.strip()]

        if not clean_inclusions:
            raise serializers.ValidationError(
                {"inclusions": "Please add at least one inclusion."}
            )
        if not clean_exclusions:
            raise serializers.ValidationError(
                {"exclusions": "Please add at least one exclusion."}
            )

        valid_until = attrs.get("valid_until")
        quote_ref = f"QT-{date.today().year}-{secrets.token_hex(2).upper()}"

        return {
            "quote_ref": quote_ref,
            "title": attrs["title"],
            "valid_until": valid_until.isoformat() if valid_until else None,
            "items": normalized_items,
            "subtotal": float(subtotal),
            "discount_type": discount_type,
            "discount_value": float(discount_value.quantize(q2, rounding=ROUND_HALF_UP)),
            "discount_amount": float(discount_amount),
            "gst_type": gst_type,
            "gst_rate": float(gst_rate.quantize(q2, rounding=ROUND_HALF_UP)),
            "gst_amount": float(gst_amount),
            "cgst_rate": float(cgst_rate),
            "cgst_amount": float(cgst_amount),
            "sgst_rate": float(sgst_rate),
            "sgst_amount": float(sgst_amount),
            "igst_rate": float(igst_rate),
            "igst_amount": float(igst_amount),
            "gross_total": float(gross_total),
            "credit_amount": float(credit_amount),
            "grand_total": float(grand_total),
            "gst_included_preference": attrs.get("gst_included_preference"),
            "is_gst_counter_quote": bool(attrs.get("is_gst_counter_quote", False)),
            "payment_terms": (attrs.get("payment_terms") or "").strip() or "50% Advance • 50% Event Day",
            "advance_percent": advance_percent,
            "advance_amount": float(advance_amount),
            "balance_amount": float(balance_amount),
            "delivery_timeline": (attrs.get("delivery_timeline") or "").strip(),
            "cancellation_policy": (attrs.get("cancellation_policy") or "").strip(),
            "inclusions": clean_inclusions,
            "exclusions": clean_exclusions,
            "notes": (attrs.get("notes") or "").strip(),
        }


class VendorInquiryReplySerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorInquiryReply
        fields = [
            "id",
            "sender_name",
            "is_vendor_reply",
            "body",
            "quotation_amount",
            "quotation_details",
            "quotation_status",
            "quotation_responded_at",
            "created_at",
        ]
        read_only_fields = fields


class VendorInquiryReplyCreateSerializer(serializers.Serializer):
    body = serializers.CharField(required=False, allow_blank=True, default="", max_length=3000)
    quotation_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        allow_null=True,
    )
    quotation_details = StructuredQuotationInputSerializer(required=False, allow_null=True)
    increase_budget = serializers.BooleanField(required=False, default=False)
    new_budget = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
    )

    def validate_quotation_amount(self, value: Any) -> Any:
        if value is not None and value <= 0:
            raise serializers.ValidationError("Quotation amount must be greater than 0.")
        return value

    def validate_new_budget(self, value: Any) -> Any:
        if value is not None and value <= 0:
            raise serializers.ValidationError("New event budget must be greater than 0.")
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        cleaned_body = (attrs.get("body") or "").strip()
        quotation_details = attrs.get("quotation_details")
        quotation_amount = attrs.get("quotation_amount")

        if quotation_details is not None:
            # Always derive authoritative quotation_amount from server-validated grand_total
            quotation_amount = Decimal(str(quotation_details["grand_total"])).quantize(Decimal("0.01"))
            attrs["quotation_amount"] = quotation_amount
            attrs["body"] = cleaned_body or quotation_details.get("notes") or quotation_details["title"]
            return attrs

        if quotation_amount is None and not cleaned_body:
            raise serializers.ValidationError({"body": "Reply message cannot be empty."})
        attrs["body"] = cleaned_body or f"Proposed quotation: INR {quotation_amount}"
        return attrs


class VendorInquiryQuotationActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["ACCEPT", "DECLINE", "CANCEL"])
    increase_budget = serializers.BooleanField(required=False, default=False)
    new_budget = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
    )
    reason = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)

    def validate_new_budget(self, value: Any) -> Any:
        if value is not None and value <= 0:
            raise serializers.ValidationError("New event budget must be greater than 0.")
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        cleaned_reason = (attrs.get("reason") or "").strip()
        attrs["reason"] = cleaned_reason
        if attrs.get("action") == "CANCEL" and not cleaned_reason:
            raise serializers.ValidationError(
                {"reason": "Please provide a short reason for cancelling this accepted quotation."}
            )
        return attrs


class VendorInquirySerializer(serializers.ModelSerializer):
    vendor_business_name = serializers.CharField(source="vendor.business_name", read_only=True)
    vendor_category = serializers.CharField(source="vendor.service_category_names", read_only=True)
    vendor_gst_number = serializers.CharField(source="vendor.gst_number", read_only=True, default=None)
    project_name = serializers.CharField(source="project.project_name", read_only=True, default=None)
    project_event_state = serializers.CharField(source="project.event_state", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    replies = VendorInquiryReplySerializer(many=True, read_only=True)
    budget_fit_context = serializers.SerializerMethodField()
    is_read_only = serializers.SerializerMethodField()
    read_only_reason = serializers.SerializerMethodField()

    class Meta:
        model = VendorInquiry
        fields = [
            "id",
            "vendor_id",
            "vendor_business_name",
            "vendor_category",
            "vendor_gst_number",
            "project_id",
            "project_name",
            "project_event_state",
            "is_read_only",
            "read_only_reason",
            "sender_name",
            "sender_email",
            "event_date",
            "estimated_guests",
            "estimated_budget",
            "budget_fit_context",
            "message",
            "status",
            "status_display",
            "vendor_notes",
            "unread_for_vendor",
            "unread_for_sender",
            "vendor_last_read_at",
            "sender_last_read_at",
            "replies",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "vendor_id",
            "vendor_business_name",
            "vendor_category",
            "vendor_gst_number",
            "project_id",
            "project_name",
            "project_event_state",
            "is_read_only",
            "read_only_reason",
            "budget_fit_context",
            "unread_for_vendor",
            "unread_for_sender",
            "vendor_last_read_at",
            "sender_last_read_at",
            "replies",
            "created_at",
            "updated_at",
        ]

    def _get_read_only_info(self, obj: VendorInquiry) -> tuple[bool, str]:
        if not obj.project_id or obj.project is None:
            return False, ""
        from projects.models import EventProject, EventVendor

        if obj.project.status == EventProject.Status.COMPLETED:
            return True, "This event is completed. Conversation history is preserved in read-only mode."
        if obj.project.status == EventProject.Status.CANCELLED:
            return True, "This event was cancelled. Conversation history is preserved in read-only mode."
        assignment_status = (
            EventVendor.objects.filter(
                project_id=obj.project_id,
                partner_id=obj.vendor.user_id,
            )
            .values_list("status", flat=True)
            .first()
        )
        if assignment_status == EventVendor.BookingStatus.COMPLETED:
            return True, "This assignment is completed. Conversation history is preserved in read-only mode."
        return False, ""

    def get_is_read_only(self, obj: VendorInquiry) -> bool:
        return self._get_read_only_info(obj)[0]

    def get_read_only_reason(self, obj: VendorInquiry) -> str:
        return self._get_read_only_info(obj)[1]

    def get_budget_fit_context(self, obj: VendorInquiry) -> dict[str, Any] | None:
        """
        Host-only event budget snapshot used to render Budget Fit ratings
        (Fits Budget Well / Tight Fit / Over Budget) on quotations without
        ever leaking raw host budget figures to Vendors or Event Managers.
        """
        from decimal import Decimal
        from projects.budget_checks import parse_target_budget_decimal
        from projects.models import EventVendor

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            return None
        if user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER):
            return None
        if not obj.project_id or obj.project is None or obj.project.owner_id != user.pk:
            return None

        target_budget = parse_target_budget_decimal(obj.project.estimated_budget_range)
        if target_budget <= 0:
            return None

        preloaded = self.context.get("project_allocations")
        if preloaded is not None:
            rows = preloaded.get(obj.project_id, [])
        else:
            rows = list(
                EventVendor.objects.filter(
                    project_id=obj.project_id,
                    agreed_budget__isnull=False,
                ).values_list("partner_id", "agreed_budget")
            )

        other_allocated = sum(
            (amt for partner_id, amt in rows if partner_id != obj.vendor.user_id and amt is not None),
            Decimal("0"),
        )
        remaining_budget = max(Decimal("0"), target_budget - other_allocated)
        return {
            "target_budget": float(target_budget),
            "other_allocated_budget": float(other_allocated),
            "remaining_budget": float(remaining_budget),
            "currency": obj.project.currency or "INR",
        }


class VendorInquiryUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorInquiry
        fields = ["status", "vendor_notes", "unread_for_vendor", "unread_for_sender"]


class NotificationSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(source="get_category_display", read_only=True)
    message = serializers.SerializerMethodField()

    def get_message(self, notification: Notification) -> str:
        if notification.category == NotificationCategory.CHAT or (
            notification.category == NotificationCategory.QUOTATION
            and notification.link.startswith("/inquiries?inquiry=")
        ):
            return INQUIRY_NOTIFICATION_MESSAGE
        return notification.message

    class Meta:
        model = Notification
        fields = [
            "id",
            "category",
            "category_display",
            "title",
            "message",
            "link",
            "is_read",
            "read_at",
            "metadata",
            "created_at",
        ]
        read_only_fields = fields

