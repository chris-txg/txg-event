from uuid import uuid4

from django.conf import settings
from django.db import models
from django.utils import timezone


class Provider(models.TextChoices):
    OPENAI = "openai", "OpenAI"
    GEMINI = "gemini", "Gemini"
    ANTHROPIC = "anthropic", "Anthropic"
    GROQ = "groq", "Groq"
    XAI = "xai", "xAI (Grok)"
    OPENROUTER = "openrouter", "OpenRouter"
    OTHER = "other", "Other"


class AIProviderConfig(models.Model):
    """
    Stores administrator-configured LLM provider settings and encrypted API credentials.
    """

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    name = models.CharField(max_length=100, default="Default Provider")
    is_active = models.BooleanField(default=True, db_index=True)
    models_enabled = models.BooleanField(
        default=True,
        help_text="If disabled, chatbot falls back to deterministic local statistical analysis.",
    )
    provider = models.CharField(max_length=20, choices=Provider.choices, default=Provider.GEMINI)
    endpoint = models.URLField(
        max_length=500,
        blank=True,
        default="",
        help_text="Optional custom HTTPS completions URL. Leave blank to use the provider's official default.",
    )
    model_name = models.CharField(max_length=200, default="gemini-2.5-flash")
    encrypted_api_key = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "AI Provider Configuration"
        verbose_name_plural = "AI Provider Configurations"
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        state = "Active" if (self.is_active and self.models_enabled) else "Inactive"
        return f"{self.name} ({self.provider}: {self.model_name}) [{state}]"


class ChatSession(models.Model):
    """
    Represents a survey-scoped conversational session between an organizer and the Survey AI Analyst.
    """

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="survey_chat_sessions",
        db_index=True,
    )
    survey = models.ForeignKey(
        "survey.Survey",
        on_delete=models.CASCADE,
        related_name="chat_sessions",
        db_index=True,
    )
    title = models.CharField(max_length=200, blank=True, default="Survey Analysis Chat")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        verbose_name = "Survey Chat Session"
        verbose_name_plural = "Survey Chat Sessions"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=("user", "survey", "-updated_at"), name="chat_user_survey_updated"),
        ]

    def __str__(self) -> str:
        return f"ChatSession {self.id} for Survey {self.survey_id}"


class ChatTurn(models.Model):
    """
    Individual encrypted question/answer turn within a ChatSession.
    """

    class Outcome(models.TextChoices):
        PENDING = "pending", "Pending"
        LOCAL = "local", "Local statistical reply"
        PROVIDER = "provider", "Provider reply"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    session = models.ForeignKey(ChatSession, on_delete=models.CASCADE, related_name="turns", db_index=True)
    request_id = models.UUIDField(default=uuid4)
    message = models.TextField()
    answer = models.TextField(blank=True)
    metadata = models.JSONField(blank=True, default=dict)
    outcome = models.CharField(max_length=12, choices=Outcome.choices, default=Outcome.PENDING, db_index=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        verbose_name = "Chat Turn"
        verbose_name_plural = "Chat Turns"
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=("session", "-created_at"), name="chat_session_recent_turns"),
            models.Index(fields=("session", "outcome", "-created_at"), name="chat_turn_outcome_created"),
        ]
        constraints = [
            models.UniqueConstraint(fields=("session", "request_id"), name="chat_turn_request_once"),
        ]

    def __str__(self) -> str:
        return f"Turn {self.id} ({self.outcome})"


class AIUsageMetric(models.Model):
    """
    Daily aggregated token & request usage metrics per provider and model.
    """

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    day = models.DateField(db_index=True)
    provider = models.CharField(max_length=20)
    model_name = models.CharField(max_length=200, blank=True)
    requests = models.PositiveBigIntegerField(default=0)
    failures = models.PositiveBigIntegerField(default=0)
    input_tokens = models.PositiveBigIntegerField(default=0)
    output_tokens = models.PositiveBigIntegerField(default=0)
    unreported_tokens = models.PositiveBigIntegerField(default=0)

    class Meta:
        verbose_name = "AI Usage Metric"
        verbose_name_plural = "AI Usage Metrics"
        ordering = ["-day", "provider"]
        permissions = [("view_ai_usage", "Can view Survey AI usage")]
        constraints = [
            models.UniqueConstraint(fields=("day", "provider", "model_name"), name="ai_usage_day_provider_model")
        ]

    def __str__(self) -> str:
        return f"{self.day} | {self.provider}:{self.model_name} ({self.requests} reqs)"


class SurveyAIInsight(models.Model):
    """
    Pre-computed executive feasibility, sentiment, themes, and personas generated asynchronously via Celery.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    survey = models.OneToOneField(
        "survey.Survey",
        on_delete=models.CASCADE,
        related_name="ai_insight",
        db_index=True,
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    feasibility_score = models.PositiveIntegerField(null=True, blank=True)
    feasibility_verdict = models.CharField(max_length=120, blank=True, default="")
    executive_summary = models.TextField(blank=True, default="")
    key_opportunities = models.JSONField(default=list, blank=True)
    critical_risks = models.JSONField(default=list, blank=True)
    strategic_recommendations = models.JSONField(default=list, blank=True)
    sentiment_breakdown = models.JSONField(default=dict, blank=True)
    top_themes = models.JSONField(default=list, blank=True)
    audience_personas = models.JSONField(default=list, blank=True)
    error_message = models.TextField(blank=True, default="")
    response_count_at_generation = models.PositiveIntegerField(default=0)
    pending_credits_held = models.PositiveIntegerField(default=0)
    generated_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Survey AI Insight"
        verbose_name_plural = "Survey AI Insights"

    def __str__(self) -> str:
        return f"AI Insight for {self.survey_id} ({self.status})"


class AICreditTransaction(models.Model):
    """
    Append-only immutable audit ledger for all Survey AI credit grants, holds,
    weighted-token settlements, and failure refunds.
    """

    class Action(models.TextChoices):
        GRANT = "grant", "Plan Grant"
        HOLD = "hold", "Credit Hold"
        SETTLE = "settle", "Usage Settlement"
        REFUND = "refund", "Failure Refund"
        ADMIN_ADJUSTMENT = "admin_adjustment", "Admin Adjustment"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    survey = models.ForeignKey(
        "survey.Survey",
        on_delete=models.CASCADE,
        related_name="ai_credit_transactions",
        db_index=True,
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ai_credit_transactions",
        db_index=True,
    )
    action = models.CharField(max_length=24, choices=Action.choices, db_index=True)
    credits_delta = models.IntegerField(help_text="Positive for grants/refunds, negative for holds/settlements")
    balance_after = models.PositiveIntegerField(help_text="Remaining credits on the survey after this transaction")
    input_tokens = models.PositiveIntegerField(default=0)
    output_tokens = models.PositiveIntegerField(default=0)
    weighted_tokens = models.PositiveIntegerField(default=0)
    tokens_estimated = models.BooleanField(default=False)
    reference_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    note = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "AI Credit Transaction"
        verbose_name_plural = "AI Credit Transactions"
        indexes = [
            models.Index(fields=["survey", "-created_at"], name="credit_tx_survey_time_idx"),
        ]

    def save(self, *args, **kwargs) -> None:
        if not self._state.adding:
            raise ValueError("AICreditTransaction records are immutable and cannot be modified.")
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        sign = "+" if self.credits_delta > 0 else ""
        return f"{self.survey_id} | {self.action} ({sign}{self.credits_delta} -> {self.balance_after})"
