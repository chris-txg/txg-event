from django.urls import path

from . import views
from .api.serializers import PartnerCategorySerializer, PartnerPlanSerializer

app_name = "admin_portal"
urlpatterns = [
    path("login/", views.LoginView.as_view(), name="login"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path("session/", views.SessionView.as_view(), name="session"),
    path("dashboard/", views.DashboardView.as_view(), name="dashboard"),
    path("password/", views.PasswordView.as_view(), name="password"),
    path("payments/", views.BillingView.as_view(), name="payments"),
    path("payments/<uuid:pk>/", views.BillingView.as_view(), name="payment-detail"),
    path("reports/", views.ReportsView.as_view(), name="reports"),

    path("marketplace-setup/", views.MarketplaceSettingsView.as_view(), name="marketplace-setup"),
    path("marketplace-setup/host-pricing/", views.HostPricingView.as_view(), name="host-pricing"),
    path("marketplace-setup/partner-plans/", views.MarketplaceSettingsItemView.as_view(serializer_class=PartnerPlanSerializer, http_method_names=["post", "options"]), name="plan-create"),
    path("marketplace-setup/partner-plans/<uuid:pk>/", views.PartnerPlanDetailView.as_view(), name="plan-update"),
    path("marketplace-setup/partner-plans/<int:pk>/", views.PartnerPlanDetailView.as_view(), name="plan-update"),
    path("marketplace-setup/services-and-specialties/", views.MarketplaceSettingsItemView.as_view(serializer_class=PartnerCategorySerializer, http_method_names=["post", "options"]), name="category-create"),
    path("marketplace-setup/services-and-specialties/<uuid:pk>/", views.MarketplaceSettingsItemView.as_view(serializer_class=PartnerCategorySerializer, http_method_names=["patch", "options"]), name="category-update"),
    path("marketplace-setup/services-and-specialties/<int:pk>/", views.MarketplaceSettingsItemView.as_view(serializer_class=PartnerCategorySerializer, http_method_names=["patch", "options"]), name="category-update"),

    # Administrative users.
    path("users/", views.ResourceListView.as_view(), {"key": "users"}, name="user-list"),
    path("users/schema/", views.ResourceSchemaView.as_view(), {"key": "users"}, name="user-schema"),
    path("users/<uuid:pk>/", views.ResourceDetailView.as_view(), {"key": "users"}, name="user-detail"),
    path("users/<uuid:pk>/status/", views.ResourceStatusView.as_view(), {"key": "users"}, name="user-status"),
    path("users/<uuid:pk>/password/", views.PasswordView.as_view(), {"key": "users"}, name="user-password"),

    # Customer accounts and profiles.
    path("customers/", views.ResourceListView.as_view(), {"key": "customers"}, name="customer-list"),
    path("customers/schema/", views.ResourceSchemaView.as_view(), {"key": "customers"}, name="customer-schema"),
    path("customers/<uuid:pk>/", views.ResourceDetailView.as_view(), {"key": "customers"}, name="customer-detail"),
    path("customers/<uuid:pk>/status/", views.ResourceStatusView.as_view(), {"key": "customers"}, name="customer-status"),
    path("customers/<uuid:pk>/password/", views.PasswordView.as_view(), {"key": "customers"}, name="customer-password"),

    path("event-managers/", views.ResourceListView.as_view(), {"key": "event-managers"}, name="event-manager-list"),
    path("event-managers/schema/", views.ResourceSchemaView.as_view(), {"key": "event-managers"}, name="event-manager-schema"),
    path("event-managers/<uuid:pk>/", views.ResourceDetailView.as_view(), {"key": "event-managers"}, name="event-manager-detail"),
    path("event-managers/<uuid:pk>/status/", views.ResourceStatusView.as_view(), {"key": "event-managers"}, name="event-manager-status"),
    path("event-managers/<uuid:pk>/password/", views.PasswordView.as_view(), {"key": "event-managers"}, name="event-manager-password"),

    # Vendor accounts and businesses.
    path("vendors/", views.ResourceListView.as_view(), {"key": "vendors"}, name="vendor-list"),
    path("vendors/schema/", views.ResourceSchemaView.as_view(), {"key": "vendors"}, name="vendor-schema"),
    path("vendors/<uuid:pk>/", views.ResourceDetailView.as_view(), {"key": "vendors"}, name="vendor-detail"),
    path("vendors/<uuid:pk>/status/", views.ResourceStatusView.as_view(), {"key": "vendors"}, name="vendor-status"),
    path("vendors/<uuid:pk>/password/", views.PasswordView.as_view(), {"key": "vendors"}, name="vendor-password"),
]

for key in ("event-projects", "vendor-inquiries", "surveys", "survey-responses", "activity-logs"):
    urlpatterns += [
        path(f"{key}/", views.OperationsView.as_view(), {"key": key}, name=f"{key}-list"),
        path(f"{key}/<uuid:pk>/", views.OperationsView.as_view(), {"key": key}, name=f"{key}-detail"),
    ]

for key in ("survey-pricing", "coupons"):
    urlpatterns += [
        path(f"{key}/", views.SurveySettingsView.as_view(http_method_names=["get", "post", "head", "options"]), {"key": key}, name=f"{key}-list"),
        path(f"{key}/schema/", views.SurveySettingsSchemaView.as_view(), {"key": key}, name=f"{key}-schema"),
        path(f"{key}/<uuid:pk>/", views.SurveySettingsView.as_view(http_method_names=["get", "patch", "head", "options"]), {"key": key}, name=f"{key}-detail"),
        path(f"{key}/<uuid:pk>/schema/", views.SurveySettingsSchemaView.as_view(), {"key": key}, name=f"{key}-edit-schema"),
    ]
