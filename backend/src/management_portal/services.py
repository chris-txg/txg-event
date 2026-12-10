"""Portal operations shared by its JSON API. No templates or admin-site hooks."""
import json
from datetime import date, datetime

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import AuditLog
from .forms import AccountCreateForm, AccountUpdateForm, AdminCreateForm, AdminUpdateForm, profile_form
from .policy import can_manage_account
from .resources import RESOURCES


def get_resource(key):
    resource = RESOURCES.get(key)
    if resource is None:
        raise Http404
    return resource


def get_record(key, pk):
    resource = get_resource(key)
    return resource, get_object_or_404(resource.queryset(), pk=pk)


def record_account(resource, obj):
    return obj if resource.key == "users" else obj.user


def display_value(obj, path):
    if path == "account_kind":
        return "Superuser" if obj.is_superuser else "Admin" if obj.user_type == "ADMIN" or obj.role == "ADMIN" else "Admin staff"
    if "__" in path:
        name, rest = path.split("__", 1)
        return display_value(getattr(obj, name), rest)
    value = getattr(obj, path)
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


def build_forms(actor, resource, obj=None, data=None):
    account = record_account(resource, obj) if obj else None
    if account and not can_manage_account(actor, account):
        raise PermissionDenied("Only superusers can edit privileged accounts.")
    if data is not None and (not isinstance(data, dict) or not isinstance(data.get("account"), dict) or (resource.key != "users" and not isinstance(data.get("profile"), dict))):
        raise ValidationError({"detail": "Provide account and profile objects."})
    create, update = (AdminCreateForm, AdminUpdateForm) if resource.key == "users" else (AccountCreateForm, AccountUpdateForm)
    account_form = (update if obj else create)(actor=actor, account_type=resource.account_type, instance=account, data=None if data is None else data["account"])
    profile = None if resource.key == "users" else profile_form(resource)(instance=obj, data=None if data is None else data["profile"])
    return account_form, profile


def save_record(actor, resource, obj, data):
    account_form, profile = build_forms(actor, resource, obj, data)
    valid_account = account_form.is_valid()
    valid_profile = profile.is_valid() if profile else True
    if not valid_account or not valid_profile:
        raise ValidationError({"errors": {"account": dict(account_form.errors), "profile": dict(profile.errors) if profile else {}}})
    with transaction.atomic():
        account = account_form.save()
        if profile:
            obj = profile.save(commit=False)
            obj.user = account
            obj.save()
            profile.save_m2m()
        else:
            obj = account
        record_change(actor, resource, obj, account_form.changed_data + (profile.changed_data if profile else []))
    return obj


def set_status(actor, key, pk, state):
    resource = get_resource(key)
    with transaction.atomic():
        obj = get_object_or_404(resource.queryset().select_for_update(), pk=pk)
        account = record_account(resource, obj)
        if account.pk == actor.pk or not can_manage_account(actor, account):
            raise PermissionDenied("You cannot change this account's access.")
        if not isinstance(state, bool):
            raise ValidationError({"is_active": "Provide true or false."})
        account.is_active = state
        account.save(update_fields=["is_active", "updated_at"])
        record_change(actor, resource, obj, ["is_active"])
    return obj
