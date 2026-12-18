"""First portal milestone: administrative users, customers, and vendors."""

from dataclasses import dataclass

from accounts.models import CustomerProfile, User, VendorProfile
from .policy import administrative_accounts


@dataclass(frozen=True)
class Resource:
    key: str
    model: type
    title: str
    singular: str
    icon: str
    columns: tuple
    fields: tuple
    search: tuple
    account_type: str

    def queryset(self):
        if self.key == "users":
            return User.objects.filter(administrative_accounts())
        return self.model.objects.select_related("user").prefetch_related("user__partner_categories").filter(
            user__user_type=self.account_type, user__is_staff=False,
            user__is_superuser=False,
        ).exclude(user__role="ADMIN")


RESOURCES = {resource.key: resource for resource in (
    Resource("users", User, "Administrators", "admin staff account", "bi-person-gear",
             (("username", "Username"), ("email", "Email"), ("account_kind", "Access level"), ("is_active", "Active"), ("is_verified", "Verified")),
             ("username", "email", "first_name", "last_name", "phone_number", "is_active", "is_verified", "notes"),
             ("username", "email", "first_name", "last_name", "phone_number"), "ADMIN_STAFF"),
    Resource("customers", CustomerProfile, "Event Hosts", "event host", "bi-people",
             (("user__username", "Username"), ("user__email", "Email"), ("company_name", "Company"), ("city", "City"), ("user__is_active", "Active")),
             ("company_name", "gst_number", "pan_number", "industry_type", "designation", "billing_address", "city", "state", "postal_code", "country"),
             ("user__username", "user__email", "user__first_name", "user__last_name", "company_name", "city"), "CUSTOMER"),
    Resource("event-managers", VendorProfile, "Event Managers", "event manager", "bi-calendar-event",
             (("business_name", "Business name"), ("user__email", "Email"), ("city", "City"), ("user__is_active", "Active")),
             ("business_name", "city", "description"), ("business_name", "city", "description", "user__username", "user__email"), "EVENT_MANAGER"),
    Resource("vendors", VendorProfile, "Service Providers", "service provider", "bi-shop",
             (("business_name", "Business"), ("user__email", "Email"), ("service_category_names", "Categories"), ("city", "City"), ("is_verified_vendor", "Verified"), ("user__is_active", "Active")),
             ("business_name", "description", "gst_number", "pan_number", "website", "business_address", "city", "state", "postal_code", "country", "is_verified_vendor", "years_in_business", "service_radius_km"),
             ("business_name", "user__username", "user__email", "city"), "VENDOR"),
)}
