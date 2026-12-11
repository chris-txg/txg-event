from rest_framework.permissions import BasePermission
from management_portal.policy import is_portal_admin


class IsPortalAdministrator(BasePermission):
    message = "Only superadmins and admin staff can access this portal."

    def has_permission(self, request, view):
        return is_portal_admin(request.user)


class IsPortalSuperuser(IsPortalAdministrator):
    message = "Only superadmins can manage Marketplace Setup."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.is_superuser
