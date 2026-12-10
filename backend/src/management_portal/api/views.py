from django.contrib.auth.forms import PasswordChangeForm, SetPasswordForm
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import AuditLog
from management_portal.forms import PortalAuthenticationForm
from management_portal.policy import can_manage_account
from management_portal.resources import RESOURCES
from management_portal.services import display_value, get_record, get_resource, record_account, save_record, set_status
from .permissions import IsPortalAdministrator
from .serializers import editor_data, row_data, session_data


class PortalAPIView(APIView):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsPortalAdministrator]
    parser_classes = [JSONParser]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.method in ("POST", "PATCH") and not isinstance(request.data, dict):
            raise ValidationError({"detail": "Provide a JSON object."})

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class LoginView(PortalAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        form = PortalAuthenticationForm(data={"username": request.data.get("username", ""), "password": request.data.get("password", "")})
        if not form.is_valid():
            raise ValidationError({"errors": dict(form.errors)})
        user = form.get_user()
        refresh = RefreshToken.for_user(user)
        refresh["user_type"] = user.user_type
        refresh["role"] = user.role
        AuditLog.objects.create(actor=user, action="LOGIN_SUCCESS", details={"source": "management_portal"})
        return Response({"user": session_data(user), "tokens": {"access": str(refresh.access_token), "refresh": str(refresh)}})


class SessionView(PortalAPIView):
    def get(self, request):
        return Response({"user": session_data(request.user)})


class LogoutView(PortalAPIView):
    def post(self, request):
        token = request.data.get("refresh")
        if token:
            try:
                refresh = RefreshToken(token)
                if str(refresh["user_id"]) != str(request.user.pk):
                    raise PermissionDenied("Token does not belong to this account.")
                refresh.blacklist()
            except TokenError:
                pass
        AuditLog.objects.create(actor=request.user, action="LOGOUT", details={"source": "management_portal"})
        return Response({"message": "Signed out."})


class DashboardView(PortalAPIView):
    def get(self, request):
        counts = [{"resource": r.key, "title": r.title, "count": r.queryset().count()} for r in RESOURCES.values()]
        recent = {}
        for key in ("customers", "vendors"):
            resource = RESOURCES[key]
            recent[key] = [{"id": str(obj.pk), "name": obj.user.get_full_name() or obj.user.username if key == "customers" else obj.business_name,
                            "email": obj.user.email, "is_active": obj.user.is_active}
                           for obj in resource.queryset().order_by("-created_at")[:6]]
        return Response({"counts": counts, "recent": recent})


class ResourceListView(PortalAPIView):
    def get(self, request, key):
        resource = get_resource(key)
        qs = resource.queryset()
        query = request.query_params.get("q", "").strip()[:200]
        if query:
            match = Q()
            for field in resource.search:
                match |= Q(**{field + "__icontains": query})
            qs = qs.filter(match)
        value = request.query_params.get("filter", "")
        filters = []
        if key == "users":
            filters = [("admin", "Admins"), ("superuser", "Superusers"), ("staff", "Admin staff")]
            if value == "superuser":
                qs = qs.filter(is_superuser=True)
            elif value == "admin":
                qs = qs.filter(Q(user_type="ADMIN") | Q(role="ADMIN"), is_superuser=False)
            elif value == "staff":
                qs = qs.filter(is_staff=True, is_superuser=False).exclude(Q(user_type="ADMIN") | Q(role="ADMIN"))
        elif resource.filter_field:
            filters = list(resource.model._meta.get_field(resource.filter_field).choices)
            if value in dict(filters):
                qs = qs.filter(**{resource.filter_field: value})
        active = request.query_params.get("active")
        if active in ("true", "false"):
            qs = qs.filter(**{("is_active" if key == "users" else "user__is_active"): active == "true"})
        page = Paginator(qs.order_by("-created_at", "-pk"), 20).get_page(request.query_params.get("page"))
        return Response({"resource": key, "title": resource.title, "singular": resource.singular,
                         "headers": [label for name, label in resource.columns],
                         "rows": [row_data(request.user, resource, obj) for obj in page],
                         "filters": [{"value": str(value), "label": str(label)} for value, label in filters],
                         "page": page.number, "pages": page.paginator.num_pages, "total": page.paginator.count})

    def post(self, request, key):
        resource = get_resource(key)
        obj = save_record(request.user, resource, None, request.data)
        return Response(editor_data(request.user, resource, obj), status=201)


class ResourceSchemaView(PortalAPIView):
    def get(self, request, key):
        return Response(editor_data(request.user, get_resource(key)))


class ResourceDetailView(PortalAPIView):
    def get(self, request, key, pk):
        resource, obj = get_record(key, pk)
        return Response(editor_data(request.user, resource, obj))

    def patch(self, request, key, pk):
        resource, obj = get_record(key, pk)
        obj = save_record(request.user, resource, obj, request.data)
        return Response(editor_data(request.user, resource, obj))


class ResourceStatusView(PortalAPIView):
    def post(self, request, key, pk):
        obj = set_status(request.user, key, pk, request.data.get("is_active"))
        return Response(editor_data(request.user, get_resource(key), obj))


class PasswordView(PortalAPIView):
    def post(self, request, key=None, pk=None):
        resource, obj = get_record(key, pk) if key else (None, None)
        target = record_account(resource, obj) if obj else request.user
        own = target.pk == request.user.pk
        if not own and not can_manage_account(request.user, target):
            raise PermissionDenied("Only superusers can reset privileged account passwords.")
        form = (PasswordChangeForm if own else SetPasswordForm)(target, data=request.data)
        if not form.is_valid():
            raise ValidationError({"errors": dict(form.errors)})
        with transaction.atomic():
            form.save()
            AuditLog.objects.create(actor=request.user, action="PASSWORD_CHANGE", details={"source": "management_portal", "target_user_id": str(target.pk)})
        return Response({"message": "Password changed successfully."})
