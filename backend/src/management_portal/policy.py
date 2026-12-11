"""Access policy for superadmins and internal portal staff."""

from django.db.models import Q

from accounts.models import UserType


def is_portal_admin(user):
    return bool(
        user.is_authenticated
        and user.is_active
        and (user.is_superuser or user.is_portal_staff)
    )


def administrative_accounts():
    return Q(user_type__in=(UserType.ADMIN, UserType.ADMIN_STAFF)) | Q(is_superuser=True)


def can_manage_account(actor, target):
    return actor.is_superuser
