import logging
from typing import Any, Optional
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import HttpRequest
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from accounts.middleware import get_current_correlation_id
from accounts.models import (
    AuditAction,
    AuditLog,
    CustomerProfile,
    RoleChoices,
    UserType,
    VendorProfile,
)
from accounts.tasks import VerificationEmailStatus, deliver_verification_email
from accounts.tokens import email_verification_token
from management_portal.host_credits import grant_signup_credits
from management_portal.subscriptions import ensure_partner_free_plan

User = get_user_model()
logger = logging.getLogger(__name__)


SENSITIVE_KEYS = {
    "password",
    "password_confirm",
    "old_password",
    "new_password",
    "new_password_confirm",
    "token",
    "access",
    "refresh",
    "secret",
    "authorization",
}


class AccountSignInError(Exception):
    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.code = code


def authenticate_account(
    identifier: str,
    password: str,
    request: Optional[HttpRequest] = None,
    *,
    by_email: bool = False,
    portal_login: bool = False,
) -> Optional[Any]:
    lookup = {"email__iexact": identifier} if by_email else {"username": identifier}
    try:
        account = User.objects.get(**lookup)
    except (User.DoesNotExist, User.MultipleObjectsReturned):
        User().set_password(password)
        return None

    if account.is_active:
        return authenticate(request=request, username=account.username, password=password)

    if not account.check_password(password):
        return None
    if portal_login and not (account.is_portal_staff or account.is_superuser):
        return None
    if account.activate_on_email_verification and not account.is_verified:
        raise AccountSignInError(
            "Your account is inactive until you verify your email.",
            code="email_verification_required",
        )
    raise AccountSignInError(
        "Your account is inactive. Contact your administrator to restore access.",
        code="account_inactive",
    )


def queue_verification_email(user) -> None:
    from accounts.tasks import send_verification_email

    user_id = str(user.pk)

    def dispatch_verification_email():
        if settings.VERIFICATION_EMAIL_SEND_INLINE:
            send_verification_email.apply(args=(user_id,), throw=True)
        else:
            send_verification_email.apply_async(args=(user_id,), retry=False, ignore_result=True)

    transaction.on_commit(
        dispatch_verification_email,
        robust=True,
    )


def require_email_verification(user, *, activate: bool) -> None:
    user.is_active = False
    user.is_verified = False
    user.activate_on_email_verification = activate


def sanitize_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Sanitizes sensitive information from audit log payloads."""
    cleaned: dict[str, Any] = {}
    for key, val in payload.items():
        if any(sensitive in key.lower() for sensitive in SENSITIVE_KEYS):
            cleaned[key] = "[REDACTED]"
        elif isinstance(val, dict):
            cleaned[key] = sanitize_payload(val)
        else:
            cleaned[key] = val
    return cleaned


def get_client_ip(request: Optional[HttpRequest]) -> Optional[str]:
    """Safely extracts the client IP address considering proxy headers."""
    if not request:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def record_audit_log(
    action: str,
    actor: Optional[Any] = None,
    request: Optional[HttpRequest] = None,
    details: Optional[dict[str, Any]] = None,
) -> AuditLog:
    """
    Creates an immutable audit log entry according to enterprise standards.
    """
    ip_address = get_client_ip(request)
    user_agent = request.META.get("HTTP_USER_AGENT", "")[:512] if request else ""
    correlation_id = getattr(request, "correlation_id", "") or get_current_correlation_id()
    scrubbed_details = sanitize_payload(details or {})

    # If actor is not passed explicitly, attempt to get it from request
    if actor is None and request and hasattr(request, "user") and request.user.is_authenticated:
        actor = request.user

    log_entry = AuditLog.objects.create(
        actor=actor,
        action=action,
        ip_address=ip_address,
        user_agent=user_agent,
        correlation_id=correlation_id,
        details=scrubbed_details,
    )
    logger.info(
        "AUDIT_EVENT: action=%s actor=%s ip=%s correlation_id=%s",
        action,
        str(actor.id) if actor else "Anonymous",
        ip_address,
        correlation_id,
    )
    return log_entry


class AuthService:
    """
    Encapsulates all authentication, identity, and verification business logic.
    """

    @staticmethod
    def register_user(
        validated_data: dict[str, Any],
        request: Optional[HttpRequest] = None,
    ) -> Any:
        password = validated_data.pop("password")
        validated_data.pop("password_confirm", None)
        customer_data = validated_data.pop("customer_profile", None)
        vendor_data = validated_data.pop("vendor_profile", None)
        manager_data = validated_data.pop("event_manager_profile", None)
        validated_data.pop("category_ids", None)
        categories = validated_data.pop("partner_categories", [])

        with transaction.atomic():
            user = User(**validated_data)
            require_email_verification(user, activate=True)
            if user.user_type in (UserType.CUSTOMER, UserType.EVENT_MANAGER):
                user.role = RoleChoices.ORGANIZER
            user.set_password(password)
            user.save()

            if user.user_type == UserType.CUSTOMER:
                host = CustomerProfile.objects.create(user=user, **(customer_data or {}))
                grant_signup_credits(host)
            elif user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER):
                profile_data = (manager_data or vendor_data) if user.user_type == UserType.EVENT_MANAGER else vendor_data
                profile = {key: value for key, value in (profile_data or {}).items() if key not in ("category_ids", "business_category")}
                partner_type = "EVENT_MANAGER" if user.user_type == UserType.EVENT_MANAGER else "SERVICE_PROVIDER"
                VendorProfile.objects.create(user=user, partner_type=partner_type, **profile)
                ensure_partner_free_plan(user)
            elif user.user_type == UserType.PARTICIPANT:
                if user.role != RoleChoices.ATTENDEE:
                    user.role = RoleChoices.ATTENDEE
                    user.save(update_fields=["role"])

            if categories:
                user.partner_categories.set(categories)

            record_audit_log(
                action=AuditAction.REGISTER,
                actor=user,
                request=request,
                details={
                    "username": user.username,
                    "email": user.email,
                    "user_type": user.user_type,
                    "role": user.role,
                },
            )

            # Signup does not consume task results or wait for publish retries.
            from accounts.tasks import process_user_avatar_to_webp
            queue_verification_email(user)

            if user.avatar:
                user_id = str(user.id)
                transaction.on_commit(
                    lambda: process_user_avatar_to_webp.apply_async(args=(user_id,), retry=False, ignore_result=True),
                    robust=True,
                )

        return user

    @staticmethod
    def verify_email(
        uidb64: str,
        token: str,
        request: Optional[HttpRequest] = None,
    ) -> tuple[Any, bool]:
        with transaction.atomic():
            try:
                uid = force_str(urlsafe_base64_decode(uidb64))
                user = User.objects.select_for_update().get(pk=uid)
            except (TypeError, ValueError, OverflowError, ValidationError, User.DoesNotExist):
                raise ValidationError({"token": "Invalid or expired verification token."})

            if not email_verification_token.check_unverified_token(user, token):
                raise ValidationError({"token": "Invalid or expired verification token."})
            if user.is_verified:
                return user, True


            user.is_verified = True
            user.is_active = user.is_active or user.activate_on_email_verification
            user.activate_on_email_verification = False
            user.save(update_fields=["is_verified", "is_active", "activate_on_email_verification", "updated_at"])
            record_audit_log(
                action=AuditAction.EMAIL_VERIFIED,
                actor=user,
                request=request,
                details={"status": "verified"},
            )

        return user, False

    @staticmethod
    def resend_verification_email(
        email: str,
        request: Optional[HttpRequest] = None,
        *,
        password: str | None = None,
    ) -> VerificationEmailStatus:
        try:
            user = User.objects.get(email__iexact=email)
        except (User.DoesNotExist, User.MultipleObjectsReturned):
            user = None

        result = VerificationEmailStatus.REQUESTED
        if password is None:
            if user and not user.is_verified:
                queue_verification_email(user)
        else:
            if user is None:
                User().set_password(password)
            if user is None or not user.check_password(password):
                raise ValidationError({"detail": "The email address or password is incorrect."})
            try:
                result = deliver_verification_email(str(user.pk), recipient=user.email)
            except User.DoesNotExist:
                raise ValidationError({"detail": "The email address or password is incorrect."})

        if result != VerificationEmailStatus.SENT:
            record_audit_log(
                action=AuditAction.EMAIL_VERIFICATION_SENT,
                actor=user,
                request=request,
                details={"email": email, "status": result.value},
            )
        return result

    @staticmethod
    def authenticate_by_credentials(
        identifier: str,
        password: str,
        request: Optional[HttpRequest] = None,
    ) -> Optional[Any]:
        """
        Supports authenticating either by username or email.
        """
        try:
            user = authenticate_account(identifier, password, request, by_email="@" in identifier)
        except AccountSignInError as error:
            record_audit_log(
                action=AuditAction.LOGIN_FAILED,
                request=request,
                details={"identifier": identifier, "reason": error.code},
            )
            raise

        if user and user.is_active:
            record_audit_log(
                action=AuditAction.LOGIN_SUCCESS,
                actor=user,
                request=request,
                details={"identifier": identifier},
            )
            return user

        # Record failed attempt
        record_audit_log(
            action=AuditAction.LOGIN_FAILED,
            actor=None,
            request=request,
            details={"identifier": identifier, "reason": "invalid_credentials_or_inactive"},
        )
        return None

    @staticmethod
    def change_password(
        user: Any,
        old_password: str,
        new_password: str,
        request: Optional[HttpRequest] = None,
    ) -> None:
        if not user.check_password(old_password):
            raise ValidationError({"old_password": "Old password is not correct."})

        validate_password(new_password, user=user)

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            record_audit_log(
                action=AuditAction.PASSWORD_CHANGE,
                actor=user,
                request=request,
                details={"status": "success"},
            )
            from accounts.models import NotificationCategory
            from accounts.notifications import create_notification

            create_notification(
                recipient=user,
                category=NotificationCategory.ACCOUNT,
                title="Password changed",
                message="Your account password was updated successfully.",
                link="/profile",
            )

    @staticmethod
    def request_password_reset(
        email: str,
        request: Optional[HttpRequest] = None,
    ) -> None:
        """
        Generates token and triggers reset email.
        Prevents user enumeration by succeeding silently if email is not found.
        """
        from accounts.tasks import send_password_reset_email

        try:
            user = User.objects.only("id", "email", "username").get(email__iexact=email, is_active=True)

            record_audit_log(
                action=AuditAction.PASSWORD_RESET_REQUEST,
                actor=user,
                request=request,
                details={"email": email, "found": True},
            )

            user_id = str(user.id)
            transaction.on_commit(lambda: send_password_reset_email.delay(user_id))

        except User.DoesNotExist:
            record_audit_log(
                action=AuditAction.PASSWORD_RESET_REQUEST,
                actor=None,
                request=request,
                details={"email": email, "found": False},
            )

    @staticmethod
    def confirm_password_reset(
        uidb64: str,
        token: str,
        new_password: str,
        request: Optional[HttpRequest] = None,
    ) -> Any:
        try:
            uid = force_str(urlsafe_base64_decode(uidb64))
            user = User.objects.get(pk=uid, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            raise ValidationError({"token": "Invalid or expired reset token."})

        if not default_token_generator.check_token(user, token):
            raise ValidationError({"token": "Invalid or expired reset token."})

        validate_password(new_password, user=user)

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            record_audit_log(
                action=AuditAction.PASSWORD_RESET_CONFIRM,
                actor=user,
                request=request,
                details={"status": "success"},
            )
            from accounts.models import NotificationCategory
            from accounts.notifications import create_notification

            create_notification(
                recipient=user,
                category=NotificationCategory.ACCOUNT,
                title="Password reset completed",
                message="Your account password was reset successfully.",
                link="/profile",
            )

        return user

    @staticmethod
    def upgrade_user_role(
        user: Any,
        validated_data: dict[str, Any],
        request: Optional[HttpRequest] = None,
    ) -> Any:
        """
        Upgrades a basic PARTICIPANT user into an Organizer (CUSTOMER) or VENDOR account.
        """
        target_type = validated_data["target_user_type"]
        customer_data = validated_data.get("customer_profile")
        vendor_data = validated_data.get("vendor_profile")

        with transaction.atomic():
            locked_user = User.objects.select_for_update().get(pk=user.pk)
            if locked_user.user_type != UserType.PARTICIPANT:
                raise ValidationError(
                    {"target_user_type": "Only basic participant accounts can be upgraded via this endpoint."}
                )

            if target_type == UserType.CUSTOMER:
                cust_payload = dict(customer_data or {})
                host, created = CustomerProfile.objects.update_or_create(user=locked_user, defaults=cust_payload)
                if created:
                    grant_signup_credits(host)
                locked_user.user_type = UserType.CUSTOMER
                locked_user.role = RoleChoices.ORGANIZER
                locked_user.save(update_fields=["user_type", "role", "updated_at"])
            elif target_type == UserType.VENDOR:
                vend_payload = {key: value for key, value in (vendor_data or {}).items() if key not in ("category_ids", "business_category")}
                VendorProfile.objects.update_or_create(user=locked_user, defaults=vend_payload)
                locked_user.user_type = UserType.VENDOR
                locked_user.role = RoleChoices.ATTENDEE
                locked_user.save(update_fields=["user_type", "role", "updated_at"])
                locked_user.partner_categories.set(validated_data["partner_categories"])
            else:
                raise ValidationError({"target_user_type": "Invalid upgrade target role."})

            record_audit_log(
                action=AuditAction.PROFILE_UPDATE,
                actor=locked_user,
                request=request,
                details={
                    "event": "role_upgrade",
                    "from_user_type": UserType.PARTICIPANT,
                    "to_user_type": locked_user.user_type,
                    "role": locked_user.role,
                },
            )

        return locked_user
