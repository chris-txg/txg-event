from django.urls import path

from .views import (
    SurveyAICreditStatusView,
    SurveyAIInsightView,
    SurveyChatSessionDetailView,
    SurveyChatSessionListView,
    SurveyChatView,
)

urlpatterns = [
    path(
        "api/chatbot/surveys/<uuid:survey_id>/chat/",
        SurveyChatView.as_view(),
        name="survey_chatbot_chat",
    ),
    path(
        "api/chatbot/surveys/<uuid:survey_id>/sessions/",
        SurveyChatSessionListView.as_view(),
        name="survey_chatbot_sessions",
    ),
    path(
        "api/chatbot/surveys/<uuid:survey_id>/sessions/<uuid:session_id>/",
        SurveyChatSessionDetailView.as_view(),
        name="survey_chatbot_session_detail",
    ),
    path(
        "api/chatbot/surveys/<uuid:survey_id>/insights/",
        SurveyAIInsightView.as_view(),
        name="survey_chatbot_insights",
    ),
    path(
        "api/chatbot/surveys/<uuid:survey_id>/credits/",
        SurveyAICreditStatusView.as_view(),
        name="survey_chatbot_credits",
    ),
]
