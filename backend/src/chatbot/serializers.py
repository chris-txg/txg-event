from rest_framework import serializers

from .input import MAX_QUESTION_LENGTH, validate_question
from .models import AICreditTransaction, ChatSession, SurveyAIInsight


class SurveyChatRequestSerializer(serializers.Serializer):
    message = serializers.CharField(
        required=True,
        max_length=MAX_QUESTION_LENGTH,
        help_text="Organizer's question about survey analytics or individual responses.",
    )
    session_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="Optional ChatSession UUID to continue an existing conversation.",
    )

    def validate_message(self, value: str) -> str:
        try:
            return validate_question(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc))


class ChatSessionListSerializer(serializers.ModelSerializer):
    turn_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = ChatSession
        fields = ["id", "survey_id", "title", "turn_count", "created_at", "updated_at"]
        read_only_fields = fields


class SurveyAIInsightSerializer(serializers.ModelSerializer):
    survey_id = serializers.UUIDField(source="survey.id", read_only=True)
    survey_title = serializers.CharField(source="survey.title", read_only=True)
    is_stale = serializers.SerializerMethodField()

    class Meta:
        model = SurveyAIInsight
        fields = [
            "id",
            "survey_id",
            "survey_title",
            "status",
            "feasibility_score",
            "feasibility_verdict",
            "executive_summary",
            "key_opportunities",
            "critical_risks",
            "strategic_recommendations",
            "sentiment_breakdown",
            "top_themes",
            "audience_personas",
            "error_message",
            "response_count_at_generation",
            "is_stale",
            "generated_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_is_stale(self, obj: SurveyAIInsight) -> bool:
        current_count = getattr(obj.survey, "response_count", 0)
        return obj.status == SurveyAIInsight.Status.COMPLETED and current_count > obj.response_count_at_generation


class AICreditTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AICreditTransaction
        fields = [
            "id",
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
        ]
        read_only_fields = fields
