import logging
from datetime import timedelta
from enum import StrEnum
from typing import Any
from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import EmailMultiAlternatives, get_connection
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from accounts.models import AuditAction, AuditLog, Notification
from accounts.tokens import email_verification_token
from core.utils.images import convert_image_to_webp

logger = logging.getLogger(__name__)
User = get_user_model()


class VerificationEmailStatus(StrEnum):
    REQUESTED = "requested"
    SENT = "sent"
    ALREADY_VERIFIED = "already_verified"


class VerificationEmailDeliveryError(Exception):
    pass


def _send_templated_email(
    subject: str,
    recipient_email: str,
    text_template: str,
    html_template: str,
    context: dict[str, Any],
    *,
    timeout: int | None = None,
) -> int:
    """Renders plain-text and branded HTML templates and dispatches a multipart email."""
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@eventplatform.com")
    text_content = render_to_string(text_template, context)
    html_content = render_to_string(html_template, context)

    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_content,
        from_email=from_email,
        to=[recipient_email],
        connection=get_connection(timeout=timeout) if timeout is not None else None,
    )
    msg.attach_alternative(html_content, "text/html")
    return msg.send()


@shared_task(ignore_result=True, time_limit=55, soft_time_limit=45)
def send_pending_notification_emails() -> None:
    now = timezone.now()
    pending = Notification.objects.filter(email_next_attempt_at__lte=now)
    notifications = list(
        pending.select_related("recipient")
        .only("recipient__email", "recipient__is_active", "title", "message", "link")
        .order_by("email_next_attempt_at", "pk")[:25]
    )
    for notification in notifications:
        # Claim with a conditional update so overlapping workers cannot send the same email.
        # An interrupted worker leaves the notification eligible for retry after the lease.
        retry_at = timezone.now() + timedelta(minutes=5)
        if not pending.filter(pk=notification.pk).update(email_next_attempt_at=retry_at):
            continue
        claimed = Notification.objects.filter(pk=notification.pk, email_next_attempt_at=retry_at)
        recipient = notification.recipient
        if not recipient.is_active or not recipient.email:
            claimed.update(email_next_attempt_at=None)
            continue
        try:
            link = notification.link
            dashboard_link = f"{settings.FRONTEND_URL.rstrip('/')}{link}" if link.startswith("/") else ""
            sent = _send_templated_email(
                subject=" ".join(notification.title.splitlines()),
                recipient_email=recipient.email,
                text_template="accounts/emails/notification.txt",
                html_template="accounts/emails/notification.html",
                context={
                    "title": notification.title,
                    "message": notification.message,
                    "dashboard_link": dashboard_link,
                },
                timeout=settings.EMAIL_TIMEOUT or 10,
            )
            if sent != 1:
                raise RuntimeError("Email backend did not accept the notification email.")
        except SoftTimeLimitExceeded:
            raise
        except Exception:
            logger.exception("Failed to send notification email %s", notification.pk)
        else:
            claimed.update(email_next_attempt_at=None)


def deliver_verification_email(user_id: str, *, recipient: str | None = None) -> VerificationEmailStatus:
    with transaction.atomic():
        users = User.objects.select_for_update()
        if recipient is not None:
            users = users.filter(email=recipient)
        user = users.get(pk=user_id)
        if user.is_verified:
            return VerificationEmailStatus.ALREADY_VERIFIED

        uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
        token = email_verification_token.make_token(user)
        # Acquire the write lock before sending on SQLite too. Roll back the record if delivery fails.
        AuditLog.objects.create(
            actor=user,
            action=AuditAction.EMAIL_VERIFICATION_SENT,
            details={
                "status": VerificationEmailStatus.SENT.value,
                "email": user.email,
            },
        )

        frontend_url = settings.FRONTEND_URL.rstrip("/")
        context = {
            "display_name": user.first_name or user.username,
            "verification_link": f"{frontend_url}/verify-email?uid={uidb64}&token={token}",
            "expiry_hours": settings.PASSWORD_RESET_TIMEOUT // 3600,
        }

        try:
            sent = _send_templated_email(
                subject="Verify your email address - Event Manager",
                recipient_email=user.email,
                text_template="accounts/emails/verify_email.txt",
                html_template="accounts/emails/verify_email.html",
                context=context,
                timeout=settings.EMAIL_TIMEOUT if settings.EMAIL_TIMEOUT is not None else 10,
            )
        except Exception as exc:
            raise VerificationEmailDeliveryError("Could not send verification email.") from exc
        if sent != 1:
            raise VerificationEmailDeliveryError("Email backend did not accept the verification email.")

    logger.info("Verification email successfully dispatched for user %s.", user_id)
    return VerificationEmailStatus.SENT


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    rate_limit="100/m",
    time_limit=300,
    soft_time_limit=240,
)
def send_verification_email(self: Any, user_id: str) -> bool:
    """Send a verification email in the background while the account is unverified."""
    try:
        deliver_verification_email(user_id)
    except User.DoesNotExist:
        logger.warning("Verification email aborted: user %s does not exist.", user_id)
        return False
    except Exception as exc:
        logger.exception("Failed to send verification email for user %s: %s", user_id, exc)
        countdown = 2 ** self.request.retries * 30
        raise self.retry(exc=exc, countdown=countdown)
    return True


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    rate_limit="100/m",
    time_limit=300,
    soft_time_limit=240,
)
def send_password_reset_email(self: Any, user_id: str) -> bool:
    """
    Asynchronously sends a branded Event Manager password reset link matching the frontend /reset-password route.
    """
    try:
        user = User.objects.only("id", "email", "first_name", "username", "is_active", "password", "last_login").get(
            id=user_id,
            is_active=True,
        )
    except User.DoesNotExist:
        logger.warning("Password reset email aborted: active user %s does not exist.", user_id)
        return False

    try:
        uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)

        frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:3000").rstrip("/")
        reset_link = f"{frontend_url}/reset-password?uid={uidb64}&token={token}"

        context = {
            "display_name": user.first_name or user.username,
            "reset_link": reset_link,
            "expiry_hours": getattr(settings, "PASSWORD_RESET_TIMEOUT", 259200) // 3600,
        }

        _send_templated_email(
            subject="Reset your password - Event Manager",
            recipient_email=user.email,
            text_template="accounts/emails/password_reset.txt",
            html_template="accounts/emails/password_reset.html",
            context=context,
        )

        logger.info("Password reset email successfully dispatched for user %s (%s).", user_id, user.email)
        return True

    except Exception as exc:
        logger.exception("Failed to send password reset email for user %s: %s", user_id, exc)
        countdown = 2 ** self.request.retries * 30
        raise self.retry(exc=exc, countdown=countdown)


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    rate_limit="100/m",
    time_limit=300,
    soft_time_limit=240,
)
def process_user_avatar_to_webp(self: Any, user_id: str) -> bool:
    """
    Asynchronously converts a user's uploaded temporary avatar to WebP format.
    Idempotent: If the avatar is already .webp and not in temp, skips conversion.
    """
    try:
        user = User.objects.only("id", "avatar").get(id=user_id)
    except User.DoesNotExist:
        logger.warning("Avatar conversion aborted: user %s does not exist.", user_id)
        return False

    if not user.avatar or not user.avatar.name:
        logger.info("User %s has no avatar. Skipping conversion.", user_id)
        return True

    current_path = user.avatar.name.replace("\\", "/")
    # Idempotency check: If already converted to webp and outside temp folder
    if current_path.endswith(".webp") and not current_path.startswith("avatars/temp/"):
        logger.info("Avatar for user %s is already processed: %s", user_id, current_path)
        return True

    try:
        source_full_path = user.avatar.path
        output_dir_relative = f"avatars/{user_id}"
        new_relative_path = convert_image_to_webp(
            source_file_path=source_full_path,
            output_dir_relative=output_dir_relative,
            max_dimensions=(800, 800),
            quality=85,
            delete_source=True,
        )

        user.avatar.name = new_relative_path
        user.save(update_fields=["avatar"])
        logger.info("Successfully converted avatar to WebP for user %s: %s", user_id, new_relative_path)
        return True
    except FileNotFoundError:
        logger.warning("Source avatar file for user %s not found on disk.", user_id)
        return False
    except Exception as exc:
        logger.exception("Failed to convert avatar to WebP for user %s: %s", user_id, exc)
        countdown = 2 ** self.request.retries * 30
        raise self.retry(exc=exc, countdown=countdown)


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    rate_limit="100/m",
    time_limit=300,
    soft_time_limit=240,
)
def send_vendor_inquiry_notification(self: Any, inquiry_id: str) -> bool:
    """
    Asynchronously notifies a vendor when a new customer inquiry/quote request is received.
    """
    from accounts.models import VendorInquiry

    try:
        inquiry = (
            VendorInquiry.objects.select_related("vendor__user", "project")
            .only(
                "id",
                "sender_name",
                "sender_email",
                "sender_phone",
                "event_date",
                "estimated_guests",
                "estimated_budget",
                "vendor__business_name",
                "vendor__user__email",
                "project__project_name",
            )
            .get(id=inquiry_id)
        )
    except VendorInquiry.DoesNotExist:
        logger.warning("Inquiry notification aborted: inquiry %s does not exist.", inquiry_id)
        return False

    vendor_user = inquiry.vendor.user
    if not vendor_user or not vendor_user.email:
        logger.warning("Vendor %s has no user email for inquiry notification.", inquiry.vendor_id)
        return False

    try:
        subject = f"New Inquiry Received: {inquiry.sender_name} for {inquiry.vendor.business_name}"
        project_title = inquiry.project.project_name if inquiry.project else None
        frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:3000").rstrip("/")
        dashboard_link = f"{frontend_url}/inquiries?inquiry={inquiry.id}"

        context = {
            "business_name": inquiry.vendor.business_name,
            "sender_name": inquiry.sender_name,
            "sender_email": inquiry.sender_email,
            "sender_phone": inquiry.sender_phone,
            "event_date": inquiry.event_date.strftime("%B %d, %Y") if inquiry.event_date else None,
            "estimated_guests": inquiry.estimated_guests,
            "estimated_budget": inquiry.estimated_budget,
            "project_name": project_title,
            "dashboard_link": dashboard_link,
        }

        _send_templated_email(
            subject=subject,
            recipient_email=vendor_user.email,
            text_template="accounts/emails/vendor_inquiry.txt",
            html_template="accounts/emails/vendor_inquiry.html",
            context=context,
        )
        logger.info("Successfully sent inquiry notification for inquiry %s to %s", inquiry_id, vendor_user.email)
        return True
    except Exception as exc:
        logger.exception("Failed to send vendor inquiry email for inquiry %s: %s", inquiry_id, exc)
        countdown = 2 ** self.request.retries * 30
        raise self.retry(exc=exc, countdown=countdown)



