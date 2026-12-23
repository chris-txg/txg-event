from django.contrib.auth.forms import PasswordChangeForm, SetPasswordForm
from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import AuditLog
from accounts.services import AccountSignInError

from .api.identifiers import portal_id_lookup
from .api.billing import billing_detail, billing_list, reports
from .api.operations import operations_detail, operations_list
from .api.permissions import IsPortalAdministrator, IsPortalSuperuser
from .api.survey_settings import settings_detail, settings_form, settings_list, settings_save
from .api.serializers import (
    HostPricingSerializer,
    PartnerCategorySerializer,
    PartnerPlanSerializer,
    editor_data,
    row_data,
    session_data,
)
from .forms import PortalAuthenticationForm
from .models import HostPricing, PartnerCategory, PartnerPlan
from .policy import can_manage_account
from .services import (
    dashboard_summary,
    delete_partner_plan,
    get_record,
    get_resource,
    list_records,
    record_account,
    save_record,
    set_status,
)


class PortalAPIView(APIView):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsPortalAdministrator]
    parser_classes = [JSONParser]
    requires_account_edit_access = False

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if (key := kwargs.get("key")) and not request.user.is_superuser:
            can_view = request.method in ("GET", "HEAD", "OPTIONS") and not self.requires_account_edit_access
            if not can_view or (key == "users" and kwargs.get("pk") != request.user.pk):
                raise PermissionDenied("This action requires superadmin access.")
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
        try:
            valid = form.is_valid()
        except AccountSignInError as error:
            return Response({"detail": str(error), "code": error.code}, status=status.HTTP_400_BAD_REQUEST)
        if not valid:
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
        return Response(dashboard_summary(request.user, request.query_params))


class OperationsView(PortalAPIView):
    def get(self, request, key, pk=None):
        if key == "activity-logs" and not request.user.is_superuser:
            raise PermissionDenied("This action requires superadmin access.")
        if pk is not None:
            return Response(operations_detail(request, key, pk))
        return Response(operations_list(request, key))


class BillingView(PortalAPIView):
    def get(self, request, pk=None):
        if not request.user.is_superuser:
            raise PermissionDenied("This action requires superadmin access.")
        if pk is not None:
            kind = request.query_params.get("kind", "survey-payments")
            return Response(billing_detail(request, kind, pk))
        return Response(billing_list(request))


class ReportsView(PortalAPIView):
    def get(self, request):
        return Response(reports(request))


class SurveySettingsView(PortalAPIView):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not request.user.is_superuser:
            raise PermissionDenied("This action requires superadmin access.")

    def get(self, request, key, pk=None):
        if pk is not None:
            return Response(settings_detail(request, key, pk))
        return Response(settings_list(request, key))

    def post(self, request, key):
        return Response(settings_save(request, key), status=201)

    def patch(self, request, key, pk):
        return Response(settings_save(request, key, pk))


class SurveySettingsSchemaView(SurveySettingsView):
    http_method_names = ["get", "head", "options"]

    def get(self, request, key, pk=None):
        return Response(settings_form(request, key, pk))


class ResourceListView(PortalAPIView):
    def get(self, request, key):
        resource = get_resource(key)
        page, filters = list_records(resource, request.query_params)
        return Response({"resource": key, "title": resource.title, "singular": resource.singular,
                         "can_create": request.user.is_superuser,
                         "headers": [label for name, label in resource.columns],
                         "rows": [row_data(request.user, resource, obj) for obj in page],
                         "filters": [{"value": str(value), "label": str(label)} for value, label in filters],
                         "page": page.number, "pages": page.paginator.num_pages, "total": page.paginator.count})

    def post(self, request, key):
        resource = get_resource(key)
        obj = save_record(request.user, resource, None, request.data)
        return Response(editor_data(request.user, resource, obj), status=201)


class ResourceSchemaView(PortalAPIView):
    requires_account_edit_access = True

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
    @extend_schema(
        tags=["Admin Portal"],
        summary="Set account status",
        description="Superadmins can activate verified accounts or deactivate accounts. Accounts pending email verification cannot be activated.",
        request={"application/json": {
            "type": "object",
            "required": ["is_active"],
            "properties": {"is_active": {"type": "boolean"}},
        }},
        responses={
            200: OpenApiResponse(description="Updated record with the current account status."),
            400: OpenApiResponse(description="Invalid status or email verification required."),
            403: OpenApiResponse(description="Account status change is forbidden."),
            404: OpenApiResponse(description="Account record not found."),
        },
    )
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


class MarketplaceSettingsView(PortalAPIView):
    permission_classes = [IsPortalSuperuser]

    def get(self, request):
        return Response({
            "host_pricing": HostPricingSerializer(HostPricing.get_current()).data,
            "partner_plans": PartnerPlanSerializer(PartnerPlan.objects.all(), many=True).data,
            "categories": PartnerCategorySerializer(PartnerCategory.objects.all(), many=True).data,
        })


class HostPricingView(PortalAPIView):
    permission_classes = [IsPortalSuperuser]

    def patch(self, request):
        serializer = HostPricingSerializer(HostPricing.get_current(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class MarketplaceSettingsItemView(PortalAPIView):
    permission_classes = [IsPortalSuperuser]
    serializer_class = None

    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def patch(self, request, pk):
        record = get_object_or_404(self.serializer_class.Meta.model, **portal_id_lookup(pk))
        serializer = self.serializer_class(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class PartnerPlanDetailView(MarketplaceSettingsItemView):
    serializer_class = PartnerPlanSerializer
    http_method_names = ["patch", "delete", "options"]

    def delete(self, request, pk):
        conflict = {"detail": "This plan is in use. Deactivate it to stop offering it to new partners."}
        if not delete_partner_plan(pk):
            return Response(conflict, status=status.HTTP_409_CONFLICT)
        return Response({"message": "Plan deleted."})
