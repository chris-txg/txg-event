import os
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
    EventManagerProfile,
    InquiryStatus,
    RoleChoices,
    UserType,
    VendorInquiry,
    VendorInquiryReply,
    VendorProfile,
)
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
        categories = resolve_partner_categories(UserType.VENDOR, ids, legacy_code) if ids is not None or legacy_code else None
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


class EventManagerProfileSerializer(serializers.ModelSerializer):
    categories = PartnerCategoryLabelSerializer(source="user.partner_categories", many=True, read_only=True)

    class Meta:
        model = EventManagerProfile
        fields = ("business_name", "city", "categories")


class EventManagerProfileUpdateSerializer(EventManagerProfileSerializer):
    category_ids = serializers.ListField(child=PortalIDField(), allow_empty=False, required=False, write_only=True)

    class Meta(EventManagerProfileSerializer.Meta):
        fields = (*EventManagerProfileSerializer.Meta.fields, "category_ids")

    @transaction.atomic
    def update(self, instance, validated_data):
        ids = validated_data.pop("category_ids", None)
        categories = resolve_partner_categories(UserType.EVENT_MANAGER, ids) if ids is not None else None
        profile = super().update(instance, validated_data)
        if categories is not None:
            profile.user.partner_categories.set(categories)
        return profile


class UserProfileSerializer(serializers.ModelSerializer):
    """Detailed serializer for current user profile view and updates."""
    customer_profile = CustomerProfileSerializer(read_only=True)
    vendor_profile = VendorProfileSerializer(read_only=True)
    event_manager_profile = EventManagerProfileSerializer(read_only=True)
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
    event_manager_profile = EventManagerProfileSerializer(required=False, write_only=True)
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
            if "event_manager_profile" not in attrs:
                raise serializers.ValidationError({"event_manager_profile": {"business_name": "Provide your studio or business details."}})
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
    phone_number = serializers.CharField(source="user.phone_number", read_only=True, default="")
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
            "phone_number",
            "is_verified_vendor",
            "years_in_business",
            "service_radius_km",
            "avatar",
            "created_at",
        ]
        read_only_fields = fields


class EventManagerDirectorySerializer(serializers.ModelSerializer):
    categories = PartnerCategoryLabelSerializer(source="user.marketplace_categories", many=True, read_only=True)

    class Meta:
        model = EventManagerProfile
        fields = ("id", "business_name", "city", "categories")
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


class VendorInquiryReplySerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorInquiryReply
        fields = ["id", "sender_name", "is_vendor_reply", "body", "created_at"]
        read_only_fields = fields


class VendorInquiryReplyCreateSerializer(serializers.Serializer):
    body = serializers.CharField(required=True, max_length=3000)

    def validate_body(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Reply message cannot be empty.")
        return cleaned


class VendorInquirySerializer(serializers.ModelSerializer):
    vendor_business_name = serializers.CharField(source="vendor.business_name", read_only=True)
    vendor_category = serializers.CharField(source="vendor.service_category_names", read_only=True)
    vendor_phone = serializers.CharField(source="vendor.user.phone_number", read_only=True, default="")
    project_name = serializers.CharField(source="project.project_name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    replies = VendorInquiryReplySerializer(many=True, read_only=True)

    class Meta:
        model = VendorInquiry
        fields = [
            "id",
            "vendor_id",
            "vendor_business_name",
            "vendor_category",
            "vendor_phone",
            "project_id",
            "project_name",
            "sender_name",
            "sender_email",
            "sender_phone",
            "event_date",
            "estimated_guests",
            "estimated_budget",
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
            "vendor_phone",
            "project_id",
            "project_name",
            "unread_for_vendor",
            "unread_for_sender",
            "vendor_last_read_at",
            "sender_last_read_at",
            "replies",
            "created_at",
            "updated_at",
        ]


class VendorInquiryUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorInquiry
        fields = ["status", "vendor_notes", "unread_for_vendor", "unread_for_sender"]

