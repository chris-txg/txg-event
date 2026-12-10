"""Explicit JSON representations for portal sessions and server-validated forms."""
from django import forms
from django.utils.html import strip_tags

from management_portal.policy import can_manage_account
from .details import record_details
from management_portal.services import build_forms, display_value, record_account


def session_data(user):
    return {"id": str(user.pk), "username": user.username, "email": user.email,
            "first_name": user.first_name, "last_name": user.last_name, "is_verified": user.is_verified,
            "name": user.get_full_name() or user.username, "is_superuser": user.is_superuser,
            "is_staff": user.is_staff, "user_type": user.user_type}


def row_data(actor, resource, obj):
    account = record_account(resource, obj)
    editable = can_manage_account(actor, account)
    return {"id": str(obj.pk), "name": account.username,
            "values": [display_value(obj, name) for name, label in resource.columns],
            "editable": editable, "can_change_status": editable and account.pk != actor.pk,
            "is_active": account.is_active}


def form_fields(form):
    result = []
    for bound in form:
        field = bound.field
        widget = field.widget
        kind = "text"
        choices = []
        if isinstance(widget, forms.CheckboxInput):
            kind = "checkbox"
        elif isinstance(widget, forms.PasswordInput):
            kind = "password"
        elif isinstance(widget, forms.Select):
            kind = "multiselect" if widget.allow_multiple_selected else "select"
            choices = [{"value": str(value), "label": str(label)} for value, label in field.choices]
        elif isinstance(widget, forms.Textarea):
            kind = "textarea"
        elif isinstance(field, forms.EmailField):
            kind = "email"
        elif isinstance(field, (forms.IntegerField, forms.DecimalField)):
            kind = "number"
        elif isinstance(field, forms.URLField):
            kind = "url"
        value = bound.value()
        if kind == "password":
            value = ""
        elif kind == "checkbox":
            value = bool(value)
        elif kind == "multiselect":
            value = [str(item) for item in (value or [])]
        else:
            value = "" if value is None else str(value)
        result.append({"name": bound.name, "label": str(field.label or bound.name), "type": kind,
                       "required": field.required, "help_text": strip_tags(str(field.help_text)),
                       "choices": choices, "value": value})
    return result


def     editor_data(actor, resource, obj=None):
    account = record_account(resource, obj) if obj else None
    editable = account is None or can_manage_account(actor, account)
    sections = []
    if editable:
        account_form, profile = build_forms(actor, resource, obj)
        sections.append({"key": "account", "title": "Account details", "fields": form_fields(account_form)})
        if profile:
            sections.append({"key": "profile", "title": resource.singular.capitalize() + " details", "fields": form_fields(profile)})
    return {"resource": resource.key, "title": resource.title, "singular": resource.singular,
            "id": str(obj.pk) if obj else None, "editable": editable, "sections": sections,
            "record": record_details(actor, resource, obj),
            "account": session_data(account) | {"is_active": account.is_active} if account else None,
            "can_change_status": obj is not None and editable and account.pk != actor.pk,
            "details": [] if obj is None else [{"label": label, "value": display_value(obj, name)} for name, label in resource.columns]}
