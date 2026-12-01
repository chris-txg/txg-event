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

from .ai_model import InvalidAIResponse
from .answers import answer_survey_question
from .llm import ProviderError
from .metrics import elapsed_ms, record_request, stage
from .models import ChatSession, SurveyAIInsight
from .serializers import (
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
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        response_status = status.HTTP_200_OK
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
            metrics["failed"] = True
            metrics["error"] = type(exc).__name__
            result = {
                "error": "Survey AI Analyst could not complete this request right now. Please try again shortly."
            }
            response_status = status.HTTP_503_SERVICE_UNAVAILABLE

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
                "elapsed_ms": metrics["elapsed_ms"],
            }
            return Response(payload, status=status.HTTP_200_OK)

        return Response(result, status=response_status)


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
        return Response(serializer.data, status=status.HTTP_200_OK)

    @extend_schema(
        tags=["Survey AI Insights"],
        summary="Trigger asynchronous Celery generation of Survey AI Insights",
        responses={status.HTTP_202_ACCEPTED: SurveyAIInsightSerializer},
    )
    def post(self, request: Request, survey_id: Any) -> Response:
        survey = get_object_or_404(Survey, id=survey_id)
        self.check_object_permissions(request, survey)

        with transaction.atomic():
            insight, _ = SurveyAIInsight.objects.select_for_update().get_or_create(survey=survey)
            insight.status = SurveyAIInsight.Status.PENDING
            insight.error_message = ""
            insight.save(update_fields=["status", "error_message", "updated_at"])
            transaction.on_commit(lambda: generate_survey_ai_insight_task.delay(str(survey.id)))

        serializer = SurveyAIInsightSerializer(insight)
        return Response(serializer.data, status=status.HTTP_202_ACCEPTED)
