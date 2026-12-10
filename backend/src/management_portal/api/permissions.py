from rest_framework.permissions import BasePermission
from management_portal.policy import is_portal_admin


class IsPortalAdministrator(BasePermission):
    message = "Only administrators and superusers can access this portal."

    def has_permission(self, request, view):
        return is_portal_admin(request.user)
