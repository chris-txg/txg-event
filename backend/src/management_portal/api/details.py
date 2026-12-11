"""Allowlisted, readable record details for the administrative overview pages."""
from django.utils import timezone

from accounts.models import AuditLog
from core.model_identifiers import PortalIdentifiedModel
from management_portal.policy import is_portal_admin
from management_portal.services import display_value, record_account
from management_portal.subscriptions import is_valid_subscription, open_subscriptions


def item(obj, name, label, kind="text"):
    raw = getattr(obj, name)
    value = "Not provided" if raw is None or raw == "" else display_value(obj, name)
    return {"label": label, "value": value, "kind": kind}


def record_details(actor, resource, obj):
    if obj is None:
        return None
    account = record_account(resource, obj)
    name = (obj.business_name or account.username) if resource.key in ("vendors", "event-managers") else account.get_full_name() or account.username
    kind = "Superadmin" if account.is_superuser else "Admin staff"
    if resource.key == "customers":
        kind = "Event Host"
    elif resource.key == "event-managers":
        kind = "Event Manager"
    elif resource.key == "vendors":
        kind = "Service Provider"
    contact = {"title": "Personal information" if resource.key == "users" else "Contact information", "fields": [
        {"label": "Full name", "value": account.get_full_name() or "Not provided", "kind": "text"},
        item(account, "username", "Username"), item(account, "email", "Email address", "email"),
        item(account, "phone_number", "Phone number", "phone"),
    ]}
    if isinstance(obj, PortalIdentifiedModel) and obj.legacy_id is not None:
        contact["fields"].insert(0, item(obj, "legacy_id", "Profile ID"))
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
        sections.append({"title": "Host profile", "fields": [
            item(obj, "company_name", "Company name"),
            item(obj, "gst_number", "GSTIN"), item(obj, "pan_number", "PAN"),
            item(obj, "industry_type", "Industry"), item(obj, "designation", "Designation"),
        ]})
        sections.append({"title": "Billing address", "fields": [
            item(obj, "billing_address", "Address", "multiline"), item(obj, "city", "City"),
            item(obj, "state", "State"), item(obj, "postal_code", "Postal code"), item(obj, "country", "Country"),
        ]})
    elif resource.key == "event-managers":
        sections.append({"title": "Business information", "fields": [
            item(obj, "business_name", "Business name"), item(obj, "city", "City"),
        ]})
    else:
        sections.append({"title": "Business information", "fields": [
            item(obj, "business_name", "Business name"), item(obj, "service_category_names", "Service categories"),
            item(obj, "description", "Description", "multiline"), item(obj, "website", "Website", "url"),
            item(obj, "gst_number", "GSTIN"), item(obj, "pan_number", "PAN"),
            item(obj, "is_verified_vendor", "Verified business"), item(obj, "years_in_business", "Years in business"),
            item(obj, "service_radius_km", "Service radius (km)"),
        ]})
        sections.append({"title": "Business address", "fields": [
            item(obj, "business_address", "Address", "multiline"), item(obj, "city", "City"),
            item(obj, "state", "State"), item(obj, "postal_code", "Postal code"), item(obj, "country", "Country"),
        ]})
    if actor.is_superuser and resource.key in ("event-managers", "vendors"):
        subscriptions = list(open_subscriptions(account).select_related("plan"))
        subscription = next((entry for entry in subscriptions if is_valid_subscription(entry)), None)
        subscription = subscription or next(iter(subscriptions), None)
        if subscription:
            status = "Active for testing" if subscription.is_test else subscription.get_status_display()
            if subscription.status == "active" and not is_valid_subscription(subscription):
                status = "Paid period ended"
            fields = [
                item(subscription, "plan_name", "Plan"),
                {"label": "Status", "value": status, "kind": "text"},
            ]
            if subscription.plan.legacy_id is not None:
                fields.insert(0, item(subscription.plan, "legacy_id", "Plan ID"))
        else:
            fields = [{"label": "Status", "value": "No plan selected", "kind": "text"}]
        sections.append({"title": "Subscription", "fields": fields})
    audit_login = AuditLog.objects.filter(actor=account, action="LOGIN_SUCCESS").order_by("-timestamp").values_list("timestamp", flat=True).first()
    known_logins = [value for value in (account.last_login, audit_login) if value is not None]
    last_sign_in = timezone.localtime(max(known_logins)).strftime("%d %b %Y, %H:%M") if known_logins else "Not provided"
    history = {"title": "Account history", "fields": [
        item(account, "created_at", "Account created"), item(account, "updated_at", "Account updated"),
        {"label": "Last sign in", "value": last_sign_in, "kind": "text"},
    ]}
    sections.append(history)
    return {"name": name, "type_label": kind, "sections": sections}
