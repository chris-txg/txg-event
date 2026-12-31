import os
from typing import Any
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.db.models.functions import Lower
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditAction, AuditLog, NotificationCategory, User, UserType, VendorInquiry, VendorProfile
from accounts.notifications import create_notification
from accounts.permissions import IsNotParticipant
from management_portal.subscriptions import AUDIENCES
from projects.assignment_workflow import (
    PENDING_ASSIGNMENT_STATUSES,
    change_assignment_status,
    ensure_inquiry_chat_for_confirmed_assignment,
)
from projects.marketplace_services import active_partner_subscription, marketplace_quota, with_existing_assignment
from projects.models import EventProject, EventProjectDocument, EventVendor, PartnerReview
from projects.permissions import IsMarketplacePartner, IsProjectOwnerOrStaff
from projects.reviews import (
    get_host_pending_review_groups,
    is_assignment_ratable,
    recalculate_vendor_profile_rating,
    sync_post_event_rating_notifications,
)
from projects.serializers import (
    EventMarketplaceAssignmentSerializer,
    EventMarketplaceDetailSerializer,
    EventMarketplaceEnquirySerializer,
    EventMarketplaceFiltersSerializer,
    EventMarketplaceQuotaSerializer,
    EventMarketplaceSerializer,
    EventMarketplaceSubmissionSerializer,
    EventProjectCreateUpdateSerializer,
    EventProjectDetailSerializer,
    EventProjectListSerializer,
    EventVendorCreateSerializer,
    EventVendorListSerializer,
    EventVendorUpdateSerializer,
    PartnerReviewItemInputSerializer,
    PartnerReviewSerializer,
    PartnerReviewUpdateSerializer,
    VendorAssignmentSerializer,
    VendorProjectDetailSerializer,
)
from survey.models import Survey
from survey.serializers import SurveyListSerializer


class EventProjectListCreateView(generics.ListCreateAPIView):
    """
    List user's event projects or create a new Event Project (Draft or Created).
    """

    permission_classes = [permissions.IsAuthenticated, IsNotParticipant]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_serializer_class(self) -> Any:
        if self.request.method == "POST":
            return EventProjectCreateUpdateSerializer
        return EventProjectListSerializer

    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return EventProject.objects.none()

        user = self.request.user
        qs = EventProject.objects.select_related("owner").annotate(
            survey_count=Count("surveys", distinct=True),
            document_count=Count("documents", distinct=True),
        )
        if not (user.is_staff or getattr(user, "role", None) in ["ADMIN", "SUPERADMIN"]):
            qs = qs.filter(owner=user)

        status_param = self.request.query_params.get("status")
        if status_param:
            qs = qs.filter(status=status_param)

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(project_name__icontains=search)
                | Q(event_city__icontains=search)
                | Q(event_category__icontains=search)
            )
        return qs

    @extend_schema(
        tags=["Projects"],
        summary="List event projects",
        parameters=[
            OpenApiParameter(name="status", description="Filter by status (draft, created)", required=False, type=str),
            OpenApiParameter(name="search", description="Search by project name, city, or category", required=False, type=str),
        ],
    )
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Projects"],
        summary="Create a new Event Project (Draft or Created)",
        request=EventProjectCreateUpdateSerializer,
        responses={
            status.HTTP_201_CREATED: EventProjectDetailSerializer,
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Validation error."),
            status.HTTP_403_FORBIDDEN: OpenApiResponse(description="This account type cannot create events."),
            status.HTTP_409_CONFLICT: OpenApiResponse(description="The current test event price must be confirmed."),
        },
    )
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = serializer.save(owner=request.user)
        detail = EventProject.objects.select_related("owner").prefetch_related("documents").annotate(
            survey_count=Count("surveys", distinct=True),
        ).get(pk=project.pk)
        return Response(
            EventProjectDetailSerializer(detail, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class EventProjectDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    Retrieve, update, or delete an Event Project owned by the authenticated user.
    """

    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    lookup_field = "id"

    def get_serializer_class(self) -> Any:
        if self.request.method in ["PUT", "PATCH"]:
            return EventProjectCreateUpdateSerializer
        return EventProjectDetailSerializer

    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False):
            return EventProject.objects.none()
        return EventProject.objects.select_related("owner").prefetch_related("documents").annotate(
            survey_count=Count("surveys", distinct=True),
        )

    @extend_schema(tags=["Projects"], summary="Retrieve event project details")
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)

    @extend_schema(tags=["Projects"], summary="Update an event project", responses={200: EventProjectDetailSerializer})
    def patch(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        detail = self.get_queryset().get(pk=instance.pk)
        return Response(EventProjectDetailSerializer(detail, context={"request": request}).data)

    @extend_schema(tags=["Projects"], summary="Replace an event project", responses={200: EventProjectDetailSerializer})
    def put(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=False)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        detail = self.get_queryset().get(pk=instance.pk)
        return Response(EventProjectDetailSerializer(detail, context={"request": request}).data)

    @extend_schema(
        tags=["Projects"],
        summary="Delete an event project",
        responses={
            204: OpenApiResponse(description="Project deleted."),
            409: OpenApiResponse(description="Project is connected to vendors and cannot be deleted."),
        },
    )
    def delete(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        instance = self.get_object()
        has_vendors = EventVendor.objects.filter(project=instance).exists()
        has_inquiries = VendorInquiry.objects.filter(project=instance).exists()
        if has_vendors or has_inquiries:
            return Response(
                {
                    "detail": "This project is connected to one or more vendors and cannot be deleted."
                },
                status=status.HTTP_409_CONFLICT,
            )
        return super().delete(request, *args, **kwargs)


class EventProjectDocumentDeleteView(APIView):
    """Delete a supporting document attached to an Event Project."""

    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    @extend_schema(
        tags=["Projects"],
        summary="Delete a supporting document from an event project",
        responses={204: OpenApiResponse(description="Document deleted.")},
    )
    def delete(self, request: Request, id: Any, doc_id: Any, *args: Any, **kwargs: Any) -> Response:
        project = get_object_or_404(EventProject, id=id)
        self.check_object_permissions(request, project)
        doc = get_object_or_404(EventProjectDocument, id=doc_id, project=project)

        file_path = None
        if doc.file:
            try:
                file_path = doc.file.path
            except (ValueError, OSError):
                file_path = None

        doc.delete()
        if file_path and os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass

        return Response(status=status.HTTP_204_NO_CONTENT)


class EventProjectLifecycleView(APIView):
    """
    Host-only endpoint to close/reopen marketplace enquiries, mark an event completed, or cancel it.
    Preserves all bookings, quotations, and conversation history.
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    @transaction.atomic
    def post(self, request: Request, id: Any) -> Response:
        project = get_object_or_404(
            EventProject.objects.select_for_update(),
            id=id,
        )
        self.check_object_permissions(request, project)

        action = str(request.data.get("action") or "").strip().lower()
        now = timezone.now()
        today = timezone.localdate()
        effective_end_date = project.event_end_date or project.proposed_date

        notify_title = ""
        notify_message = ""

        if action == "close_enquiries":
            if project.status != EventProject.Status.CREATED:
                return Response(
                    {"detail": "Only open events can have enquiries closed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            project.status = EventProject.Status.CLOSED
            project.closed_at = now
            project.save(update_fields=["status", "closed_at", "updated_at"])
            notify_title = f"Enquiries closed for {project.project_name}"
            notify_message = "The host closed marketplace enquiries for this event. Confirmed bookings and chats remain active."
        elif action == "reopen_enquiries":
            if project.status != EventProject.Status.CLOSED:
                return Response(
                    {"detail": "Only events with closed enquiries can be reopened."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if effective_end_date is not None and effective_end_date < today:
                return Response(
                    {"detail": "Cannot reopen enquiries after the event end date has passed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            project.status = EventProject.Status.CREATED
            project.closed_at = None
            project.save(update_fields=["status", "closed_at", "updated_at"])
        elif action == "complete":
            if project.status not in (EventProject.Status.CREATED, EventProject.Status.CLOSED):
                return Response(
                    {"detail": "Only open or closed events can be marked as completed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            project.status = EventProject.Status.COMPLETED
            project.completed_at = now
            if project.closed_at is None:
                project.closed_at = now
            project.save(update_fields=["status", "closed_at", "completed_at", "updated_at"])
            EventVendor.objects.filter(
                project=project,
                status=EventVendor.BookingStatus.CONFIRMED,
            ).update(status=EventVendor.BookingStatus.COMPLETED, updated_at=now)
            notify_title = f"Event completed: {project.project_name}"
            notify_message = "The host marked this event as completed. Conversations are now read-only and preserved in your history."
        elif action == "cancel":
            if project.status not in (EventProject.Status.CREATED, EventProject.Status.CLOSED):
                return Response(
                    {"detail": "Only open or closed events can be cancelled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            project.status = EventProject.Status.CANCELLED
            project.cancelled_at = now
            if project.closed_at is None:
                project.closed_at = now
            project.save(update_fields=["status", "closed_at", "cancelled_at", "updated_at"])
            notify_title = f"Event cancelled: {project.project_name}"
            notify_message = "The host cancelled this event. All history and quotations remain preserved."
        else:
            return Response(
                {"detail": "Invalid action. Use close_enquiries, reopen_enquiries, complete, or cancel."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if notify_title:
            partner_ids = (
                EventVendor.objects.filter(project=project)
                .exclude(status=EventVendor.BookingStatus.DECLINED)
                .values_list("partner_id", flat=True)
                .distinct()
            )
            for pid in partner_ids:
                if pid:
                    create_notification(
                        recipient_id=pid,
                        category=NotificationCategory.PROJECT_REQUEST,
                        title=notify_title,
                        message=notify_message,
                        link="/vendor-projects",
                        metadata={"project_id": str(project.id), "action": action},
                        email=action == "cancel",
                    )

        return Response(
            {
                "id": str(project.id),
                "status": project.status,
                "status_display": project.get_status_display(),
                "closed_at": project.closed_at,
                "completed_at": project.completed_at,
                "cancelled_at": project.cancelled_at,
            },
            status=status.HTTP_200_OK,
        )


class EventProjectSurveysListView(generics.ListAPIView):
    """List all surveys belonging to a specific Event Project."""

    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]
    serializer_class = SurveyListSerializer

    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False) or "id" not in self.kwargs:
            return Survey.objects.none()
        project = get_object_or_404(EventProject, id=self.kwargs["id"])
        self.check_object_permissions(self.request, project)
        return Survey.objects.filter(project=project).select_related("created_by", "project")

    @extend_schema(tags=["Projects"], summary="List surveys linked to an event project")
    def get(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().get(request, *args, **kwargs)


class EventVendorListCreateView(generics.ListCreateAPIView):
    """
    List vendors associated with an event project or attach a new vendor.
    Query parameters:
    - ?category=CATERING (or ?service_type=CATERING)
    - ?status=SHORTLISTED / CONFIRMED / QUOTED / etc.
    - ?search=delight (searches vendor business name)
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    def get_project(self) -> EventProject:
        project = get_object_or_404(EventProject, id=self.kwargs["id"])
        self.check_object_permissions(self.request, project)
        return project

    def get_serializer_class(self) -> Any:
        if self.request.method == "POST":
            return EventVendorCreateSerializer
        return EventVendorListSerializer

    def get_serializer_context(self) -> dict[str, Any]:
        from accounts.models import VendorInquiry

        context = super().get_serializer_context()
        project = self.get_project()
        context["project"] = project
        inquiry_map: dict[Any, str] = {}
        for vendor_user_id, inq_id in (
            VendorInquiry.objects.filter(project=project)
            .order_by("-updated_at")
            .values_list("vendor__user_id", "id")
        ):
            if vendor_user_id not in inquiry_map:
                inquiry_map[vendor_user_id] = str(inq_id)
        context["project_inquiry_map"] = inquiry_map
        return context

    @extend_schema(
        tags=["Event Vendors"],
        summary="List vendors associated with an event project",
        parameters=[
            OpenApiParameter("category", str, description="Filter by service category (e.g. CATERING, VENUE, PHOTOGRAPHY)"),
            OpenApiParameter("service_type", str, description="Alternative alias for category"),
            OpenApiParameter("status", str, description="Filter by status (SHORTLISTED, INQUIRY_SENT, QUOTED, CONFIRMED, DECLINED, COMPLETED)"),
            OpenApiParameter("search", str, description="Search by vendor business name"),
        ],
    )
    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False):
            return EventVendor.objects.none()
        project = self.get_project()
        qs = EventVendor.objects.filter(project=project).select_related(
            "project", "vendor__user", "partner__vendor_profile", "review",
            "review__reviewer", "review__vendor_profile", "review__partner", "review__project",
        ).prefetch_related("partner__partner_categories", "vendor__user__partner_categories")

        category = self.request.query_params.get("category") or self.request.query_params.get("service_type")
        if category:
            qs = qs.filter(service_type__iexact=category.strip())

        status_param = self.request.query_params.get("status")
        if status_param:
            qs = qs.filter(status=status_param.upper().strip())

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(vendor__business_name__icontains=search)
                | Q(partner__vendor_profile__business_name__icontains=search)
            )

        return qs.order_by("-created_at")


class EventVendorDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    Retrieve, update (status, agreed_budget, notes), or remove a vendor from an event project.
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]
    lookup_field = "id"
    lookup_url_kwarg = "vendor_assignment_id"

    def get_project(self) -> EventProject:
        project = get_object_or_404(EventProject, id=self.kwargs["id"])
        self.check_object_permissions(self.request, project)
        return project

    def get_serializer_class(self) -> Any:
        if self.request.method in ["PATCH", "PUT"]:
            return EventVendorUpdateSerializer
        return EventVendorListSerializer

    def get_queryset(self) -> Any:
        project = self.get_project()
        return EventVendor.objects.filter(project=project).select_related(
            "project", "vendor__user", "partner__vendor_profile", "review",
            "review__reviewer", "review__vendor_profile", "review__partner", "review__project",
        ).prefetch_related("partner__partner_categories", "vendor__user__partner_categories")

    def update(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        from projects.budget_checks import BudgetCheckFailure

        try:
            return super().update(request, *args, **kwargs)
        except BudgetCheckFailure as exc:
            return Response(exc.payload, status=exc.status_code)

    @transaction.atomic
    def perform_destroy(self, instance: EventVendor) -> None:
        instance = get_object_or_404(EventVendor.objects.select_for_update().select_related("project"), pk=instance.pk)
        if instance.project.status in (
            EventProject.Status.COMPLETED,
            EventProject.Status.CANCELLED,
        ):
            raise ValidationError(
                {
                    "detail": (
                        f"Vendors cannot be removed because this event is "
                        f"{instance.project.get_status_display().lower()}."
                    )
                }
            )
        if instance.status == EventVendor.BookingStatus.COMPLETED:
            raise ValidationError(
                {"detail": "Completed vendor assignments cannot be removed."}
            )
        partner_id = instance.partner_id
        proj_name = instance.project.project_name
        service_type = instance.service_type
        super().perform_destroy(instance)
        if partner_id:
            create_notification(
                recipient_id=partner_id,
                category=NotificationCategory.PROJECT_REQUEST,
                title=f"Removed from {proj_name}",
                message=f"The event host removed your {service_type} assignment from {proj_name}.",
                link="/vendor-projects",
                email=True,
            )


class EventVendorBudgetSummaryView(APIView):
    """
    Returns budget allocation summary across all vendors for this event project.
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    @extend_schema(
        tags=["Event Vendors"],
        summary="Get vendor budget allocation summary for an event",
    )
    def get(self, request: Request, id: Any) -> Response:
        project = get_object_or_404(EventProject, id=id)
        self.check_object_permissions(request, project)

        assignments = list(
            EventVendor.objects.filter(project=project)
        )

        total_allocated = sum(
            (item.agreed_budget for item in assignments if item.agreed_budget is not None),
            0,
        )
        total_vendors = len(assignments)
        confirmed_vendors = sum(
            1
            for item in assignments
            if item.status in (EventVendor.BookingStatus.CONFIRMED, EventVendor.BookingStatus.COMPLETED)
        )

        by_service_type: dict[str, dict[str, Any]] = {}
        for item in assignments:
            stype = item.service_type
            if stype not in by_service_type:
                by_service_type[stype] = {
                    "count": 0,
                    "confirmed_count": 0,
                    "allocated_budget": 0.0,
                }
            by_service_type[stype]["count"] += 1
            if item.status in (EventVendor.BookingStatus.CONFIRMED, EventVendor.BookingStatus.COMPLETED):
                by_service_type[stype]["confirmed_count"] += 1
            if item.agreed_budget is not None:
                by_service_type[stype]["allocated_budget"] += float(item.agreed_budget)

        return Response(
            {
                "project_id": str(project.id),
                "project_name": project.project_name,
                "project_status": project.status,
                "currency": project.currency or "INR",
                "estimated_budget_range": project.estimated_budget_range,
                "initial_budget_range": project.initial_budget_range or project.estimated_budget_range,
                "budget_change_history": project.budget_change_history or [],
                "completed_at": project.completed_at.isoformat() if project.completed_at else None,
                "total_allocated_budget": float(total_allocated),
                "total_vendors_count": total_vendors,
                "confirmed_vendors_count": confirmed_vendors,
                "by_service_type": by_service_type,
            },
            status=status.HTTP_200_OK,
        )


class VendorAssignmentListView(generics.ListAPIView):
    """
    Lists all EventProject assignments where the authenticated user is the assigned vendor.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = VendorAssignmentSerializer

    @extend_schema(
        tags=["Event Vendors"],
        summary="List projects the authenticated vendor is assigned to",
        parameters=[
            OpenApiParameter("status", str, description="Filter by booking status or PENDING for all pending requests"),
            OpenApiParameter("direction", str, enum=["sent", "received"], description="Filter by who initiated the request"),
            OpenApiParameter("search", str, description="Search event name, service type, or event city"),
        ],
    )
    def get_queryset(self) -> Any:
        user = self.request.user
        if not hasattr(user, "vendor_profile"):
            return EventVendor.objects.none()

        qs = (
            EventVendor.objects.filter(partner=user)
            .exclude(project__status=EventProject.Status.DRAFT)
            .select_related("project")
        )
        status_param = self.request.query_params.get("status", "").upper().strip()
        if status_param == "PENDING":
            qs = qs.filter(status__in=PENDING_ASSIGNMENT_STATUSES)
        elif status_param:
            qs = qs.filter(status=status_param)

        direction = self.request.query_params.get("direction", "").lower().strip()
        sent_request = Q(marketplace_submitted_at__isnull=False) | Q(created_by=user)
        if direction == "sent":
            qs = qs.filter(sent_request)
        elif direction == "received":
            qs = qs.exclude(sent_request)

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(project__project_name__icontains=search)
                | Q(service_type__icontains=search)
                | Q(project__event_city__icontains=search)
            )
        return qs.order_by("-created_at", "id")


class VendorAssignmentActionView(APIView):
    """
    Allows an assigned vendor to view non-confidential project details or accept/decline a project request.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request: Request, assignment_id: Any) -> Response:
        if not hasattr(request.user, "vendor_profile"):
            return Response({"detail": "Partner account required."}, status=status.HTTP_403_FORBIDDEN)

        assignment = get_object_or_404(
            EventVendor.objects.select_related("project"),
            id=assignment_id,
            partner=request.user,
        )
        if assignment.project.status == EventProject.Status.DRAFT:
            return Response(
                {"detail": "Cannot respond to an assignment while the event project is in draft state."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(VendorProjectDetailSerializer(assignment).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def patch(self, request: Request, assignment_id: Any) -> Response:
        if not hasattr(request.user, "vendor_profile"):
            return Response({"detail": "Partner account required."}, status=status.HTTP_403_FORBIDDEN)

        assignment = get_object_or_404(
            EventVendor.objects.select_related("project").select_for_update(),
            id=assignment_id,
            partner=request.user,
        )
        if assignment.project.status == EventProject.Status.DRAFT:
            return Response(
                {"detail": "Cannot respond to an assignment while the event project is in draft state."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        new_status = str(request.data.get("status") or "").upper().strip()
        if new_status not in (EventVendor.BookingStatus.CONFIRMED, EventVendor.BookingStatus.DECLINED):
            return Response(
                {"detail": "Status must be CONFIRMED or DECLINED."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        previous_status = assignment.status
        change_assignment_status(assignment, new_status, request.user)
        assignment.save(update_fields=["status", "confirmed_by", "confirmed_at", "updated_at"])
        partner_profile = assignment.partner_profile
        partner_name = partner_profile.business_name if partner_profile else request.user.username
        if assignment.status != previous_status and assignment.status == EventVendor.BookingStatus.CONFIRMED:
            chat = ensure_inquiry_chat_for_confirmed_assignment(assignment, request.user)
            create_notification(
                recipient_id=assignment.project.owner_id,
                category=NotificationCategory.PROJECT_REQUEST,
                title=f"{partner_name} accepted your project request",
                message=f"{partner_name} accepted {assignment.project.project_name} ({assignment.service_type}). Chat is now open.",
                link=f"/inquiries?inquiry={chat.id}" if chat else f"/projects/{assignment.project_id}?tab=vendors",
                metadata={"project_id": str(assignment.project_id), "assignment_id": str(assignment.id)},
                email=True,
            )
        elif assignment.status != previous_status and assignment.status == EventVendor.BookingStatus.DECLINED:
            create_notification(
                recipient_id=assignment.project.owner_id,
                category=NotificationCategory.PROJECT_REQUEST,
                title=f"{partner_name} declined your project request",
                message=f"{partner_name} declined {assignment.project.project_name} ({assignment.service_type}).",
                link=f"/projects/{assignment.project_id}?tab=vendors",
                metadata={"project_id": str(assignment.project_id), "assignment_id": str(assignment.id)},
                email=True,
            )
        return Response(VendorAssignmentSerializer(assignment).data, status=status.HTTP_200_OK)


class EventMarketplaceListView(generics.ListAPIView):
    permission_classes = (permissions.IsAuthenticated, IsMarketplacePartner)
    serializer_class = EventMarketplaceSerializer

    def get_queryset(self):
        today = timezone.localdate()
        base_qs = EventProject.objects.filter(
            status=EventProject.Status.CREATED,
            visibility=EventProject.Visibility.PUBLIC,
        ).filter(
            Q(event_end_date__gte=today)
            | Q(event_end_date__isnull=True, proposed_date__gte=today)
            | Q(event_end_date__isnull=True, proposed_date__isnull=True)
        ).order_by("-created_at", "id")

        filters = EventMarketplaceFiltersSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        lookups = {
            "search": "project_name__icontains",
            "city": "event_city__icontains",
            "date_from": "proposed_date__gte",
            "date_to": "proposed_date__lte",
        }
        queryset = base_qs.filter(**{
            lookup: filters.validated_data[name]
            for name, lookup in lookups.items()
            if filters.validated_data.get(name)
        })
        categories = [category.lower() for category in filters.validated_data.get("category", []) if category]
        if categories:
            queryset = queryset.alias(category_name=Lower("event_category")).filter(category_name__in=categories)
        return with_existing_assignment(queryset, self.request.user)


@extend_schema_view(get=extend_schema(summary="View details of a created marketplace event"))
class EventMarketplaceDetailView(generics.RetrieveAPIView):
    permission_classes = (permissions.IsAuthenticated, IsMarketplacePartner)
    serializer_class = EventMarketplaceDetailSerializer
    lookup_url_kwarg = "project_id"

    def get_queryset(self):
        today = timezone.localdate()
        qs = EventProject.objects.filter(
            status=EventProject.Status.CREATED,
            visibility=EventProject.Visibility.PUBLIC,
        ).filter(
            Q(event_end_date__gte=today)
            | Q(event_end_date__isnull=True, proposed_date__gte=today)
            | Q(event_end_date__isnull=True, proposed_date__isnull=True)
        )
        return with_existing_assignment(qs, self.request.user)


class EventMarketplaceQuotaView(APIView):
    permission_classes = (permissions.IsAuthenticated, IsMarketplacePartner)

    @extend_schema(responses=EventMarketplaceQuotaSerializer)
    def get(self, request):
        quota = marketplace_quota(request.user, active_partner_subscription(request.user), timezone.now())
        return Response(EventMarketplaceQuotaSerializer(quota).data, headers={"Cache-Control": "private, no-store"})


def existing_assignment_response(assignment):
    return Response({
        "code": "already_assigned",
        "detail": "You already have an assignment or enquiry for this event.",
        "assignment_id": str(assignment.pk),
        "status": assignment.status,
    }, status=status.HTTP_409_CONFLICT)


class EventMarketplaceEnquiryView(APIView):
    permission_classes = (permissions.IsAuthenticated, IsMarketplacePartner)

    @extend_schema(
        summary="Submit an enquiry or quotation for a created event",
        request=EventMarketplaceEnquirySerializer,
        responses={status.HTTP_201_CREATED: EventMarketplaceSubmissionSerializer},
    )
    def post(self, request, project_id):
        serializer = EventMarketplaceEnquirySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            with transaction.atomic():
                partner = User.objects.select_for_update().get(pk=request.user.pk)
                if partner.user_type not in AUDIENCES:
                    raise PermissionDenied("Only partners can submit marketplace enquiries.")
                project = get_object_or_404(
                    EventProject.objects.select_for_update(),
                    pk=project_id,
                )
                effective_end_date = project.event_end_date or project.proposed_date
                if (
                    project.status != EventProject.Status.CREATED
                    or project.visibility != EventProject.Visibility.PUBLIC
                    or (effective_end_date is not None and effective_end_date < timezone.localdate())
                ):
                    return Response(
                        {"detail": "This event is no longer accepting new enquiries or quotations."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if project.owner_id == partner.pk:
                    raise PermissionDenied("You cannot submit an enquiry for your own event.")
                existing = EventVendor.objects.filter(project=project, partner=partner).first()
                if existing:
                    return existing_assignment_response(existing)

                is_vendor = partner.user_type == UserType.VENDOR
                profile = getattr(partner, "vendor_profile", None)
                if profile is None:
                    raise ValidationError({"detail": "Complete your partner profile before submitting an enquiry."})

                categories = partner.partner_categories.filter(
                    is_active=True, **{"for_service_providers" if is_vendor else "for_event_managers": True},
                )
                category_id = data.get("category_id")
                category = categories.filter(pk=category_id).first() if category_id else categories.first()
                if category_id and not category:
                    raise ValidationError({"category_id": "Choose an active category offered by your account."})
                service_type = category.name if category else ("Service Provider" if is_vendor else "Event Manager")

                proposed_quote = data.get("proposed_quote")
                if proposed_quote is not None and not project.currency.strip():
                    raise ValidationError({"quoted_amount": "The host must set an event currency before you can provide a quotation."})

                subscription = active_partner_subscription(partner)
                if subscription is None:
                    return Response({
                        "code": "active_plan_required", "detail": "An active partner plan is required.",
                    }, status=status.HTTP_403_FORBIDDEN)

                # The existing audit log retains usage when the host deletes an assignment.
                audit = AuditLog.objects.create(
                    actor=partner, action=AuditAction.MARKETPLACE_SUBMISSION, details={"project_id": str(project.pk)},
                )
                quota = marketplace_quota(partner, subscription, audit.timestamp)
                if not quota["has_active_plan"]:
                    transaction.set_rollback(True)
                    return Response({
                        "code": "active_plan_required", "detail": "An active partner plan is required.",
                    }, status=status.HTTP_403_FORBIDDEN)
                if quota["monthly_limit"] is not None and quota["used"] > quota["monthly_limit"]:
                    transaction.set_rollback(True)
                    quota["used"] -= 1
                    return Response({
                        "code": "monthly_limit_reached",
                        "detail": "You have used your enquiry allowance for this subscription period.",
                        "quota": EventMarketplaceQuotaSerializer(quota).data,
                    }, status=status.HTTP_429_TOO_MANY_REQUESTS)

                assignment = EventVendor.objects.create(
                    project=project,
                    partner=partner,
                    vendor=profile if is_vendor else None,
                    service_type=service_type,
                    status=EventVendor.BookingStatus.QUOTED if proposed_quote is not None else EventVendor.BookingStatus.INQUIRY_SENT,
                    proposed_quote=proposed_quote,
                    marketplace_message=data["message"],
                    marketplace_submitted_at=audit.timestamp,
                    created_by=partner,
                )
                quote_note = f" with quote {project.currency} {proposed_quote:,.0f}" if proposed_quote is not None else ""
                create_notification(
                    recipient_id=project.owner_id,
                    category=NotificationCategory.MARKETPLACE,
                    title=f"New marketplace enquiry from {profile.business_name}",
                    message=f"{profile.business_name} enquired for {project.project_name} ({service_type}){quote_note}.",
                    link=f"/projects/{project.id}?tab=vendors",
                    metadata={"project_id": str(project.id), "assignment_id": str(assignment.id)},
                    email=True,
                )
                remaining_quota = quota.get("remaining")
                if remaining_quota is not None and remaining_quota <= 2:
                    create_notification(
                        recipient=partner,
                        category=NotificationCategory.BILLING,
                        title="Monthly enquiry quota reached" if remaining_quota == 0 else f"Enquiry quota running low ({remaining_quota} left)",
                        message=(
                            "You have used all Event Marketplace enquiries in your current billing period."
                            if remaining_quota == 0
                            else f"You have {remaining_quota} Event Marketplace enquir{'y' if remaining_quota == 1 else 'ies'} remaining in this billing period."
                        ),
                        link="/pricing",
                    )
        except IntegrityError:
            existing = EventVendor.objects.filter(project_id=project_id, partner_id=request.user.pk).first()
            if existing:
                return existing_assignment_response(existing)
            raise

        return Response({
            **EventMarketplaceAssignmentSerializer(assignment).data,
            "quota": EventMarketplaceQuotaSerializer(quota).data,
        }, status=status.HTTP_201_CREATED)


class EventProjectReviewCreateView(APIView):
    """
    Allows an event host to submit a single review or batch of reviews for
    confirmed/completed vendors and event managers on their event.
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    @extend_schema(
        tags=["Partner Reviews"],
        summary="Submit single or batch partner ratings for an event project",
    )
    def post(self, request: Request, id: Any) -> Response:
        project = get_object_or_404(EventProject, id=id)
        self.check_object_permissions(request, project)

        if project.owner_id != request.user.pk:
            raise PermissionDenied("Only the event host can rate partners on this event.")

        raw_items = request.data.get("reviews")
        if raw_items is None:
            raw_items = [request.data]
        if not isinstance(raw_items, list) or len(raw_items) == 0:
            return Response(
                {"detail": "Provide at least one rating to submit."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(raw_items) > 50:
            return Response(
                {"detail": "Cannot submit more than 50 ratings in a single batch."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = PartnerReviewItemInputSerializer(data=raw_items, many=True)
        serializer.is_valid(raise_exception=True)
        validated_items = serializer.validated_data

        assignment_ids = [item["assignment_id"] for item in validated_items]
        if len(set(assignment_ids)) != len(assignment_ids):
            return Response(
                {"detail": "Duplicate partner assignment in the same submission."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        saved_reviews: list[PartnerReview] = []
        touched_profile_ids: set[Any] = set()
        host_name = request.user.get_full_name().strip() or request.user.username

        with transaction.atomic():
            assignments = {
                a.id: a
                for a in EventVendor.objects.filter(
                    project=project,
                    id__in=assignment_ids,
                )
                .select_related("project", "vendor", "partner", "partner__vendor_profile")
                .select_for_update(of=("self",))
            }

            for item in validated_items:
                assignment = assignments.get(item["assignment_id"])
                if assignment is None:
                    raise ValidationError({"assignment_id": "Partner assignment not found on this event."})
                if not is_assignment_ratable(assignment):
                    raise ValidationError(
                        {
                            "detail": (
                                "You can rate a partner after the event date passes or once you "
                                "mark their assignment as completed."
                            )
                        }
                    )

                profile = assignment.partner_profile
                if profile is None:
                    raise ValidationError({"detail": "Partner profile is missing for this assignment."})

                existing_review = PartnerReview.objects.filter(assignment=assignment).first()
                if existing_review is not None:
                    if not existing_review.can_edit:
                        raise ValidationError(
                            {"detail": "Reviews can only be edited within 24 hours of submission."}
                        )
                    existing_review.rating = item["rating"]
                    existing_review.tags = item["tags"]
                    existing_review.comment = item["comment"]
                    existing_review.save(update_fields=["rating", "tags", "comment", "updated_at"])
                    saved_reviews.append(existing_review)
                    touched_profile_ids.add(profile.id)
                else:
                    review = PartnerReview.objects.create(
                        assignment=assignment,
                        project=project,
                        reviewer=request.user,
                        partner=assignment.partner,
                        vendor_profile=profile,
                        rating=item["rating"],
                        tags=item["tags"],
                        comment=item["comment"],
                    )
                    saved_reviews.append(review)
                    touched_profile_ids.add(profile.id)

                    stars = "★" * review.rating
                    create_notification(
                        recipient_id=assignment.partner_id,
                        category=NotificationCategory.PROJECT_REQUEST,
                        title=f"{host_name} rated you {review.rating}/5 ({stars}) for {project.project_name}",
                        message=(
                            review.comment[:160]
                            if review.comment
                            else (
                                f"Tags: {', '.join(review.tags)}"
                                if review.tags
                                else f"Verified review received for {assignment.service_type}."
                            )
                        ),
                        link=f"/vendors/{profile.id}",
                        metadata={
                            "review_id": str(review.id),
                            "project_id": str(project.id),
                            "rating": review.rating,
                        },
                    )

            for profile_id in touched_profile_ids:
                recalculate_vendor_profile_rating(profile_id)

        hydrated = (
            PartnerReview.objects.filter(id__in=[r.id for r in saved_reviews])
            .select_related("project", "assignment", "reviewer", "partner", "vendor_profile")
        )
        return Response(
            {"reviews": PartnerReviewSerializer(hydrated, many=True).data},
            status=status.HTTP_201_CREATED,
        )


class EventProjectReviewUpdateView(APIView):
    """
    Allows an event host to edit a submitted partner review within 24 hours.
    """
    permission_classes = [permissions.IsAuthenticated, IsProjectOwnerOrStaff]

    @extend_schema(
        tags=["Partner Reviews"],
        summary="Edit a partner review within the 24-hour edit window",
    )
    def patch(self, request: Request, id: Any, review_id: Any) -> Response:
        project = get_object_or_404(EventProject, id=id)
        self.check_object_permissions(request, project)

        review = get_object_or_404(
            PartnerReview.objects.select_related(
                "project", "assignment", "reviewer", "partner", "vendor_profile"
            ),
            id=review_id,
            project=project,
        )
        if review.reviewer_id != request.user.pk:
            raise PermissionDenied("Only the reviewer can edit this rating.")

        if not review.can_edit:
            return Response(
                {"detail": "This review can no longer be edited (the 24-hour edit window has expired)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = PartnerReviewUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            review.rating = data["rating"]
            review.tags = data["tags"]
            review.comment = data["comment"]
            review.save(update_fields=["rating", "tags", "comment", "updated_at"])
            recalculate_vendor_profile_rating(review.vendor_profile_id)

        return Response(PartnerReviewSerializer(review).data, status=status.HTTP_200_OK)


class HostPendingReviewsView(APIView):
    """
    Lists wrapped-up or completed events owned by the authenticated host that still
    have unrated confirmed/completed partners, and syncs post-event bell reminders.
    """
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Partner Reviews"],
        summary="List past/completed events with unrated partners for the current host",
    )
    def get(self, request: Request) -> Response:
        sync_post_event_rating_notifications(request.user)
        groups = get_host_pending_review_groups(request.user)
        total_pending = sum(g["pending_count"] for g in groups)
        return Response(
            {
                "total_pending_count": total_pending,
                "events": groups,
            },
            status=status.HTTP_200_OK,
            headers={"Cache-Control": "private, no-store"},
        )


class VendorPublicReviewsView(APIView):
    """
    Public endpoint returning rating summary, star breakdown, top quick-tags,
    and verified reviews for a Vendor or Event Manager profile.
    """
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Partner Reviews"],
        summary="Get verified reviews and rating breakdown for a vendor or event manager",
    )
    def get(self, request: Request, id: Any) -> Response:
        profile = get_object_or_404(
            VendorProfile.objects.select_related("user"),
            id=id,
            user__user_type__in=[UserType.VENDOR, UserType.EVENT_MANAGER],
            user__is_active=True,
        )

        qs = (
            PartnerReview.objects.filter(vendor_profile=profile)
            .select_related("project", "assignment", "reviewer", "partner", "vendor_profile")
            .order_by("-created_at")
        )

        distribution_rows = (
            PartnerReview.objects.filter(vendor_profile=profile)
            .values("rating")
            .annotate(cnt=Count("id"))
        )
        distribution = {str(star): 0 for star in range(1, 6)}
        for row in distribution_rows:
            distribution[str(row["rating"])] = row["cnt"]

        tag_counts: dict[str, int] = {}
        for tags_list in PartnerReview.objects.filter(vendor_profile=profile).values_list("tags", flat=True):
            if isinstance(tags_list, list):
                for tag in tags_list:
                    tag_counts[tag] = tag_counts.get(tag, 0) + 1
        top_tags = [
            {"tag": tag, "count": cnt}
            for tag, cnt in sorted(tag_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:6]
        ]

        try:
            page = max(1, int(request.query_params.get("page", 1)))
        except (TypeError, ValueError):
            page = 1
        try:
            page_size = min(50, max(1, int(request.query_params.get("page_size", 10))))
        except (TypeError, ValueError):
            page_size = 10

        total_count = qs.count()
        total_pages = max(1, (total_count + page_size - 1) // page_size)
        offset = (page - 1) * page_size
        page_items = list(qs[offset : offset + page_size])

        return Response(
            {
                "vendor_id": str(profile.id),
                "average_rating": float(profile.average_rating) if profile.average_rating is not None else None,
                "rating_count": profile.rating_count,
                "distribution": distribution,
                "top_tags": top_tags,
                "count": total_count,
                "current_page": page,
                "total_pages": total_pages,
                "results": PartnerReviewSerializer(page_items, many=True).data,
            },
            status=status.HTTP_200_OK,
            headers={"Cache-Control": "private, no-store"},
        )
