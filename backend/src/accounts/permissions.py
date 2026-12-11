from typing import Any
from rest_framework import permissions
from rest_framework.request import Request
from rest_framework.views import APIView

from accounts.models import UserType


class IsNotParticipant(permissions.BasePermission):
    """
    Restricts basic survey-participant accounts to public/participation and
    profile endpoints until they upgrade to an Organizer (CUSTOMER) or Vendor account.
    """

    message = (
        "Your account is currently a basic participant account. "
        "Upgrade to an Event Organizer or Vendor account via /api/auth/me/upgrade-role/ to use this feature."
    )

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.is_portal_staff:
            return False
        if user.is_staff or user.is_superuser:
            return True
        return getattr(user, "user_type", None) != UserType.PARTICIPANT
