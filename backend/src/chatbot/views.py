import logging
from time import monotonic
from typing import Any

from django.core.cache import cache
from django.db import DatabaseError, transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables
from drf_spectacular.utils import OpenApiResponse, extend_schema
from redis.exceptions import RedisError
from rest_framework import generics, permissions, status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from survey.models import Survey
from survey.permissions import IsSurveyOwnerOrStaff

from . import llm
from .ai_model import InvalidAIResponse
from .answers import answer_survey_question
from .credits import (
    InsufficientAICreditsError,
    calculate_weighted_credits,
    get_credit_summary,
    refund_credits,
    reserve_credits,
    settle_credits,
)
from .llm import ProviderError
from .metrics import elapsed_ms, record_request, stage
from .models import AICreditTransaction, ChatSession, SurveyAIInsight
from .serializers import (
    AICreditTransactionSerializer,
    ChatSessionListSerializer,
    SurveyAIInsightSerializer,
    SurveyChatRequestSerializer,
)
from .sessions import (
    InvalidConversation,
    begin_turn,
    finish_turn,
    get_session_transcript,
    load_history,
    purge_expired,
)
from .tasks import generate_survey_ai_insight_task

logger = logging.getLogger(__name__)
MAX_CHAT_REQUESTS_PER_MINUTE = 20


def _check_rate_limit(user_id: Any) -> bool:
    """
    Sliding/fixed 60-second Redis counter per user.
    Returns True if allowed, False if rate limit exceeded.
    """
    cache_key = f"chatbot:ratelimit:{user_id}"
    try:
        added = cache.add(cache_key, 1, timeout=60)
        if added:
            return True
        current = cache.incr(cache_key)
        return int(current) <= MAX_CHAT_REQUESTS_PER_MINUTE
    except (RedisError, OSError, ValueError):
        # Do not hard-block if Redis cache is unreachable during local dev
        return True


class SurveyChatView(APIView):
    """
    Interactive AI Q&A scoped to a specific survey's aggregated analytics and responses.
    """

    permission_classes = [permissions.IsAuthenticated, IsSurveyOwnerOrStaff]

    @sensitive_variables()
    @extend_schema(
        tags=["Survey AI Chatbot"],
        summary="Ask AI Chatbot about a survey's analytics and responses",
        request=SurveyChatRequestSerializer,
        responses={
            status.HTTP_200_OK: OpenApiResponse(description="Grounded AI answer with evidence & follow-ups"),
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="Invalid question or session"),
            status.HTTP_403_FORBIDDEN: OpenApiResponse(description="Not survey owner"),
            status.HTTP_402_PAYMENT_REQUIRED: OpenApiResponse(description="AI credits exhausted"),
            status.HTTP_429_TOO_MANY_REQUESTS: OpenApiResponse(description="Rate limit exceeded"),
        },
    )
    def post(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey.objects.select_related("project"), id=survey_id)
        self.check_object_permissions(request, survey)

        if not _check_rate_limit(request.user.id):
            return Response(
                {"detail": "Too many chat requests. Please wait a minute before asking again."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = SurveyChatRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = serializer.validated_data["message"]
        session_id = serializer.validated_data.get("session_id")

        config = llm.get_active_provider_config()
        uses_llm = bool(config and config.models_enabled)
        held_amount = 0
        credit_balance = get_credit_summary(survey)

        if uses_llm:
            try:
                credit_balance, held_amount = reserve_credits(
                    survey.id,
                    request.user,
                    min_hold=1,
                    note="AI chat turn hold",
                )
            except InsufficientAICreditsError as exc:
                return Response(
                    {
                        "detail": str(exc),
                        "code": "AI_CREDITS_EXHAUSTED",
                        "ai_credits": exc.balance,
                    },
                    status=status.HTTP_402_PAYMENT_REQUIRED,
                )

        received = timezone.now()
        started = monotonic()
        metrics: dict[str, Any] = {}

        try:
            active_session_id, turn_id, _ = begin_turn(
                session_id=session_id,
                user_id=request.user.id,
                survey_id=survey.id,
                message=question,
                received=received,
            )
        except InvalidConversation as exc:
            if held_amount > 0:
                refund_credits(
                    survey.id,
                    request.user,
                    held_amount=held_amount,
                    note="Refund: invalid conversation session",
                )
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        response_status = status.HTTP_200_OK
        calc_meta: dict[str, Any] = {
            "weighted_tokens": 0,
            "tokens_estimated": False,
            "calculated_credits": 0,
        }
        try:
            with stage(metrics, "history"):
                history = load_history(active_session_id, request.user.id, turn_id, received)
                metrics["history"] = {
                    "exchanges": len(history.exchanges),
                    "bytes": history.serialized_bytes,
                    "omitted": history.omitted,
                }
            result = answer_survey_question(survey, question, metrics, history=history)
        except (DatabaseError, ProviderError, InvalidAIResponse) as exc:
            logger.warning("Survey chatbot unavailable for survey %s (%s: %s)", survey.id, type(exc).__name__, exc)
            if held_amount > 0:
                credit_balance = refund_credits(
                    survey.id,
                    request.user,
                    held_amount=held_amount,
                    reference_id=str(turn_id),
                    note=f"Refund on chat failure ({type(exc).__name__})",
                )
            metrics["failed"] = True
            metrics["error"] = type(exc).__name__
            result = {
                "error": "Survey AI Analyst could not complete this request right now. Please try again shortly."
            }
            response_status = status.HTTP_503_SERVICE_UNAVAILABLE
        else:
            if held_amount > 0:
                if result.get("mode") == "provider":
                    calc = calculate_weighted_credits(metrics)
                    credit_balance = settle_credits(
                        survey.id,
                        request.user,
                        held_amount=held_amount,
                        calc=calc,
                        reference_id=str(turn_id),
                        note="AI chat turn settlement",
                    )
                    calc_meta = {
                        "weighted_tokens": calc.weighted_tokens,
                        "tokens_estimated": calc.tokens_estimated,
                        "calculated_credits": calc.credits,
                    }
                else:
                    credit_balance = refund_credits(
                        survey.id,
                        request.user,
                        held_amount=held_amount,
                        reference_id=str(turn_id),
                        note="Refund: answered in local statistical mode",
                    )

        metrics["elapsed_ms"] = elapsed_ms(started)
        finish_turn(turn_id, result, metrics)
        purge_expired()

        try:
            record_request(metrics)
        except DatabaseError as error:
            logger.warning("Chatbot usage recording failed (%s)", type(error).__name__)

        if response_status == status.HTTP_200_OK:
            payload = {
                "session_id": str(active_session_id),
                "turn_id": str(turn_id),
                **result,
                "ai_credits": {
                    **credit_balance,
                    **calc_meta,
                },
                "elapsed_ms": metrics["elapsed_ms"],
            }
            return Response(payload, status=status.HTTP_200_OK)

        return Response(
            {
                **result,
                "ai_credits": credit_balance,
            },
            status=response_status,
        )


class SurveyChatSessionListView(generics.ListAPIView):
    """
    Lists past encrypted chat sessions for a specific survey belonging to the current user.
    """

    permission_classes = [permissions.IsAuthenticated, IsSurveyOwnerOrStaff]
    serializer_class = ChatSessionListSerializer

    def get_survey(self) -> Survey:
        survey = get_object_or_404(Survey, id=self.kwargs["survey_id"])
        self.check_object_permissions(self.request, survey)
        return survey

    @extend_schema(
        tags=["Survey AI Chatbot"],
        summary="List chat sessions for a survey",
    )
    def get_queryset(self) -> Any:
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return ChatSession.objects.none()
        survey = self.get_survey()
        return (
            ChatSession.objects.filter(survey=survey, user=self.request.user)
            .annotate(turn_count=Count("turns"))
            .order_by("-updated_at")
        )


class SurveyChatSessionDetailView(APIView):
    """
    Retrieve decrypted message history for a survey chat session or delete it.
    """

    permission_classes = [permissions.IsAuthenticated, IsSurveyOwnerOrStaff]

    def _get_session(self, request: Request, survey_id: Any, session_id: Any) -> ChatSession:
        survey = get_object_or_404(Survey, id=survey_id)
        self.check_object_permissions(request, survey)
        return get_object_or_404(ChatSession, id=session_id, survey=survey, user=request.user)

    @extend_schema(
        tags=["Survey AI Chatbot"],
        summary="Get decrypted transcript for a survey chat session",
    )
    def get(self, request: Request, survey_id: Any, session_id: Any) -> Response:
        session = self._get_session(request, survey_id, session_id)
        turns = get_session_transcript(session)
        return Response(
            {
                "id": str(session.id),
                "survey_id": str(session.survey_id),
                "title": session.title,
                "created_at": session.created_at.isoformat(),
                "updated_at": session.updated_at.isoformat(),
                "turns": turns,
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Survey AI Chatbot"],
        summary="Delete a survey chat session and its encrypted transcript",
        responses={status.HTTP_204_NO_CONTENT: OpenApiResponse(description="Session deleted")},
    )
    def delete(self, request: Request, survey_id: Any, session_id: Any) -> Response:
        session = self._get_session(request, survey_id, session_id)
        session.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SurveyAIInsightView(APIView):
    """
    GET: Fetch the latest Celery-generated AI executive insight for a survey.
    POST: Trigger asynchronous Celery regeneration of feasibility, themes, and personas.
    """

    permission_classes = [permissions.IsAuthenticated, IsSurveyOwnerOrStaff]

    @extend_schema(
        tags=["Survey AI Insights"],
        summary="Get AI executive insights for a survey",
        responses={
            status.HTTP_200_OK: SurveyAIInsightSerializer,
            status.HTTP_404_NOT_FOUND: OpenApiResponse(description="No insights generated yet"),
        },
    )
    def get(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey, id=survey_id)
        self.check_object_permissions(request, survey)

        insight = SurveyAIInsight.objects.select_related("survey").filter(survey=survey).first()
        if not insight:
            return Response(
                {
                    "survey_id": str(survey.id),
                    "status": "not_generated",
                    "detail": "AI insights have not been generated yet. Send POST to trigger generation.",
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = SurveyAIInsightSerializer(insight)
        return Response(
            {
                **serializer.data,
                "ai_credits": get_credit_summary(survey),
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Survey AI Insights"],
        summary="Trigger asynchronous Celery generation of Survey AI Insights",
        responses={
            status.HTTP_200_OK: SurveyAIInsightSerializer,
            status.HTTP_202_ACCEPTED: SurveyAIInsightSerializer,
            status.HTTP_402_PAYMENT_REQUIRED: OpenApiResponse(description="AI credits exhausted"),
        },
    )
    def post(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey, id=survey_id)
        self.check_object_permissions(request, survey)

        current_responses = survey.responses.count()
        existing = SurveyAIInsight.objects.select_related("survey").filter(survey=survey).first()
        if (
            existing
            and existing.status == SurveyAIInsight.Status.COMPLETED
            and current_responses <= existing.response_count_at_generation
        ):
            serializer = SurveyAIInsightSerializer(existing)
            return Response(
                {
                    **serializer.data,
                    "cached": True,
                    "ai_credits": get_credit_summary(survey),
                },
                status=status.HTTP_200_OK,
            )

        config = llm.get_active_provider_config()
        uses_llm = bool(config and config.models_enabled) and current_responses > 0
        held_amount = 0
        credit_balance = get_credit_summary(survey)

        with transaction.atomic():
            insight, _ = SurveyAIInsight.objects.select_for_update().get_or_create(survey=survey)
            if (
                insight.status == SurveyAIInsight.Status.COMPLETED
                and current_responses <= insight.response_count_at_generation
            ):
                serializer = SurveyAIInsightSerializer(insight)
                return Response(
                    {
                        **serializer.data,
                        "cached": True,
                        "ai_credits": get_credit_summary(survey),
                    },
                    status=status.HTTP_200_OK,
                )

            if uses_llm and insight.pending_credits_held == 0:
                try:
                    credit_balance, held_amount = reserve_credits(
                        survey.id,
                        request.user,
                        min_hold=1,
                        reference_id=str(insight.id),
                        note="AI insight generation hold",
                    )
                except InsufficientAICreditsError as exc:
                    return Response(
                        {
                            "detail": str(exc),
                            "code": "AI_CREDITS_EXHAUSTED",
                            "ai_credits": exc.balance,
                        },
                        status=status.HTTP_402_PAYMENT_REQUIRED,
                    )
            else:
                held_amount = insight.pending_credits_held

            insight.status = SurveyAIInsight.Status.PENDING
            insight.error_message = ""
            insight.pending_credits_held = held_amount
            insight.save(update_fields=["status", "error_message", "pending_credits_held", "updated_at"])
            transaction.on_commit(
                lambda: generate_survey_ai_insight_task.delay(
                    str(survey.id),
                    actor_id=str(request.user.id),
                    held_credits=held_amount,
                )
            )

        survey.refresh_from_db(fields=["ai_credits_allocated", "ai_credits_used"])
        serializer = SurveyAIInsightSerializer(insight)
        return Response(
            {
                **serializer.data,
                "ai_credits": get_credit_summary(survey),
            },
            status=status.HTTP_202_ACCEPTED,
        )

    @extend_schema(
        tags=["Survey AI Insights"],
        summary="Cancel an in-progress AI executive insights generation",
        responses={
            status.HTTP_200_OK: SurveyAIInsightSerializer,
            status.HTTP_400_BAD_REQUEST: OpenApiResponse(description="No active generation to cancel"),
        },
    )
    def delete(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey, id=survey_id)
        self.check_object_permissions(request, survey)

        with transaction.atomic():
            insight = (
                SurveyAIInsight.objects.select_for_update()
                .filter(survey=survey)
                .first()
            )
            if not insight or insight.status not in (
                SurveyAIInsight.Status.PENDING,
                SurveyAIInsight.Status.PROCESSING,
            ):
                return Response(
                    {"detail": "No active AI insight generation to cancel."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            held = int(insight.pending_credits_held or 0)
            if held > 0:
                refund_credits(
                    survey.id,
                    request.user,
                    held_amount=held,
                    reference_id=str(insight.id),
                    note="Refund: AI insight generation cancelled by user",
                )

            # Restore previous completed insights if regenerating, otherwise mark cancelled
            if insight.generated_at is not None and insight.executive_summary:
                insight.status = SurveyAIInsight.Status.COMPLETED
                insight.error_message = ""
            else:
                insight.status = SurveyAIInsight.Status.FAILED
                insight.error_message = "Generation cancelled by user."

            insight.pending_credits_held = 0
            insight.save(
                update_fields=["status", "error_message", "pending_credits_held", "updated_at"]
            )

        survey.refresh_from_db(fields=["ai_credits_allocated", "ai_credits_used"])
        serializer = SurveyAIInsightSerializer(insight)
        return Response(
            {
                **serializer.data,
                "cancelled": True,
                "ai_credits": get_credit_summary(survey),
            },
            status=status.HTTP_200_OK,
        )


class SurveyAICreditStatusView(APIView):
    """
    GET: Fetch AI credit balance and recent ledger transactions for a survey.
    """

    permission_classes = [permissions.IsAuthenticated, IsSurveyOwnerOrStaff]

    @extend_schema(
        tags=["Survey AI Credits"],
        summary="Get AI credit balance and recent usage history for a survey",
        responses={status.HTTP_200_OK: OpenApiResponse(description="AI credit summary and ledger")},
    )
    def get(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey.objects.select_related("pricing_option"), id=survey_id)
        self.check_object_permissions(request, survey)

        recent_txs = (
            AICreditTransaction.objects.filter(survey=survey)
            .order_by("-created_at")[:20]
        )
        return Response(
            {
                "survey_id": str(survey.id),
                "pricing_option": (
                    {
                        "code": survey.pricing_option.code,
                        "name": survey.pricing_option.name,
                        "ai_credits_limit": survey.pricing_option.ai_credits_limit,
                    }
                    if survey.pricing_option
                    else None
                ),
                "ai_credits": get_credit_summary(survey),
                "recent_transactions": AICreditTransactionSerializer(recent_txs, many=True).data,
            },
            status=status.HTTP_200_OK,
        )
