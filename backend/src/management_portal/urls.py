from django.urls import path
from .api import views

app_name = "admin_portal"
urlpatterns = [
    path("login/", views.LoginView.as_view(), name="login"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path("session/", views.SessionView.as_view(), name="session"),
    path("dashboard/", views.DashboardView.as_view(), name="dashboard"),
    path("password/", views.PasswordView.as_view(), name="password"),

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

    # Vendor accounts and businesses.
    path("vendors/", views.ResourceListView.as_view(), {"key": "vendors"}, name="vendor-list"),
    path("vendors/schema/", views.ResourceSchemaView.as_view(), {"key": "vendors"}, name="vendor-schema"),
    path("vendors/<uuid:pk>/", views.ResourceDetailView.as_view(), {"key": "vendors"}, name="vendor-detail"),
    path("vendors/<uuid:pk>/status/", views.ResourceStatusView.as_view(), {"key": "vendors"}, name="vendor-status"),
    path("vendors/<uuid:pk>/password/", views.PasswordView.as_view(), {"key": "vendors"}, name="vendor-password"),
]
