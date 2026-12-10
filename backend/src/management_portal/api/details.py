"""Allowlisted, readable record details for the administrative overview pages."""
from management_portal.services import display_value, record_account
from management_portal.policy import is_portal_admin
from accounts.models import AuditLog
from django.utils import timezone


def item(obj, name, label, kind="text"):
    raw = getattr(obj, name)
    value = "Not provided" if raw is None or raw == "" else display_value(obj, name)
    return {"label": label, "value": value, "kind": kind}


def record_details(actor, resource, obj):
    if obj is None:
        return None
    account = record_account(resource, obj)
    name = (obj.business_name or account.username) if resource.key == "vendors" else account.get_full_name() or account.username
    kind = "Superuser" if account.is_superuser else "Administrator" if account.user_type == "ADMIN" or account.role == "ADMIN" else "Admin staff"
    if resource.key == "customers":
        kind = "Corporate customer" if obj.customer_type == "B2B" else "Individual customer"
    elif resource.key == "vendors":
        kind = obj.get_business_category_display()
    contact = {"title": "Personal information" if resource.key == "users" else "Contact information", "fields": [
        {"label": "Full name", "value": account.get_full_name() or "Not provided", "kind": "text"},
        item(account, "username", "Username"), item(account, "email", "Email address", "email"),
        item(account, "phone_number", "Phone number", "phone"),
    ]}
    sections = [contact]
    if resource.key == "users":
        access = {"title": "Administrative access", "fields": [
            {"label": "Access level", "value": kind, "kind": "text"},
            item(account, "user_type", "Account type"), item(account, "role", "Role"),
            item(account, "is_staff", "Django admin access"), item(account, "is_superuser", "Superuser"),
            {"label": "Portal access", "value": "Yes" if is_portal_admin(account) else "No", "kind": "text"},
        ]}
        if actor.is_superuser:
            access["fields"].extend([
                {"label": "Groups", "value": ", ".join(account.groups.order_by("name").values_list("name", flat=True)) or "None assigned", "kind": "text"},
                {"label": "Direct permissions", "value": ", ".join(account.user_permissions.order_by("name").values_list("name", flat=True)) or "None assigned", "kind": "multiline"},
            ])
        sections.append(access)
    elif resource.key == "customers":
        sections.append({"title": "Customer profile", "fields": [
            item(obj, "customer_type", "Customer type"), item(obj, "company_name", "Company name"),
            item(obj, "gst_number", "GSTIN"), item(obj, "pan_number", "PAN"),
            item(obj, "industry_type", "Industry"), item(obj, "designation", "Designation"),
        ]})
        sections.append({"title": "Billing address", "fields": [
            item(obj, "billing_address", "Address", "multiline"), item(obj, "city", "City"),
            item(obj, "state", "State"), item(obj, "postal_code", "Postal code"), item(obj, "country", "Country"),
        ]})
    else:
        sections.append({"title": "Business information", "fields": [
            item(obj, "business_name", "Business name"), item(obj, "business_category", "Service category"),
            item(obj, "description", "Description", "multiline"), item(obj, "website", "Website", "url"),
            item(obj, "gst_number", "GSTIN"), item(obj, "pan_number", "PAN"),
            item(obj, "is_verified_vendor", "Verified business"), item(obj, "years_in_business", "Years in business"),
            item(obj, "service_radius_km", "Service radius (km)"),
        ]})
        sections.append({"title": "Business address", "fields": [
            item(obj, "business_address", "Address", "multiline"), item(obj, "city", "City"),
            item(obj, "state", "State"), item(obj, "postal_code", "Postal code"), item(obj, "country", "Country"),
        ]})
    audit_login = AuditLog.objects.filter(actor=account, action="LOGIN_SUCCESS").order_by("-timestamp").values_list("timestamp", flat=True).first()
    known_logins = [value for value in (account.last_login, audit_login) if value is not None]
    last_sign_in = timezone.localtime(max(known_logins)).strftime("%d %b %Y, %H:%M") if known_logins else "Not provided"
    history = {"title": "Account history", "fields": [
        item(account, "created_at", "Account created"), item(account, "updated_at", "Account updated"),
        {"label": "Last sign in", "value": last_sign_in, "kind": "text"},
    ]}
    sections.append(history)
    return {"name": name, "type_label": kind, "sections": sections}
