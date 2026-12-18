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

from accounts.models import AuditAction, AuditLog, User, UserType, VendorInquiry
from accounts.permissions import IsNotParticipant
from management_portal.subscriptions import AUDIENCES
from projects.assignment_workflow import PENDING_ASSIGNMENT_STATUSES, change_assignment_status
from projects.marketplace_services import active_partner_subscription, marketplace_quota, with_existing_assignment
from projects.models import EventProject, EventProjectDocument, EventVendor
from projects.permissions import IsMarketplacePartner, IsProjectOwnerOrStaff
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
        context = super().get_serializer_context()
        context["project"] = self.get_project()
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
            "project", "vendor__user", "partner__vendor_profile",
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
            "project", "vendor__user", "partner__vendor_profile",
        ).prefetch_related("partner__partner_categories", "vendor__user__partner_categories")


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
        confirmed_vendors = sum(1 for item in assignments if item.status == EventVendor.BookingStatus.CONFIRMED)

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
            if item.status == EventVendor.BookingStatus.CONFIRMED:
                by_service_type[stype]["confirmed_count"] += 1
            if item.agreed_budget is not None:
                by_service_type[stype]["allocated_budget"] += float(item.agreed_budget)

        return Response(
            {
                "project_id": str(project.id),
                "project_name": project.project_name,
                "estimated_budget_range": project.estimated_budget_range,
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
        change_assignment_status(assignment, new_status, request.user)
        assignment.save(update_fields=["status", "confirmed_by", "confirmed_at", "updated_at"])
        return Response(VendorAssignmentSerializer(assignment).data, status=status.HTTP_200_OK)


class EventMarketplaceListView(generics.ListAPIView):
    permission_classes = (permissions.IsAuthenticated, IsMarketplacePartner)
    serializer_class = EventMarketplaceSerializer
    queryset = EventProject.objects.filter(
        status=EventProject.Status.CREATED,
    ).order_by("-created_at", "id")

    def get_queryset(self):
        filters = EventMarketplaceFiltersSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        lookups = {
            "search": "project_name__icontains",
            "city": "event_city__icontains",
            "date_from": "proposed_date__gte",
            "date_to": "proposed_date__lte",
        }
        queryset = super().get_queryset().filter(**{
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
    queryset = EventProject.objects.filter(status=EventProject.Status.CREATED)

    def get_queryset(self):
        return with_existing_assignment(super().get_queryset(), self.request.user)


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
                    EventProject.objects.select_for_update(), pk=project_id, status=EventProject.Status.CREATED,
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
        except IntegrityError:
            existing = EventVendor.objects.filter(project_id=project_id, partner_id=request.user.pk).first()
            if existing:
                return existing_assignment_response(existing)
            raise

        return Response({
            **EventMarketplaceAssignmentSerializer(assignment).data,
            "quota": EventMarketplaceQuotaSerializer(quota).data,
        }, status=status.HTTP_201_CREATED)
