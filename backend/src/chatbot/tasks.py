"""Celery asynchronous tasks for deep Survey AI executive analysis."""

import logging
from time import monotonic
from typing import Any

from celery import shared_task
from django.utils import timezone

from survey.models import Survey

from . import ai_model, llm
from .credits import calculate_weighted_credits, refund_credits, settle_credits
from .metrics import elapsed_ms, record_request
from .models import SurveyAIInsight
from .survey_context import build_survey_stats_context, retrieve_survey_responses

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=30,
    rate_limit="30/m",
    time_limit=300,
    soft_time_limit=240,
)
def generate_survey_ai_insight_task(
    self: Any,
    survey_id: str,
    actor_id: str | None = None,
    held_credits: int | None = None,
) -> bool:
    """
    Asynchronously analyzes a survey's statistics and responses to build an
    executive feasibility report, sentiment breakdown, top themes, and personas.
    """
    try:
        survey = Survey.objects.select_related("project", "created_by").get(id=survey_id)
    except Survey.DoesNotExist:
        logger.warning("Survey AI insight aborted: survey %s does not exist.", survey_id)
        return False

    insight, _ = SurveyAIInsight.objects.get_or_create(survey=survey)
    if insight.status not in (SurveyAIInsight.Status.PENDING, SurveyAIInsight.Status.PROCESSING):
        logger.info(
            "Survey AI insight task skipped for survey %s because status is already %s.",
            survey_id,
            insight.status,
        )
        return False

    held = int(insight.pending_credits_held or 0)
    if held_credits is not None and held > 0:
        held = max(held, int(held_credits))
    actor = survey.created_by

    insight.status = SurveyAIInsight.Status.PROCESSING
    insight.error_message = ""
    insight.save(update_fields=["status", "error_message", "updated_at"])

    started = monotonic()
    metrics: dict[str, Any] = {}

    try:
        stats_context = build_survey_stats_context(survey)
        total_responses = stats_context.get("total_responses", 0)
        response_samples = retrieve_survey_responses(survey, limit=50)

        if total_responses == 0:
            if held > 0:
                refund_credits(
                    survey.id,
                    actor,
                    held_amount=held,
                    reference_id=str(insight.id),
                    note="Refund: no survey responses to analyze",
                )
            insight.status = SurveyAIInsight.Status.COMPLETED
            insight.feasibility_score = 0
            insight.feasibility_verdict = "Awaiting Responses"
            insight.executive_summary = "No responses have been submitted to this survey yet. Share the survey link to begin collecting audience data."
            insight.key_opportunities = []
            insight.critical_risks = ["Zero responses collected so far."]
            insight.strategic_recommendations = ["Publish and share your survey URL with your target attendees."]
            insight.sentiment_breakdown = {"positive": 0, "neutral": 100, "negative": 0}
            insight.top_themes = []
            insight.audience_personas = []
            insight.response_count_at_generation = 0
            insight.pending_credits_held = 0
            insight.generated_at = timezone.now()
            insight.save()
            return True

        config = llm.get_active_provider_config()
        if config is None or not config.models_enabled:
            if held > 0:
                refund_credits(
                    survey.id,
                    actor,
                    held_amount=held,
                    reference_id=str(insight.id),
                    note="Refund: AI provider models disabled (statistical summary)",
                )
            insight.status = SurveyAIInsight.Status.COMPLETED
            insight.feasibility_score = 70 if total_responses >= 5 else 50
            insight.feasibility_verdict = "Statistical Summary Only (AI Disabled)"
            insight.executive_summary = (
                f"Collected {total_responses} responses across {len(stats_context.get('questions', []))} questions. "
                "Configure an active AI provider in Admin -> AI Provider Selections (or set GEMINI_API_KEY / XAI_API_KEY) "
                "to unlock deep thematic clustering and persona generation."
            )
            insight.key_opportunities = [f"{total_responses} total responses gathered."]
            insight.critical_risks = []
            insight.strategic_recommendations = ["Enable an AI provider to generate qualitative insights."]
            insight.sentiment_breakdown = {}
            insight.top_themes = []
            insight.audience_personas = []
            insight.response_count_at_generation = total_responses
            insight.pending_credits_held = 0
            insight.generated_at = timezone.now()
            insight.save()
            return True

        metrics.update(provider=config.provider, model_name=config.model_name)
        generated = ai_model.generate_full_survey_insights(
            config, stats_context, response_samples, metrics
        )

        # If the user cancelled while the LLM call was in flight, do not overwrite
        insight.refresh_from_db(fields=["status", "pending_credits_held"])
        if insight.status != SurveyAIInsight.Status.PROCESSING:
            logger.info(
                "Survey AI insight generation discarded for survey %s (status changed to %s).",
                survey_id,
                insight.status,
            )
            return False

        calc = calculate_weighted_credits(metrics)
        settle_credits(
            survey.id,
            actor,
            held_amount=held,
            calc=calc,
            reference_id=str(insight.id),
            note="AI executive insight settlement",
        )

        insight.status = SurveyAIInsight.Status.COMPLETED
        insight.feasibility_score = generated["feasibility_score"]
        insight.feasibility_verdict = generated["feasibility_verdict"]
        insight.executive_summary = generated["executive_summary"]
        insight.key_opportunities = generated["key_opportunities"]
        insight.critical_risks = generated["critical_risks"]
        insight.strategic_recommendations = generated["strategic_recommendations"]
        insight.sentiment_breakdown = generated["sentiment_breakdown"]
        insight.top_themes = generated["top_themes"]
        insight.audience_personas = generated["audience_personas"]
        insight.response_count_at_generation = total_responses
        insight.pending_credits_held = 0
        insight.generated_at = timezone.now()
        insight.error_message = ""
        insight.save()

        metrics["elapsed_ms"] = elapsed_ms(started)
        record_request(metrics)
        logger.info("Successfully generated SurveyAIInsight for survey %s", survey_id)
        from accounts.models import NotificationCategory
        from accounts.notifications import create_notification

        create_notification(
            recipient=survey.created_by,
            category=NotificationCategory.SURVEY,
            title=f"AI Executive Insights ready: {survey.title}",
            message=f"Feasibility score {insight.feasibility_score}/100 ({insight.feasibility_verdict}). Click to view the full AI report.",
            link=f"/surveys?tab=analytics&surveyId={survey.id}",
            metadata={"survey_id": str(survey.id)},
        )
        return True

    except llm.ProviderError as exc:
        metrics["failed"] = True
        metrics["elapsed_ms"] = elapsed_ms(started)
        record_request(metrics)
        logger.warning("Transient LLM error during SurveyAIInsight generation for %s: %s", survey_id, exc)
        if self.request.retries < self.max_retries:
            countdown = (2 ** self.request.retries) * 15
            raise self.retry(exc=exc, countdown=countdown)
        if held > 0:
            refund_credits(
                survey.id,
                actor,
                held_amount=held,
                reference_id=str(insight.id),
                note=f"Refund on insight failure ({type(exc).__name__})",
            )
        insight.status = SurveyAIInsight.Status.FAILED
        insight.pending_credits_held = 0
        insight.error_message = str(exc)
        insight.save(update_fields=["status", "pending_credits_held", "error_message", "updated_at"])
        from accounts.models import NotificationCategory
        from accounts.notifications import create_notification

        create_notification(
            recipient=survey.created_by,
            category=NotificationCategory.SURVEY,
            title=f"AI Insights failed: {survey.title}",
            message="AI Executive Insights could not be generated. Any held credits were refunded.",
            link=f"/surveys?tab=analytics&surveyId={survey.id}",
            metadata={"survey_id": str(survey.id)},
        )
        return False

    except Exception as exc:
        logger.exception("Failed generating SurveyAIInsight for survey %s: %s", survey_id, exc)
        if held > 0:
            refund_credits(
                survey.id,
                actor,
                held_amount=held,
                reference_id=str(insight.id),
                note=f"Refund on insight error ({type(exc).__name__})",
            )
        insight.status = SurveyAIInsight.Status.FAILED
        insight.pending_credits_held = 0
        insight.error_message = str(exc)[:500]
        insight.save(update_fields=["status", "pending_credits_held", "error_message", "updated_at"])
        from accounts.models import NotificationCategory
        from accounts.notifications import create_notification

        create_notification(
            recipient=survey.created_by,
            category=NotificationCategory.SURVEY,
            title=f"AI Insights failed: {survey.title}",
            message="AI Executive Insights encountered an error. Any held credits were refunded.",
            link=f"/surveys?tab=analytics&surveyId={survey.id}",
            metadata={"survey_id": str(survey.id)},
        )
        return False
