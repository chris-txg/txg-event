"""Portal operations shared by its JSON API. No templates or admin-site hooks."""
import json
from datetime import date, datetime

from django.core.paginator import Paginator
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import AuditLog, User
from accounts.partner_categories import CATEGORY_AUDIENCES
from accounts.services import queue_verification_email, require_email_verification

from .api.billing import dashboard_revenue
from .api.identifiers import portal_id_lookup
from .forms import AccountCreateForm, AccountUpdateForm, profile_form
from .models import PartnerCategory, PartnerPlan
from .policy import can_manage_account
from .resources import RESOURCES
from .subscriptions import choose_plan


def get_resource(key):
    resource = RESOURCES.get(key)
    if resource is None:
        raise Http404
    return resource


def get_record(key, pk):
    resource = get_resource(key)
    return resource, get_object_or_404(resource.queryset(), pk=pk)


def dashboard_summary(user, params=None):
    counts = [
        {"resource": resource.key, "title": resource.title, "count": resource.queryset().count()}
        for resource in RESOURCES.values() if resource.key != "users" or user.is_superuser
    ]
    recent = {}
    for key in ("customers", "event-managers", "vendors"):
        records = RESOURCES[key].queryset().order_by("-user__created_at")[:6]
        recent[key] = [
            {
                "id": str(obj.pk),
                "name": (obj.user.get_full_name() or obj.user.username) if key == "customers" else obj.business_name,
                "email": obj.user.email,
                "is_active": obj.user.is_active,
            }
            for obj in records
        ]
    data = {"counts": counts, "recent": recent}
    if user.is_superuser:
        data["revenue"] = dashboard_revenue(params)
    return data


def list_records(resource, params):
    queryset = resource.queryset()
    query = params.get("q", "").strip()[:200]
    if query:
        match = Q()
        for field in resource.search:
            match |= Q(**{field + "__icontains": query})
        queryset = queryset.filter(match)

    value = params.get("filter", "")
    filters = []
    if resource.key == "users":
        filters = [("superuser", "Superadmins"), ("staff", "Admin staff")]
        if value == "superuser":
            queryset = queryset.filter(is_superuser=True)
        elif value in ("staff", "admin"):
            queryset = queryset.filter(is_superuser=False)
    elif audience := CATEGORY_AUDIENCES.get(resource.account_type):
        categories = PartnerCategory.objects.filter(is_active=True, **{audience: True})
        filters = [(str(identifier), name) for identifier, name in categories.values_list("pk", "name")]
        if value in dict(filters):
            queryset = queryset.filter(user__partner_categories=value)

    active = params.get("active")
    if active in ("true", "false"):
        active_field = "is_active" if resource.key == "users" else "user__is_active"
        queryset = queryset.filter(**{active_field: active == "true"})
    created_at = "-created_at" if resource.key == "users" else "-user__created_at"
    page = Paginator(queryset.order_by(created_at, "-pk"), 20).get_page(params.get("page"))
    return page, filters


def delete_partner_plan(pk):
    try:
        with transaction.atomic():
            plan = get_object_or_404(PartnerPlan.objects.select_for_update(), **portal_id_lookup(pk))
            # Preserve all records linked to a plan, including past subscriptions.
            for relation in plan._meta.get_fields(include_hidden=True):
                if relation.auto_created and not relation.concrete and (relation.one_to_many or relation.one_to_one):
                    records = relation.related_model._base_manager.db_manager(plan._state.db)
                    if records.filter(**{relation.field.name: plan}).exists():
                        return False
            plan.delete()
    except IntegrityError:
        return False
    return True


def record_account(resource, obj):
    return obj if resource.key == "users" else obj.user


def display_value(obj, path):
    if path == "account_kind":
        return "Superadmin" if obj.is_superuser else "Admin staff"
    if "__" in path:
        name, rest = path.split("__", 1)
        return display_value(getattr(obj, name), rest)
    value = getattr(obj, path)
    if callable(value):
        value = value()
    display = getattr(obj, f"get_{path}_display", None)
    if callable(display):
        return display()
    if value is None or value == "":
        return "?"
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, datetime):
        return timezone.localtime(value).strftime("%d %b %Y, %H:%M")
    if isinstance(value, date):
        return value.strftime("%d %b %Y")
    if isinstance(value, (list, dict)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def record_change(actor, resource, obj, fields):
    AuditLog.objects.create(actor=actor, action="PROFILE_UPDATE", details={
        "source": "management_portal", "resource": resource.key, "object_id": str(obj.pk),
        "fields": [field for field in fields if "password" not in field],
    })


def build_forms(actor, resource, obj=None, data=None, *, lock_account=False):
    account = record_account(resource, obj) if obj else None
    if account and lock_account:
        account = User.objects.select_for_update().get(pk=account.pk)
    if account and not can_manage_account(actor, account):
        raise PermissionDenied("Only superusers can edit privileged accounts.")
    if data is not None and (not isinstance(data, dict) or not isinstance(data.get("account"), dict) or (resource.key != "users" and not isinstance(data.get("profile"), dict))):
        raise ValidationError({"detail": "Provide account and profile objects."})
    form = AccountUpdateForm if obj else AccountCreateForm
    account_form = form(actor=actor, account_type=resource.account_type, instance=account, data=None if data is None else data["account"])
    profile = None if resource.key == "users" else profile_form(resource)(instance=obj, data=None if data is None else data["profile"])
    return account_form, profile


def save_record(actor, resource, obj, data):
    with transaction.atomic():
        account_form, profile = build_forms(actor, resource, obj, data, lock_account=True)
        valid_account = account_form.is_valid()
        valid_profile = profile.is_valid() if profile else True
        if not valid_account or not valid_profile:
            raise ValidationError({"errors": {"account": dict(account_form.errors), "profile": dict(profile.errors) if profile else {}}})

        account = account_form.save(commit=False)
        needs_verification = obj is None or ("email" in account_form.changed_data and not account.is_superuser)
        if needs_verification:
            require_email_verification(account, activate=obj is None or account.is_active or account.activate_on_email_verification)
        account.save()
        if needs_verification:
            queue_verification_email(account)
        if profile:
            was_verified_vendor = bool(getattr(obj, "is_verified_vendor", False)) if obj is not None else False
            obj = profile.save(commit=False)
            obj.user = account
            if resource.key in ("event-managers", "vendors"):
                obj.partner_type = "EVENT_MANAGER" if resource.key == "event-managers" else "SERVICE_PROVIDER"
            obj.save()
            profile.save_m2m()
            if "category_ids" in profile.cleaned_data:
                account.partner_categories.set(profile.cleaned_data["category_ids"])
            if not was_verified_vendor and getattr(obj, "is_verified_vendor", False):
                from accounts.models import NotificationCategory
                from accounts.notifications import create_notification

                create_notification(
                    recipient=account,
                    category=NotificationCategory.ACCOUNT,
                    title="Your business profile is now Verified!",
                    message="An administrator verified your business profile. Your Verified badge is now live in the marketplace.",
                    link="/profile",
                )
        else:
            obj = account
        if plan := account_form.cleaned_data.get("plan_id"):
            try:
                choose_plan(account, plan.pk)
            except Http404 as error:
                raise ValidationError({"errors": {"account": {"plan_id": ["This plan is no longer available."]}}}) from error
        record_change(actor, resource, obj, account_form.changed_data + (profile.changed_data if profile else []))
    return obj


def set_status(actor, key, pk, state):
    resource = get_resource(key)
    with transaction.atomic():
        obj = get_object_or_404(resource.queryset(), pk=pk)
        account = User.objects.select_for_update().get(pk=record_account(resource, obj).pk)
        if account.pk == actor.pk or not can_manage_account(actor, account):
            raise PermissionDenied("You cannot change this account's access.")
        if not isinstance(state, bool):
            raise ValidationError({"is_active": "Provide true or false."})
        if state and not (account.is_superuser or account.is_verified):
            raise ValidationError({"is_active": "Verify the account email before activation."})
        account.is_active = state
        account.activate_on_email_verification = False
        account.save(update_fields=["is_active", "activate_on_email_verification", "updated_at"])
        record_change(actor, resource, obj, ["is_active"])
        if key == "users":
            return account
        obj.user = account
        return obj
