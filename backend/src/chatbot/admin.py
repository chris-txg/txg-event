from django import forms
from django.contrib import admin

from .llm import ENDPOINTS, MODEL_EXAMPLES, ProviderError, encrypt_api_key, parse_endpoint, resolve_endpoint
from .models import AICreditTransaction, AIProviderConfig, AIUsageMetric, ChatSession, ChatTurn, SurveyAIInsight


class AIProviderConfigAdminForm(forms.ModelForm):
    api_key = forms.CharField(
        required=False,
        widget=forms.PasswordInput(render_value=False, attrs={"autocomplete": "new-password"}),
        help_text="Enter API key to save or rotate (stored Fernet-encrypted). Leave blank to keep existing key.",
    )

    class Meta:
        model = AIProviderConfig
        fields = ["name", "is_active", "models_enabled", "provider", "endpoint", "model_name"]

    def clean(self):
        cleaned = super().clean()
        provider = cleaned.get("provider")
        endpoint = resolve_endpoint(provider, cleaned.get("endpoint") or "")
        cleaned["endpoint"] = endpoint

        if not endpoint:
            endpoint = ENDPOINTS.get(provider, "")
            cleaned["endpoint"] = resolve_endpoint(provider, endpoint)

        if cleaned.get("models_enabled"):
            if not cleaned.get("endpoint"):
                self.add_error("endpoint", "Enter a valid HTTPS completions endpoint.")
            else:
                try:
                    parse_endpoint(cleaned["endpoint"])
                except ProviderError as exc:
                    self.add_error("endpoint", str(exc))

            if not cleaned.get("model_name"):
                cleaned["model_name"] = MODEL_EXAMPLES.get(provider, "")

            raw_key = cleaned.get("api_key", "").strip()
            has_existing = bool(self.instance and self.instance.encrypted_api_key)
            if not raw_key and not has_existing:
                self.add_error("api_key", "API key is required when enabling models for the first time.")

        return cleaned

    def save(self, commit=True):
        instance = super().save(commit=False)
        raw_key = self.cleaned_data.get("api_key", "").strip()
        if raw_key:
            instance.encrypted_api_key = encrypt_api_key(raw_key)
        if commit:
            instance.save()
        return instance


@admin.register(AIProviderConfig)
class AIProviderConfigAdmin(admin.ModelAdmin):
    form = AIProviderConfigAdminForm
    list_display = ("name", "provider", "model_name", "is_active", "models_enabled", "updated_at")
    list_filter = ("provider", "is_active", "models_enabled")
    readonly_fields = ("id", "created_at", "updated_at")


class ChatTurnInline(admin.TabularInline):
    model = ChatTurn
    extra = 0
    readonly_fields = ("id", "request_id", "outcome", "metadata", "created_at")
    exclude = ("message", "answer")

    def has_add_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ChatSession)
class ChatSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "survey", "title", "created_at", "updated_at")
    list_select_related = ("user", "survey")
    search_fields = ("id__exact", "user__username", "user__email", "survey__title")
    readonly_fields = ("id", "user", "survey", "created_at", "updated_at")
    inlines = [ChatTurnInline]


@admin.register(ChatTurn)
class ChatTurnAdmin(admin.ModelAdmin):
    list_display = ("id", "session", "outcome", "created_at")
    list_filter = ("outcome", "created_at")
    readonly_fields = ("id", "session", "request_id", "outcome", "metadata", "created_at")
    exclude = ("message", "answer")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(AIUsageMetric)
class AIUsageMetricAdmin(admin.ModelAdmin):
    list_display = (
        "day",
        "provider",
        "model_name",
        "requests",
        "failures",
        "input_tokens",
        "output_tokens",
        "unreported_tokens",
    )
    list_filter = ("provider", "day")
    search_fields = ("model_name",)
    ordering = ("-day", "provider", "model_name")
    readonly_fields = (
        "id",
        "day",
        "provider",
        "model_name",
        "requests",
        "failures",
        "input_tokens",
        "output_tokens",
        "unreported_tokens",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(SurveyAIInsight)
class SurveyAIInsightAdmin(admin.ModelAdmin):
    list_display = (
        "survey",
        "status",
        "feasibility_score",
        "feasibility_verdict",
        "response_count_at_generation",
        "generated_at",
    )
    list_filter = ("status", "generated_at")
    list_select_related = ("survey",)
    search_fields = ("survey__title", "feasibility_verdict", "executive_summary")
    readonly_fields = ("id", "generated_at", "updated_at")


@admin.register(AICreditTransaction)
class AICreditTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "created_at",
        "survey",
        "action",
        "credits_delta",
        "balance_after",
        "input_tokens",
        "output_tokens",
        "weighted_tokens",
        "tokens_estimated",
        "user",
    )
    list_filter = ("action", "tokens_estimated", "created_at")
    list_select_related = ("survey", "user")
    search_fields = ("survey__title", "user__username", "reference_id", "note")
    ordering = ("-created_at",)
    readonly_fields = (
        "id",
        "survey",
        "user",
        "action",
        "credits_delta",
        "balance_after",
        "input_tokens",
        "output_tokens",
        "weighted_tokens",
        "tokens_estimated",
        "reference_id",
        "note",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
