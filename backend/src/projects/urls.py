from django.urls import path

from projects.views import (
    EventMarketplaceDetailView,
    EventMarketplaceEnquiryView,
    EventMarketplaceListView,
    EventMarketplaceQuotaView,
    EventProjectDetailView,
    EventProjectDocumentDeleteView,
    EventProjectLifecycleView,
    EventProjectListCreateView,
    EventProjectReviewCreateView,
    EventProjectReviewUpdateView,
    EventProjectSurveysListView,
    EventVendorBudgetSummaryView,
    EventVendorDetailView,
    EventVendorListCreateView,
    HostPendingReviewsView,
    VendorAssignmentActionView,
    VendorAssignmentListView,
    VendorPublicReviewsView,
)

urlpatterns = [
    path("api/projects/", EventProjectListCreateView.as_view(), name="project_list_create"),
    path("api/projects/pending-reviews/", HostPendingReviewsView.as_view(), name="host_pending_reviews"),
    path("api/projects/<uuid:id>/", EventProjectDetailView.as_view(), name="project_detail"),
    path("api/projects/<uuid:id>/lifecycle/", EventProjectLifecycleView.as_view(), name="project_lifecycle"),
    path("api/projects/<uuid:id>/reviews/", EventProjectReviewCreateView.as_view(), name="project_reviews_create"),
    path(
        "api/projects/<uuid:id>/reviews/<uuid:review_id>/",
        EventProjectReviewUpdateView.as_view(),
        name="project_review_update",
    ),
    path("api/vendors/<uuid:id>/reviews/", VendorPublicReviewsView.as_view(), name="vendor_public_reviews"),
    path("api/projects/<uuid:id>/surveys/", EventProjectSurveysListView.as_view(), name="project_surveys"),
    path(
        "api/projects/<uuid:id>/documents/<uuid:doc_id>/",
        EventProjectDocumentDeleteView.as_view(),
        name="project_document_delete",
    ),
    # Project Vendors
    path("api/projects/<uuid:id>/vendors/", EventVendorListCreateView.as_view(), name="project_vendors"),
    path(
        "api/projects/<uuid:id>/vendors/<uuid:vendor_assignment_id>/",
        EventVendorDetailView.as_view(),
        name="project_vendor_detail",
    ),
    path(
        "api/projects/<uuid:id>/vendors/budget-summary/",
        EventVendorBudgetSummaryView.as_view(),
        name="project_vendors_budget_summary",
    ),
    path(
        "api/vendors/assignments/",
        VendorAssignmentListView.as_view(),
        name="vendor_assignments_list",
    ),
    path(
        "api/vendors/assignments/<uuid:assignment_id>/",
        VendorAssignmentActionView.as_view(),
        name="vendor_assignment_action",
    ),

    # Marketplace
    path("api/event-marketplace/", EventMarketplaceListView.as_view(), name="event_marketplace_list"),
    path("api/event-marketplace/quota/", EventMarketplaceQuotaView.as_view(), name="event_marketplace_quota"),
    path("api/event-marketplace/<uuid:project_id>/",EventMarketplaceDetailView.as_view(),name="event_marketplace_detail"),
    path("api/event-marketplace/<uuid:project_id>/enquiries/", EventMarketplaceEnquiryView.as_view(), name="event_marketplace_enquiries"),
]

