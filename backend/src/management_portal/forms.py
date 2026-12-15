from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import AuthenticationForm, UserCreationForm
from django.db.models import Q

from accounts.models import RoleChoices, UserType
from accounts.partner_categories import CATEGORY_AUDIENCES
from accounts.services import authenticate_account
from .models import PartnerCategory, PartnerPlan
from .policy import is_portal_admin
from .subscriptions import AUDIENCES, checkout_available

User = get_user_model()
ACCOUNT_FIELDS = ("username", "email", "first_name", "last_name", "phone_number", "is_active", "notes")


class PortalAuthenticationForm(AuthenticationForm):
    def clean(self):
        username = self.cleaned_data.get("username")
        password = self.cleaned_data.get("password")
        if username is not None and password:
            self.user_cache = authenticate_account(username, password, self.request, portal_login=True)
            if self.user_cache is None:
                raise self.get_invalid_login_error()
            self.confirm_login_allowed(self.user_cache)
        return self.cleaned_data

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not is_portal_admin(user):
            raise forms.ValidationError("Only superadmins and admin staff can access this portal.", code="not_admin")


class AccountFormMixin:
    def __init__(self, *args, actor, account_type, **kwargs):
        self.actor = actor
        self.account_type = account_type
        super().__init__(*args, **kwargs)
        if (
            self.instance._state.adding
            or not (self.instance.is_superuser or self.instance.is_verified)
            or (self.is_bound and "is_active" not in self.data)
        ):
            self.fields.pop("is_active")
        if account_type in ("CUSTOMER", "VENDOR", "EVENT_MANAGER"):
            for name in ("first_name", "last_name", "email"):
                self.fields[name].required = True
        if self.instance._state.adding:
            self.instance.user_type = account_type
            if account_type == UserType.ADMIN_STAFF:
                self.instance.role = RoleChoices.STAFF
            elif account_type in (UserType.CUSTOMER, UserType.EVENT_MANAGER):
                self.instance.role = RoleChoices.ORGANIZER

    def clean(self):
        cleaned = super().clean()
        if self.instance.pk == self.actor.pk and not cleaned.get("is_active", True):
            raise forms.ValidationError("You cannot deactivate your own account.")
        return cleaned


class InitialPlanField(forms.ModelChoiceField):
    def label_from_instance(self, plan):
        price = f"₹{plan.price:,.2f}" if plan.price else "Free"
        period = "month" if plan.billing_period_months == 1 else f"{plan.billing_period_months} months"
        return f"{plan.name} ({price} / {period})"


class AccountCreateForm(AccountFormMixin, UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = User
        fields = ACCOUNT_FIELDS

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        audience = AUDIENCES.get(self.account_type)
        if audience is None:
            return

        plans = PartnerPlan.objects.filter(audience=audience, is_published=True)
        if checkout_available():
            help_text = "Free plans activate immediately. For a paid plan, the partner completes checkout after signing in."
        else:
            plans = plans.filter(price=0)
            help_text = "Free plans activate immediately. Paid checkout is currently unavailable."

        self.fields["plan_id"] = InitialPlanField(
            queryset=plans,
            label="Subscription plan",
            empty_label="Let the partner choose after signing in",
            required=False,
            help_text=help_text,
        )


class AccountUpdateForm(AccountFormMixin, forms.ModelForm):
    class Meta:
        model = User
        fields = ACCOUNT_FIELDS


def profile_form(resource):
    base = forms.modelform_factory(resource.model, fields=resource.fields)
    audience = CATEGORY_AUDIENCES.get(resource.account_type)
    if not audience:
        return base

    class PartnerProfileForm(base):
        category_ids = forms.ModelMultipleChoiceField(
            queryset=PartnerCategory.objects.none(),
            label="Specialties" if resource.key == "event-managers" else "Service categories",
        )

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            current = list(self.instance.user.partner_categories.filter(**{audience: True}).values_list("pk", flat=True)) if not self.instance._state.adding else []
            self.fields["category_ids"].queryset = PartnerCategory.objects.filter(Q(is_active=True) | Q(pk__in=current), **{audience: True})
            self.initial["category_ids"] = current

    return PartnerProfileForm
