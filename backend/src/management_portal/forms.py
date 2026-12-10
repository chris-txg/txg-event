from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import AuthenticationForm, UserCreationForm

from .policy import is_portal_admin

User = get_user_model()
ACCOUNT_FIELDS = ("username", "email", "first_name", "last_name", "phone_number", "is_active", "is_verified", "notes")


class PortalAuthenticationForm(AuthenticationForm):
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not is_portal_admin(user):
            raise forms.ValidationError("Only administrators and superusers can access this portal.", code="not_admin")


class AccountFormMixin:
    def __init__(self, *args, actor, account_type, **kwargs):
        self.actor = actor
        self.account_type = account_type
        super().__init__(*args, **kwargs)
        if account_type in ("CUSTOMER", "VENDOR"):
            for name in ("first_name", "last_name", "email"):
                self.fields[name].required = True
        if self.instance._state.adding:
            self.instance.user_type = account_type
            self.instance.role = "ADMIN" if account_type == "ADMIN" else "ATTENDEE"

    def clean(self):
        cleaned = super().clean()
        if self.instance.pk == self.actor.pk and not cleaned.get("is_active", True):
            raise forms.ValidationError("You cannot deactivate your own account.")
        return cleaned


class AccountCreateForm(AccountFormMixin, UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = User
        fields = ACCOUNT_FIELDS


class AccountUpdateForm(AccountFormMixin, forms.ModelForm):
    class Meta:
        model = User
        fields = ACCOUNT_FIELDS


class AdminFormMixin:
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if not self.actor.is_superuser:
            for name in ("is_staff", "groups", "user_permissions"):
                self.fields.pop(name, None)
        else:
            self.fields["is_staff"].label = "Django admin access"
            self.fields["is_staff"].help_text = "Allow access to the original Django admin. Portal access requires an Admin account or superuser status."

    def clean(self):
        cleaned = super().clean()
        if self.instance.pk == self.actor.pk and self.actor.is_staff and not cleaned.get("is_staff", True):
            raise forms.ValidationError("You cannot remove your own Django admin access.")
        return cleaned


class AdminCreateForm(AdminFormMixin, AccountCreateForm):
    class Meta(AccountCreateForm.Meta):
        fields = ACCOUNT_FIELDS + ("is_staff", "groups", "user_permissions")


class AdminUpdateForm(AdminFormMixin, AccountUpdateForm):
    class Meta(AccountUpdateForm.Meta):
        fields = ACCOUNT_FIELDS + ("is_staff", "groups", "user_permissions")


def profile_form(resource):
    base = forms.modelform_factory(resource.model, fields=resource.fields)
    if resource.key != "customers":
        return base

    class CustomerForm(base):
        def clean(self):
            cleaned = super().clean()
            if cleaned.get("customer_type") == "B2B":
                if not cleaned.get("company_name"):
                    self.add_error("company_name", "Company name is required for a business customer.")
                if not cleaned.get("gst_number"):
                    self.add_error("gst_number", "GSTIN is required for a business customer.")
            return cleaned

    return CustomerForm
