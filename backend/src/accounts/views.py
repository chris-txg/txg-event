import logging
from typing import Any
from uuid import UUID
from django.db import OperationalError, transaction
from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.inquiry_realtime import notify_inquiry_changed
from accounts.models import (
    AuditAction,
    AuditLog,
    CustomerProfile,
    InquiryStatus,
    Notification,
    NotificationCategory,
    QuotationStatus,
    UserType,
    VendorInquiry,
    VendorInquiryReply,
    VendorProfile,
)
from accounts.notifications import INQUIRY_NOTIFICATION_MESSAGE, create_notification
from accounts.partner_categories import CATEGORY_AUDIENCES
from accounts.permissions import IsNotParticipant
from accounts.serializers import (
    AuditLogSerializer,
    ChangePasswordSerializer,
    CustomerProfileSerializer,
    EventManagerDirectorySerializer,
    LoginSerializer,
    LogoutSerializer,
    NotificationSerializer,
    ParticipantRegisterSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    ResendVerificationEmailSerializer,
    RoleUpgradeSerializer,
    UserProfileSerializer,
    UserSummarySerializer,
    VendorDirectorySerializer,
    VendorInquiryCreateSerializer,
    VendorInquiryQuotationActionSerializer,
    VendorInquiryReplyCreateSerializer,
    VendorInquiryReplySerializer,
    VendorInquirySerializer,
    VendorInquiryUpdateSerializer,
    VendorProfileSerializer,
    VendorPublicDetailSerializer,
    VerifyEmailSerializer,
)
from accounts.services import AccountSignInError, AuthService, record_audit_log
from accounts.tasks import VerificationEmailDeliveryError, VerificationEmailStatus, send_vendor_inquiry_notification
from management_portal.models import PartnerCategory
from management_portal.subscriptions import ensure_partner_free_plan

logger = logging.getLogger(__name__)


def _issue_auth_tokens(user: Any) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    refresh["user_type"] = user.user_type
    refresh["role"] = user.role
    refresh["username"] = user.username
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


class RegisterView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["Authentication"],
        summary="Register a new user account",
        request=RegisterSerializer,
        responses={
            status.HTTP_201_CREATED: OpenApiResponse(
                description="Pending account registered. Email verification is required before sign-in."
            ),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Validation error."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = RegisterSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        return Response(
            {
                "message": "Check your inbox to verify your email and activate your account.",
                "user": UserSummarySerializer(user, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ParticipantRegisterView(APIView):
    """
    Lightweight registration endpoint for survey participants / basic users
    who do not onboard as Event Organizers or Vendors initially.
    """

    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Authentication"],
        summary="Register a basic participant account (for authenticated survey participation)",
        request=ParticipantRegisterSerializer,
        responses={
            status.HTTP_201_CREATED: OpenApiResponse(
                description="Pending participant account created. Email verification is required before sign-in."
            ),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Validation error."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = ParticipantRegisterSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        return Response(
            {
                "message": "Check your inbox to verify your email and activate your account.",
                "user": UserSummarySerializer(user, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Authentication"],
        summary="Authenticate and receive JWT tokens",
        request=LoginSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Authentication successful."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid credentials, inactive account, or email verification required."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = LoginSerializer(data=request.data, context={"request": request})
        try:
            serializer.is_valid(raise_exception=True)
        except AccountSignInError as error:
            return Response({"detail": str(error), "code": error.code}, status=status.HTTP_400_BAD_REQUEST)

        from django.contrib.auth import get_user_model

        user = (
            get_user_model()
            .objects.select_related("customer_profile", "vendor_profile")
            .prefetch_related("partner_categories")
            .get(pk=serializer.validated_data["user"].pk)
        )
        ensure_partner_free_plan(user)
        return Response(
            {
                "message": "Login successful.",
                "user": UserProfileSerializer(user, context={"request": request}).data,
                "tokens": {
                    "access": serializer.validated_data["access"],
                    "refresh": serializer.validated_data["refresh"],
                },
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Authentication"],
        summary="Logout and blacklist refresh token",
        request=LogoutSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Logged out and token blacklisted."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid token."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        record_audit_log(
            action=AuditAction.LOGOUT,
            actor=request.user,
            request=request,
            details={"status": "success"},
        )

        return Response({"message": "Successfully logged out."}, status=status.HTTP_200_OK)


class CurrentUserProfileView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    serializer_class = UserProfileSerializer

    @extend_schema(
        tags=["Accounts"],
        summary="Get current user profile",
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Accounts"],
        summary="Update current user profile",
    )
    def patch(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().patch(request, *args, **kwargs)

    def get_object(self) -> Any:
        from django.contrib.auth import get_user_model
        return get_user_model().objects.select_related("customer_profile", "vendor_profile").prefetch_related("partner_categories").get(pk=self.request.user.pk)

    def perform_update(self, serializer: UserProfileSerializer) -> None:
        user = serializer.save()
        record_audit_log(
            action=AuditAction.PROFILE_UPDATE,
            actor=user,
            request=self.request,
            details={"updated_fields": list(serializer.validated_data.keys())},
        )


class CustomerProfileDetailView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, IsNotParticipant]
    serializer_class = CustomerProfileSerializer

    @extend_schema(
        tags=["Accounts"],
        summary="Retrieve or update Event Host profile and optional billing details",
    )
    def get_object(self) -> Any:
        profile, _ = CustomerProfile.objects.get_or_create(user=self.request.user)
        return profile


class VendorProfileDetailView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, IsNotParticipant]
    serializer_class = VendorProfileSerializer
    account_type = UserType.VENDOR

    @extend_schema(
        tags=["Accounts"],
        summary="Retrieve or update vendor business profile",
    )
    def get_object(self) -> Any:
        if self.request.user.user_type != self.account_type:
            self.permission_denied(self.request, message=f"Only {self.account_type.label} accounts can access this profile.")
        partner_type = "EVENT_MANAGER" if self.account_type == UserType.EVENT_MANAGER else "SERVICE_PROVIDER"
        profile, _ = VendorProfile.objects.get_or_create(user=self.request.user, defaults={"partner_type": partner_type})
        return profile


class EventManagerProfileDetailView(VendorProfileDetailView):
    account_type = UserType.EVENT_MANAGER


class RoleUpgradeView(APIView):
    """
    Allows an authenticated basic PARTICIPANT user to upgrade their account later
    into either an Event Organizer (CUSTOMER) or a Service Vendor (VENDOR).
    """

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Accounts"],
        summary="Upgrade a basic participant account to Event Organizer or Vendor",
        request=RoleUpgradeSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Account role upgraded successfully. Returns updated profile and fresh JWT tokens."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid upgrade payload or account already upgraded."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = RoleUpgradeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        try:
            user = AuthService.upgrade_user_role(
                user=request.user,
                validated_data=serializer.validated_data,
                request=request,
            )
        except DjangoValidationError as exc:
            detail = exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages)
            return Response(detail, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "message": f"Account successfully upgraded to {user.get_user_type_display()}.",
                "user": UserProfileSerializer(user, context={"request": request}).data,
                "tokens": _issue_auth_tokens(user),
            },
            status=status.HTTP_200_OK,
        )


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Authentication"],
        summary="Change user password",
        request=ChangePasswordSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Password changed successfully."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid password details."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            AuthService.change_password(
                user=request.user,
                old_password=serializer.validated_data["old_password"],
                new_password=serializer.validated_data["new_password"],
                request=request,
            )
        except DjangoValidationError as exc:
            return Response(exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages), status=status.HTTP_400_BAD_REQUEST)

        return Response({"message": "Password updated successfully."}, status=status.HTTP_200_OK)


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Authentication"],
        summary="Request a password reset link",
        request=PasswordResetRequestSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(
                description="Generic confirmation response to avoid account enumeration."
            ),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        AuthService.request_password_reset(
            email=serializer.validated_data["email"],
            request=request,
        )

        return Response(
            {"message": "If an account with this email exists, a password reset link has been dispatched."},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Authentication"],
        summary="Confirm password reset with token",
        request=PasswordResetConfirmSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Password reset successful."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid token or password requirements."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            AuthService.confirm_password_reset(
                uidb64=serializer.validated_data["uid"],
                token=serializer.validated_data["token"],
                new_password=serializer.validated_data["new_password"],
                request=request,
            )
        except DjangoValidationError as exc:
            return Response(exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages), status=status.HTTP_400_BAD_REQUEST)

        return Response({"message": "Password has been successfully reset. You can now login."}, status=status.HTTP_200_OK)


class VerifyEmailView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def _verify(self, uid: str, token: str, request: Request) -> Response:
        try:
            user, already_verified = AuthService.verify_email(uidb64=uid, token=token, request=request)
        except DjangoValidationError as exc:
            return Response(exc.message_dict, status=status.HTTP_400_BAD_REQUEST)

        heading = "Your email is already verified." if already_verified else "Email verified."
        next_step = "You can sign in." if user.is_active else "Contact your administrator to enable sign-in."
        return Response({
            "status": "already_verified" if already_verified else "verified",
            "message": f"{heading} {next_step}",
        })

    @extend_schema(
        tags=["Authentication"],
        summary="Verify email address with token (POST)",
        request=VerifyEmailSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Email verified successfully."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid or expired verification token."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        return self._verify(serializer.validated_data["uid"], serializer.validated_data["token"], request)

    @extend_schema(
        tags=["Authentication"],
        summary="Verify email address with token via link (GET)",
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Email verified successfully."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid or expired verification token."),
        },
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        uid = request.query_params.get("uid")
        token = request.query_params.get("token")

        if not uid or not token:
            return Response({"detail": "Missing uid or token query parameters."}, status=status.HTTP_400_BAD_REQUEST)

        return self._verify(uid, token, request)


class ResendVerificationEmailView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        tags=["Authentication"],
        summary="Resend email verification link",
        request=ResendVerificationEmailSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Verification email status, or a generic acknowledgment without credentials."),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid email address or password."),
            status.HTTP_503_SERVICE_UNAVAILABLE: OpenApiResponse(description="Verification email delivery failed."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = ResendVerificationEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            result = AuthService.resend_verification_email(request=request, **serializer.validated_data)
        except DjangoValidationError as exc:
            return Response({"detail": exc.message_dict["detail"][0]}, status=status.HTTP_400_BAD_REQUEST)
        except (VerificationEmailDeliveryError, OperationalError):
            logger.exception("Unable to send a verification email.")
            return Response(
                {"detail": "Unable to send a verification email right now. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        messages = {
            VerificationEmailStatus.REQUESTED: "If your account needs verification, check your inbox for a verification link.",
            VerificationEmailStatus.SENT: "Verification email sent. Check your inbox and spam folder.",
            VerificationEmailStatus.ALREADY_VERIFIED: "Your email is already verified.",
        }
        return Response({"status": result.value, "message": messages[result]})


class AuditLogListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.none()

    @extend_schema(
        tags=["Audit & Compliance"],
        summary="List user audit logs (or all logs for staff)",
    )
    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return AuditLog.objects.none()

        # Optimized lean query per GEMINI.md rules: select_related and only necessary fields
        qs = AuditLog.objects.select_related("actor")
        if not self.request.user.is_staff:
            qs = qs.filter(actor=self.request.user)
        return qs.only(
            "id",
            "action",
            "ip_address",
            "user_agent",
            "correlation_id",
            "details",
            "timestamp",
            "actor__id",
            "actor__username",
        )


def _filter_directory_category(queryset, category, user_type):
    value = category.strip()
    try:
        matching = Q(user__partner_categories__pk=UUID(value))
    except ValueError:
        matching = (
            Q(user__partner_categories__legacy_vendor_code__iexact=value)
            | Q(user__partner_categories__name__iexact=value)
        )
    return queryset.filter(
        matching,
        user__partner_categories__is_active=True,
        **{f"user__partner_categories__{CATEGORY_AUDIENCES[user_type]}": True},
    ).distinct()


class VendorDirectoryListView(generics.ListAPIView):
    """
    Public directory of vendors with query parameter filtering:
    - ?category=<PartnerCategory UUID>
    - ?city=Chennai
    - ?state=Tamil Nadu
    - ?is_verified=true
    - ?min_years=2
    - ?search=delight (searches business name, description, city)
    - ?ordering=-years_in_business / business_name / -created_at
    """
    permission_classes = [AllowAny]
    serializer_class = VendorDirectorySerializer

    @extend_schema(
        tags=["Vendors Directory"],
        summary="Browse and filter public vendor directory",
        parameters=[
            OpenApiParameter("category", str, description="Filter by a service category UUID"),
            OpenApiParameter("city", str, description="Filter by city (case-insensitive contains)"),
            OpenApiParameter("state", str, description="Filter by state (case-insensitive contains)"),
            OpenApiParameter("is_verified", bool, description="Filter by verified vendor status"),
            OpenApiParameter("min_years", int, description="Filter vendors with at least N years in business"),
            OpenApiParameter("search", str, description="Search term for name, description, or city"),
            OpenApiParameter("ordering", str, description="Ordering: -years_in_business, business_name, -created_at"),
        ],
    )
    def get_queryset(self) -> Any:
        qs = VendorProfile.objects.filter(
            user__user_type=UserType.VENDOR,
            user__is_active=True,
        ).select_related("user").prefetch_related("user__partner_categories")

        category = self.request.query_params.get("category")
        if category:
            qs = _filter_directory_category(qs, category, UserType.VENDOR)

        city = self.request.query_params.get("city")
        if city:
            qs = qs.filter(city__icontains=city.strip())

        state = self.request.query_params.get("state")
        if state:
            qs = qs.filter(state__icontains=state.strip())

        is_verified = self.request.query_params.get("is_verified")
        if is_verified is not None:
            if is_verified.lower() in ["true", "1"]:
                qs = qs.filter(is_verified_vendor=True)
            elif is_verified.lower() in ["false", "0"]:
                qs = qs.filter(is_verified_vendor=False)

        min_years = self.request.query_params.get("min_years")
        if min_years:
            try:
                qs = qs.filter(years_in_business__gte=int(min_years))
            except ValueError:
                pass

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(business_name__icontains=search)
                | Q(description__icontains=search)
                | Q(city__icontains=search)
            )

        ordering = self.request.query_params.get("ordering")
        allowed_orderings = ["years_in_business", "-years_in_business", "business_name", "-business_name", "created_at", "-created_at"]
        if ordering in allowed_orderings:
            qs = qs.order_by(ordering, "id")
        else:
            qs = qs.order_by("-is_verified_vendor", "-years_in_business", "-created_at", "id")

        return qs


class EventManagerDirectoryListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = EventManagerDirectorySerializer

    @extend_schema(
        tags=["Vendors Directory"],
        summary="Browse public event manager profiles",
        parameters=[
            OpenApiParameter("category", str, description="Filter by an event manager category UUID"),
            OpenApiParameter("city", str, description="Filter by city (case-insensitive contains)"),
            OpenApiParameter("search", str, description="Search term for business name or city"),
        ],
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)

    def get_queryset(self) -> Any:
        qs = VendorProfile.objects.filter(
            user__user_type=UserType.EVENT_MANAGER, user__is_active=True,
        ).select_related("user").prefetch_related(
            Prefetch(
                "user__partner_categories",
                queryset=PartnerCategory.objects.filter(is_active=True, for_event_managers=True),
                to_attr="marketplace_categories",
            )
        )

        category = self.request.query_params.get("category", "").strip()
        if category:
            qs = _filter_directory_category(qs, category, UserType.EVENT_MANAGER)

        city = self.request.query_params.get("city", "").strip()
        if city:
            qs = qs.filter(city__icontains=city)

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(Q(business_name__icontains=search) | Q(city__icontains=search) | Q(description__icontains=search))

        return qs.order_by("business_name", "id")


class VendorPublicDetailView(generics.RetrieveAPIView):
    """
    Public profile of a single vendor by UUID.
    """
    permission_classes = [AllowAny]
    serializer_class = VendorPublicDetailSerializer
    lookup_field = "id"
    lookup_url_kwarg = "id"
    queryset = VendorProfile.objects.filter(
        user__user_type__in=[UserType.VENDOR, UserType.EVENT_MANAGER],
        user__is_active=True,
    ).select_related("user").prefetch_related("user__partner_categories")

    @extend_schema(
        tags=["Vendors Directory"],
        summary="Retrieve public vendor profile by ID",
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)


class VendorInquiryCreateView(APIView):
    """
    Submit an inquiry or request a quote from a vendor.
    Asynchronously notifies the vendor via Celery.
    """
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Vendors Inquiries"],
        summary="Send inquiry / quote request to a vendor",
        request=VendorInquiryCreateSerializer,
        responses={
            status.HTTP_201_CREATED: VendorInquirySerializer,
            status.HTTP_404_NOT_FOUND: OpenApiResponse(description="Vendor not found."),
        },
    )
    def post(self, request: Request, id: Any) -> Response:
        if not request.user.is_authenticated:
            return Response(
                {"detail": "You must sign in and have an accepted project request before sending an inquiry."},
                status=status.HTTP_403_FORBIDDEN,
            )

        vendor = get_object_or_404(
            VendorProfile.objects.select_related("user"),
            id=id,
            user__user_type__in=[UserType.VENDOR, UserType.EVENT_MANAGER],
            user__is_active=True,
        )

        serializer = VendorInquiryCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        from projects.models import EventProject, EventVendor

        accepted_assignments = EventVendor.objects.filter(
            project__owner=request.user,
            partner_id=vendor.user_id,
            status__in=(EventVendor.BookingStatus.CONFIRMED, EventVendor.BookingStatus.COMPLETED),
        ).exclude(project__status=EventProject.Status.DRAFT)

        project_id = data.get("project_id")
        project = None
        if project_id:
            project = EventProject.objects.filter(id=project_id, owner=request.user).first()
            if project is None:
                return Response(
                    {"project_id": ["Event project not found."]},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if project.status == EventProject.Status.DRAFT:
                return Response(
                    {"project_id": ["Vendors cannot be contacted while the event project is in draft state."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not accepted_assignments.filter(project_id=project.id).exists():
                return Response(
                    {"detail": "You can only send an inquiry after the vendor accepts your project request for this event."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        elif not accepted_assignments.exists():
            return Response(
                {"detail": "You can only send an inquiry after the vendor accepts a project request from you."},
                status=status.HTTP_403_FORBIDDEN,
            )

        sender = request.user if request.user.is_authenticated else None

        with transaction.atomic():
            inquiry = VendorInquiry.objects.create(
                vendor=vendor,
                sender=sender,
                project=project,
                sender_name=data["sender_name"],
                sender_email=data["sender_email"],
                sender_phone=data["sender_phone"],
                event_date=data.get("event_date"),
                estimated_guests=data.get("estimated_guests"),
                estimated_budget=data.get("estimated_budget", ""),
                message=data["message"],
                status=InquiryStatus.NEW,
            )
            notify_inquiry_changed(inquiry)
            transaction.on_commit(lambda: send_vendor_inquiry_notification.delay(str(inquiry.id)))
            create_notification(
                recipient=vendor.user,
                category=NotificationCategory.CHAT,
                title=f"New inquiry from {inquiry.sender_name}",
                message=INQUIRY_NOTIFICATION_MESSAGE,
                link=f"/inquiries?inquiry={inquiry.id}",
                metadata={"inquiry_id": str(inquiry.id)},
            )

        output_serializer = VendorInquirySerializer(inquiry, context={"request": request})
        return Response(output_serializer.data, status=status.HTTP_201_CREATED)


def _preload_host_project_allocations(inquiries: list[VendorInquiry], user: Any) -> dict[Any, list[tuple[Any, Any]]]:
    """
    Preloads agreed vendor budgets for all projects owned by `user` across the
    current page of inquiries in a single query to avoid N+1 queries.
    Returns an empty dict for partner accounts.
    """
    if not (user and user.is_authenticated) or user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER):
        return {}
    project_ids = {
        inq.project_id
        for inq in inquiries
        if inq.project_id and inq.project is not None and inq.project.owner_id == user.pk
    }
    if not project_ids:
        return {}
    from projects.models import EventVendor

    allocations: dict[Any, list[tuple[Any, Any]]] = {pid: [] for pid in project_ids}
    for project_id, partner_id, agreed_budget in EventVendor.objects.filter(
        project_id__in=project_ids,
        agreed_budget__isnull=False,
    ).values_list("project_id", "partner_id", "agreed_budget"):
        allocations.setdefault(project_id, []).append((partner_id, agreed_budget))
    return allocations


class VendorInquiryListView(generics.ListAPIView):
    """
    List inquiries:
    - If logged-in user is a vendor: returns incoming inquiries / leads for their business.
    - If logged-in user is an organizer / customer: returns inquiries they have submitted.
    - Query param ?status=NEW / VIEWED / RESPONDED / DECLINED / CLOSED
    """
    permission_classes = [IsAuthenticated, IsNotParticipant]
    serializer_class = VendorInquirySerializer

    @extend_schema(
        tags=["Vendors Inquiries"],
        summary="List user's received or sent vendor inquiries",
        parameters=[
            OpenApiParameter("status", str, description="Filter by inquiry status (NEW, VIEWED, RESPONDED, DECLINED, CLOSED)"),
        ],
    )
    def get_queryset(self) -> Any:
        user = self.request.user
        qs = VendorInquiry.objects.select_related("vendor__user", "project").prefetch_related("replies", "vendor__user__partner_categories")

        if user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER) and hasattr(user, "vendor_profile"):
            qs = qs.filter(vendor=user.vendor_profile)
            if self.request.query_params.get("unread") == "true":
                qs = qs.filter(unread_for_vendor=True)
        else:
            qs = qs.filter(Q(sender=user) | Q(sender__isnull=True, sender_email__iexact=user.email))
            if self.request.query_params.get("unread") == "true":
                qs = qs.filter(unread_for_sender=True)

        status_param = self.request.query_params.get("status")
        if status_param:
            qs = qs.filter(status=status_param.upper().strip())

        return qs.order_by("-updated_at")

    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        items = list(page) if page is not None else list(queryset)
        context = self.get_serializer_context()
        context["project_allocations"] = _preload_host_project_allocations(items, request.user)
        serializer = self.get_serializer(items, many=True, context=context)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)


class VendorInquiryDetailView(generics.RetrieveUpdateAPIView):
    """
    View inquiry details or mark read / update notes.
    """
    permission_classes = [IsAuthenticated]
    lookup_field = "id"
    lookup_url_kwarg = "id"

    def get_serializer_class(self) -> Any:
        if self.request.method in ["PATCH", "PUT"]:
            return VendorInquiryUpdateSerializer
        return VendorInquirySerializer

    def get_queryset(self) -> Any:
        user = self.request.user
        qs = VendorInquiry.objects.select_related("vendor__user", "project").prefetch_related("replies", "vendor__user__partner_categories")
        if self.request.method in ("PATCH", "PUT"):
            qs = qs.select_for_update(of=("self",))
        if user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER) and hasattr(user, "vendor_profile"):
            return qs.filter(vendor=user.vendor_profile)
        return qs.filter(Q(sender=user) | Q(sender__isnull=True, sender_email__iexact=user.email))

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def perform_update(self, serializer: Any) -> None:
        from django.utils import timezone

        inquiry = serializer.save()
        user = self.request.user
        now = timezone.now()
        if user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER) and hasattr(user, "vendor_profile") and inquiry.vendor_id == user.vendor_profile.id:
            inquiry.unread_for_vendor = False
            inquiry.vendor_last_read_at = now
        else:
            inquiry.unread_for_sender = False
            inquiry.sender_last_read_at = now
        inquiry.save(
            update_fields=[
                "status",
                "vendor_notes",
                "unread_for_vendor",
                "unread_for_sender",
                "vendor_last_read_at",
                "sender_last_read_at",
                "updated_at",
            ]
        )
        notify_inquiry_changed(inquiry)


def _check_or_increase_event_budget_for_quotation(
    *,
    inquiry: VendorInquiry,
    quotation_amount,
    actor_user,
    is_vendor: bool,
    increase_budget: bool,
    new_budget,
    mode: str,
) -> tuple[Response | None, float | None]:
    """
    Delegates to the unified `projects.budget_checks.enforce_event_budget_for_amount`
    helper so chat quotations and marketplace/workspace vendor quotations follow the
    exact same atomic budget limit rules.
    """
    from projects.budget_checks import BudgetCheckFailure, enforce_event_budget_for_amount

    try:
        updated_budget = enforce_event_budget_for_amount(
            project_id=inquiry.project_id,
            quotation_amount=quotation_amount,
            actor_user=actor_user,
            is_vendor=is_vendor,
            increase_budget=increase_budget,
            new_budget=new_budget,
            mode=mode,
            exclude_partner_id=inquiry.vendor.user_id,
            inquiry=inquiry,
        )
        return None, updated_budget
    except BudgetCheckFailure as exc:
        return Response(exc.payload, status=exc.status_code), None


class VendorInquiryReplyView(APIView):
    """
    Allows either the vendor or the inquiry sender to reply in an inquiry thread.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request: Request, id: Any) -> Response:
        user = request.user
        is_vendor = user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER) and hasattr(user, "vendor_profile")
        if is_vendor:
            inquiry_qs = VendorInquiry.objects.select_related("vendor__user", "project").filter(
                id=id, vendor=user.vendor_profile
            )
        else:
            inquiry_qs = VendorInquiry.objects.select_related("vendor__user", "project").filter(
                Q(sender=user) | Q(sender__isnull=True, sender_email__iexact=user.email),
                id=id,
            )

        serializer = VendorInquiryReplyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        body = serializer.validated_data["body"]
        quotation_amount = serializer.validated_data.get("quotation_amount")
        quotation_details = serializer.validated_data.get("quotation_details")
        increase_budget = serializer.validated_data.get("increase_budget", False)
        new_budget = serializer.validated_data.get("new_budget")

        sender_display = (
            user.vendor_profile.business_name
            if is_vendor
            else (user.get_full_name() or user.username or "")
        )

        from django.utils import timezone

        with transaction.atomic():
            inquiry = get_object_or_404(inquiry_qs.select_for_update(of=("self",)))
            from projects.models import EventProject, EventVendor

            if inquiry.project_id:
                proj_status = inquiry.project.status
                if proj_status == EventProject.Status.COMPLETED:
                    return Response(
                        {"detail": "This event is completed. Conversation history is read-only."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if proj_status == EventProject.Status.CANCELLED:
                    return Response(
                        {"detail": "This event was cancelled. Conversation history is read-only."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                assignment = EventVendor.objects.filter(
                    project_id=inquiry.project_id,
                    partner_id=inquiry.vendor.user_id,
                ).values_list("status", flat=True).first()
                if assignment == EventVendor.BookingStatus.COMPLETED:
                    return Response(
                        {"detail": "This assignment is completed. Conversation history is read-only."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
            if not sender_display:
                sender_display = inquiry.sender_name

            # Enforce that GST (CGST+SGST / IGST) can only be charged when the vendor
            # has a valid 15-character Indian GSTIN saved on their profile.
            if quotation_details is not None:
                from django.core.exceptions import ValidationError as DjangoValidationError
                from accounts.validators import validate_gst_number

                vendor_gstin = (inquiry.vendor.gst_number or "").strip().upper()
                if is_vendor:
                    quotation_details = {
                        **quotation_details,
                        "gst_included_preference": None,
                    }
                else:
                    quotation_details = {
                        **quotation_details,
                        "gst_included_preference": (
                            quotation_details.get("gst_included_preference") or "exclusive"
                        ),
                        "is_gst_counter_quote": False,
                    }

                if float(quotation_details.get("gst_rate") or 0) > 0:
                    if not is_vendor:
                        return Response(
                            {
                                "detail": "Only GST-registered partners can apply GST to quotations."
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if not vendor_gstin:
                        return Response(
                            {
                                "detail": (
                                    "A valid GSTIN must be added to the vendor's profile "
                                    "before applying GST to a quotation."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    try:
                        vendor_gstin = validate_gst_number(vendor_gstin)
                    except DjangoValidationError:
                        return Response(
                            {
                                "detail": (
                                    "The vendor's saved GSTIN is invalid. Please update it in "
                                    "Business Profile before applying GST."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    quotation_details = {
                        **quotation_details,
                        "vendor_gst_number": vendor_gstin,
                    }

            # When the event host sends a quotation offer, enforce their own event budget
            # so they can choose to increase the budget up front instead of sending an
            # un-acceptable over-budget offer.
            if quotation_amount is not None and not is_vendor:
                budget_err, _ = _check_or_increase_event_budget_for_quotation(
                    inquiry=inquiry,
                    quotation_amount=quotation_amount,
                    actor_user=user,
                    is_vendor=False,
                    increase_budget=increase_budget,
                    new_budget=new_budget,
                    mode="send",
                )
                if budget_err is not None:
                    return budget_err

            now = timezone.now()
            reply = VendorInquiryReply.objects.create(
                inquiry=inquiry,
                sender=user,
                sender_name=sender_display,
                is_vendor_reply=is_vendor,
                body=body,
                quotation_amount=quotation_amount,
                quotation_details=quotation_details,
                quotation_status=QuotationStatus.PENDING if quotation_amount is not None else "",
            )
            if is_vendor:
                inquiry.status = InquiryStatus.RESPONDED
                inquiry.unread_for_sender = True
                inquiry.unread_for_vendor = False
                inquiry.vendor_last_read_at = now
            else:
                inquiry.unread_for_vendor = True
                inquiry.unread_for_sender = False
                inquiry.sender_last_read_at = now
            inquiry.save(
                update_fields=[
                    "status",
                    "unread_for_sender",
                    "unread_for_vendor",
                    "vendor_last_read_at",
                    "sender_last_read_at",
                    "updated_at",
                ]
            )
            notify_inquiry_changed(inquiry)
            if quotation_amount is not None:
                create_notification(
                    recipient_id=inquiry.sender_account_id if is_vendor else inquiry.vendor.user_id,
                    category=NotificationCategory.QUOTATION,
                    title=f"New quotation offer: ₹{quotation_amount:,.0f} from {sender_display}",
                    message=INQUIRY_NOTIFICATION_MESSAGE,
                    link=f"/inquiries?inquiry={inquiry.id}",
                    metadata={"inquiry_id": str(inquiry.id), "reply_id": str(reply.id)},
                    email=True,
                )
            else:
                create_notification(
                    recipient_id=inquiry.sender_id if is_vendor else inquiry.vendor.user_id,
                    category=NotificationCategory.CHAT,
                    title=f"New message from {sender_display}",
                    message=INQUIRY_NOTIFICATION_MESSAGE,
                    link=f"/inquiries?inquiry={inquiry.id}",
                    metadata={"inquiry_id": str(inquiry.id), "reply_id": str(reply.id)},
                )

        return Response(VendorInquiryReplySerializer(reply).data, status=status.HTTP_201_CREATED)


class VendorInquiryQuotationActionView(APIView):
    """
    Allows the recipient of a quotation in an inquiry chat to ACCEPT or DECLINE it.
    Prevents accepting a quotation that exceeds the event's budget unless the host
    explicitly chooses to increase the event budget atomically.
    """
    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, id: Any, reply_id: Any) -> Response:
        from django.utils import timezone
        from projects.models import EventVendor

        user = request.user
        is_vendor = user.user_type in (UserType.VENDOR, UserType.EVENT_MANAGER) and hasattr(user, "vendor_profile")
        if is_vendor:
            inquiry_qs = VendorInquiry.objects.select_related("vendor__user", "project").filter(
                id=id, vendor=user.vendor_profile
            )
        else:
            inquiry_qs = VendorInquiry.objects.select_related("vendor__user", "project").filter(
                Q(sender=user) | Q(sender__isnull=True, sender_email__iexact=user.email),
                id=id,
            )

        serializer = VendorInquiryQuotationActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action = serializer.validated_data["action"]
        increase_budget = serializer.validated_data.get("increase_budget", False)
        new_budget = serializer.validated_data.get("new_budget")
        reason = serializer.validated_data.get("reason", "")

        with transaction.atomic():
            inquiry = get_object_or_404(inquiry_qs.select_for_update(of=("self",)))
            if inquiry.project_id:
                from projects.models import EventProject

                if inquiry.project.status in (EventProject.Status.COMPLETED, EventProject.Status.CANCELLED):
                    return Response(
                        {"detail": "This event is closed. Quotations can no longer be modified."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                assignment_status = EventVendor.objects.filter(
                    project_id=inquiry.project_id,
                    partner_id=inquiry.vendor.user_id,
                ).values_list("status", flat=True).first()
                if assignment_status == EventVendor.BookingStatus.COMPLETED:
                    return Response(
                        {"detail": "This assignment is completed. Quotations can no longer be modified."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
            reply = get_object_or_404(
                VendorInquiryReply.objects.select_for_update(),
                id=reply_id,
                inquiry=inquiry,
            )

            if reply.quotation_amount is None:
                return Response(
                    {"detail": "This message is not a quotation."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            now = timezone.now()
            actor_name = (
                user.vendor_profile.business_name
                if is_vendor
                else (user.get_full_name().strip() or user.username or inquiry.sender_name)
            )
            proj_name = inquiry.project.project_name if inquiry.project_id else "your inquiry"
            updated_agreed_budget = None
            updated_event_budget = None

            if action == "CANCEL":
                if reply.quotation_status != QuotationStatus.ACCEPTED:
                    return Response(
                        {"detail": "Only an accepted quotation can be cancelled."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                reply.quotation_status = QuotationStatus.CANCELLED
                reply.quotation_responded_at = now
                reply.save(update_fields=["quotation_status", "quotation_responded_at"])

                if inquiry.project_id:
                    assignment = (
                        EventVendor.objects.select_for_update()
                        .filter(project_id=inquiry.project_id, partner_id=inquiry.vendor.user_id)
                        .first()
                    )
                    if assignment is not None:
                        assignment.agreed_budget = None
                        assignment.save(update_fields=["agreed_budget", "updated_at"])

                VendorInquiryReply.objects.create(
                    inquiry=inquiry,
                    sender=user,
                    sender_name=actor_name[:150],
                    is_vendor_reply=is_vendor,
                    body=f"Agreement cancelled (₹{reply.quotation_amount:,.0f}): {reason}",
                )

                recipient_id = inquiry.sender_account_id if is_vendor else inquiry.vendor.user_id
                create_notification(
                    recipient_id=recipient_id,
                    category=NotificationCategory.QUOTATION,
                    title=f"Agreed quotation (₹{reply.quotation_amount:,.0f}) cancelled",
                    message=INQUIRY_NOTIFICATION_MESSAGE,
                    link=f"/inquiries?inquiry={inquiry.id}",
                    metadata={"inquiry_id": str(inquiry.id), "reply_id": str(reply.id)},
                    email=True,
                )
            else:
                if reply.quotation_status != QuotationStatus.PENDING:
                    return Response(
                        {"detail": f"This quotation has already been {reply.quotation_status.lower()}."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if is_vendor == reply.is_vendor_reply:
                    return Response(
                        {"detail": "You cannot accept or decline your own quotation."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

                if action == "ACCEPT":
                    budget_err, updated_event_budget = _check_or_increase_event_budget_for_quotation(
                        inquiry=inquiry,
                        quotation_amount=reply.quotation_amount,
                        actor_user=user,
                        is_vendor=is_vendor,
                        increase_budget=increase_budget,
                        new_budget=new_budget,
                        mode="accept",
                    )
                    if budget_err is not None:
                        return budget_err

                    # Mark any previously accepted quotation in this thread as SUPERSEDED
                    VendorInquiryReply.objects.filter(
                        inquiry=inquiry,
                        quotation_status=QuotationStatus.ACCEPTED,
                    ).exclude(id=reply.id).update(
                        quotation_status=QuotationStatus.SUPERSEDED,
                        quotation_responded_at=now,
                    )

                    reply.quotation_status = QuotationStatus.ACCEPTED
                    reply.quotation_responded_at = now
                    reply.save(update_fields=["quotation_status", "quotation_responded_at"])

                    # Auto-decline any other older pending quotations in this thread
                    VendorInquiryReply.objects.filter(
                        inquiry=inquiry,
                        quotation_status=QuotationStatus.PENDING,
                    ).exclude(id=reply.id).update(
                        quotation_status=QuotationStatus.DECLINED,
                        quotation_responded_at=now,
                    )

                    # Sync accepted quotation amount into the project's EventVendor agreed_budget
                    if inquiry.project_id:
                        assignment = (
                            EventVendor.objects.select_for_update()
                            .filter(project_id=inquiry.project_id, partner_id=inquiry.vendor.user_id)
                            .first()
                        )
                        if assignment is not None:
                            assignment.agreed_budget = reply.quotation_amount
                            assignment.save(update_fields=["agreed_budget", "updated_at"])
                            updated_agreed_budget = float(assignment.agreed_budget)
                else:
                    reply.quotation_status = QuotationStatus.DECLINED
                    reply.quotation_responded_at = now
                    reply.save(update_fields=["quotation_status", "quotation_responded_at"])

                quote_sender_id = (
                    inquiry.vendor.user_id if reply.is_vendor_reply else inquiry.sender_account_id
                )
                if action == "ACCEPT":
                    message = f"{actor_name} accepted your offer for {proj_name}."
                    if updated_agreed_budget is not None:
                        message += " The agreed budget has been updated."
                    create_notification(
                        recipient_id=quote_sender_id,
                        category=NotificationCategory.QUOTATION,
                        title=f"Quotation of ₹{reply.quotation_amount:,.0f} accepted!",
                        message=message,
                        link=f"/inquiries?inquiry={inquiry.id}",
                        metadata={"inquiry_id": str(inquiry.id), "reply_id": str(reply.id)},
                        email=True,
                    )
                else:
                    create_notification(
                        recipient_id=quote_sender_id,
                        category=NotificationCategory.QUOTATION,
                        title=f"Quotation of ₹{reply.quotation_amount:,.0f} declined",
                        message=f"{actor_name} declined your offer for {proj_name}. You can send a counter-offer in chat.",
                        link=f"/inquiries?inquiry={inquiry.id}",
                        metadata={"inquiry_id": str(inquiry.id), "reply_id": str(reply.id)},
                        email=True,
                    )

            if is_vendor:
                inquiry.unread_for_sender = True
                inquiry.unread_for_vendor = False
                inquiry.vendor_last_read_at = now
            else:
                inquiry.unread_for_vendor = True
                inquiry.unread_for_sender = False
                inquiry.sender_last_read_at = now
            inquiry.save(
                update_fields=[
                    "unread_for_sender",
                    "unread_for_vendor",
                    "vendor_last_read_at",
                    "sender_last_read_at",
                    "updated_at",
                ]
            )

            notify_inquiry_changed(inquiry)

        return Response(
            {
                "reply": VendorInquiryReplySerializer(reply).data,
                "project_id": str(inquiry.project_id) if inquiry.project_id else None,
                "agreed_budget": updated_agreed_budget,
                "updated_event_budget": updated_event_budget,
            },
            status=status.HTTP_200_OK,
        )


class NotificationListView(generics.ListAPIView):
    """
    Paginated list of in-app notifications for the authenticated user.
    Supports ?unread=true and ?page_size=10 (or up to 50).
    """
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationSerializer

    @extend_schema(
        tags=["Notifications"],
        summary="List authenticated user's notifications",
        parameters=[
            OpenApiParameter("unread", bool, description="Filter to unread notifications only"),
            OpenApiParameter("page_size", int, description="Number of notifications per page (default 20, max 50)"),
        ],
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        from projects.reviews import sync_post_event_rating_notifications

        sync_post_event_rating_notifications(request.user)
        response = super().get(request, *args, **kwargs)
        if isinstance(response.data, dict):
            response.data["unread_count"] = Notification.objects.filter(
                recipient=request.user,
                is_read=False,
            ).count()
        response["Cache-Control"] = "private, no-store"
        return response

    def get_queryset(self) -> Any:
        qs = Notification.objects.filter(recipient=self.request.user)
        if self.request.query_params.get("unread") in ("true", "1"):
            qs = qs.filter(is_read=False)
        return qs.order_by("-created_at")


class NotificationUnreadCountView(APIView):
    """
    Lightweight unread notification counter for the header bell badge.
    """
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Notifications"], summary="Get unread notification count")
    def get(self, request: Request) -> Response:
        from projects.reviews import sync_post_event_rating_notifications

        sync_post_event_rating_notifications(request.user)
        count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        return Response(
            {"unread_count": count},
            status=status.HTTP_200_OK,
            headers={"Cache-Control": "private, no-store"},
        )


class NotificationMarkReadView(APIView):
    """
    Mark a single notification belonging to the authenticated user as read.
    """
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Notifications"], summary="Mark a single notification as read")
    def patch(self, request: Request, id: Any) -> Response:
        from django.utils import timezone

        notification = get_object_or_404(Notification, id=id, recipient=request.user)
        if not notification.is_read:
            notification.is_read = True
            notification.read_at = timezone.now()
            notification.save(update_fields=["is_read", "read_at"])
        return Response(NotificationSerializer(notification).data, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(APIView):
    """
    Mark all unread notifications belonging to the authenticated user as read.
    """
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Notifications"], summary="Mark all notifications as read")
    def post(self, request: Request) -> Response:
        from django.utils import timezone

        updated = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).update(is_read=True, read_at=timezone.now())
        return Response(
            {"marked_read": updated, "unread_count": 0},
            status=status.HTTP_200_OK,
        )

