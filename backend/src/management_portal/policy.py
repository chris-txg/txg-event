"""Portal access policy. Future administrative staff roles can be added here."""

from django.db.models import Q


def is_portal_admin(user):
    return bool(
        user.is_authenticated
        and user.is_active
        and (user.is_superuser or user.user_type == "ADMIN")
    )


def administrative_accounts():
    return Q(user_type="ADMIN") | Q(role="ADMIN") | Q(is_superuser=True) | Q(is_staff=True)


def can_manage_account(actor, target):
    # Django staff access and superuser accounts remain controlled by superusers.
    return actor.is_superuser or not (target.is_superuser or target.is_staff)
