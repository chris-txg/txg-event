from django.http import JsonResponse
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from .subscriptions import AUDIENCES, is_valid_subscription, open_subscriptions


WORKSPACE_ROUTE_PREFIXES = ("project_", "vendor_assignment", "vendor_inquir", "survey_", "question_", "choice_")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def is_workspace_request(request):
    match = request.resolver_match
    name = match.url_name if match and not match.namespace else None
    if not name or request.method == "OPTIONS":
        return False
    if name == "auth_me":
        return request.method not in SAFE_METHODS
    if name == "survey_list_create" and request.method in SAFE_METHODS:
        return request.GET.get("mine", "").lower() in ("true", "1")
    if name == "survey_pricing_options":
        return False
    return name in ("auth_customer_profile", "auth_vendor_profile", "auth_event_manager_profile") or name.startswith(WORKSPACE_ROUTE_PREFIXES)


class PartnerSubscriptionMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_view(self, request, view_func, view_args, view_kwargs):
        if not is_workspace_request(request):
            return None

        authenticator = JWTAuthentication()
        if authenticator.get_header(request) is not None:
            try:
                credentials = authenticator.authenticate(request)
            except AuthenticationFailed:
                # DRF supplies the usual invalid-token response for the endpoint.
                return None
            if credentials is None:
                return None
            user, _ = credentials
        else:
            user = request.user

        if not user.is_authenticated or user.is_superuser:
            return None
        if user.is_portal_staff:
            return JsonResponse(
                {"detail": "Use the admin portal with this account.", "code": "admin_portal_required"},
                status=403,
                headers={"Cache-Control": "private, no-store"},
            )
        if user.user_type not in AUDIENCES:
            return None
        if any(is_valid_subscription(subscription) for subscription in open_subscriptions(user)):
            return None

        return JsonResponse(
            {"detail": "Activate a plan to access your partner workspace.", "code": "active_subscription_required"},
            status=403,
            headers={"Cache-Control": "private, no-store"},
        )
