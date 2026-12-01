from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from chatbot.llm import decrypt_api_key, encrypt_api_key, get_active_provider_config
from chatbot.models import (
    AIProviderConfig,
    AIUsageMetric,
    ChatSession,
    ChatTurn,
    Provider,
    SurveyAIInsight,
)
from chatbot.sessions import decrypt_transcript
from chatbot.survey_context import retrieve_survey_responses
from chatbot.tasks import generate_survey_ai_insight_task
from projects.models import EventProject
from survey.models import Answer, Question, QuestionChoice, Survey, SurveyResponse

User = get_user_model()


class SurveyChatbotTests(APITestCase):
    def setUp(self) -> None:
        self.organizer = User.objects.create_user(
            username="event_organizer",
            email="org@example.com",
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="other_user",
            email="other@example.com",
            password="StrongPassword123!",
        )
        self.project = EventProject.objects.create(
            owner=self.organizer,
            project_name="Tech Innovation Summit",
            event_city="Bengaluru",
        )
        self.survey = Survey.objects.create(
            project=self.project,
            created_by=self.organizer,
            title="Tech Summit Feasibility Survey",
            status=Survey.Status.PUBLISHED,
            is_paid=True,
        )

        self.q_format = Question.objects.create(
            survey=self.survey,
            text="Preferred event format?",
            question_type=Question.QuestionType.SINGLE,
            order=1,
        )
        self.choice_inperson = QuestionChoice.objects.create(question=self.q_format, text="In-Person", order=1)
        self.choice_online = QuestionChoice.objects.create(question=self.q_format, text="Virtual", order=2)

        self.q_rating = Question.objects.create(
            survey=self.survey,
            text="Rate your interest (1-10)",
            question_type=Question.QuestionType.NUMBER,
            is_rating=True,
            min_rating=1,
            max_rating=10,
            order=2,
        )
        self.q_comment = Question.objects.create(
            survey=self.survey,
            text="Any feedback or concerns?",
            question_type=Question.QuestionType.TEXT,
            order=3,
        )

        # Response 1: high rating, mentions workshops
        self.resp1 = SurveyResponse.objects.create(survey=self.survey, respondent_ip="10.0.0.1")
        Answer.objects.create(response=self.resp1, question=self.q_format, value=str(self.choice_inperson.id))
        Answer.objects.create(response=self.resp1, question=self.q_rating, value=9)
        Answer.objects.create(
            response=self.resp1,
            question=self.q_comment,
            value="Loved the AI workshops idea! Contact me at john@example.com",
        )

        # Response 2: low rating, mentions parking
        self.resp2 = SurveyResponse.objects.create(survey=self.survey, respondent_ip="10.0.0.2")
        Answer.objects.create(response=self.resp2, question=self.q_format, value=str(self.choice_online.id))
        Answer.objects.create(response=self.resp2, question=self.q_rating, value=3)
        Answer.objects.create(
            response=self.resp2,
            question=self.q_comment,
            value="Venue parking was too expensive and confusing last year.",
        )

        self.chat_url = reverse("survey_chatbot_chat", kwargs={"survey_id": self.survey.id})
        self.sessions_url = reverse("survey_chatbot_sessions", kwargs={"survey_id": self.survey.id})
        self.insights_url = reverse("survey_chatbot_insights", kwargs={"survey_id": self.survey.id})

        self.client.force_authenticate(user=self.organizer)

    def test_provider_key_encryption_and_selection(self) -> None:
        raw_key = "test-secret-api-key-12345"
        encrypted = encrypt_api_key(raw_key)
        self.assertNotEqual(encrypted, raw_key)
        self.assertEqual(decrypt_api_key(encrypted), raw_key)

        AIProviderConfig.objects.create(
            name="Primary Gemini",
            provider=Provider.GEMINI,
            model_name="gemini-2.5-flash",
            encrypted_api_key=encrypted,
            is_active=True,
            models_enabled=True,
        )
        cfg = get_active_provider_config()
        self.assertIsNotNone(cfg)
        self.assertEqual(cfg.provider, Provider.GEMINI)
        self.assertEqual(cfg.api_key, raw_key)
        self.assertTrue(cfg.models_enabled)

    def test_pii_redaction_and_response_filtering(self) -> None:
        # Keyword filter for parking -> returns resp2 only
        parking_hits = retrieve_survey_responses(self.survey, keywords=("parking",))
        self.assertEqual(len(parking_hits), 1)
        self.assertEqual(parking_hits[0]["response_id"], str(self.resp2.id))

        # PII redaction on email inside resp1 answer
        workshop_hits = retrieve_survey_responses(self.survey, keywords=("workshops",))
        self.assertEqual(len(workshop_hits), 1)
        comment_ans = next(a["answer"] for a in workshop_hits[0]["answers"] if a["type"] == "text")
        self.assertNotIn("john@example.com", comment_ans)
        self.assertIn("[redacted]", comment_ans)

        # Numeric cross-filter (< 5) -> returns resp2
        low_ratings = retrieve_survey_responses(self.survey, numeric_filter={"op": "lt", "value": 5})
        self.assertEqual(len(low_ratings), 1)
        self.assertEqual(low_ratings[0]["response_id"], str(self.resp2.id))

    def test_local_fallback_when_models_disabled(self) -> None:
        AIProviderConfig.objects.create(
            name="Disabled Provider",
            provider=Provider.GEMINI,
            model_name="gemini-2.5-flash",
            is_active=True,
            models_enabled=False,
        )
        res = self.client.post(self.chat_url, {"message": "What about parking?"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["mode"], "local")
        self.assertIn("Tech Summit Feasibility Survey", res.data["answer"])
        self.assertTrue(len(res.data["facts"]) >= 1)
        self.assertTrue(len(res.data["cited_responses"]) >= 1)

    @patch("chatbot.llm.complete")
    def test_provider_chat_pipeline_and_encrypted_history(self, mock_complete) -> None:
        AIProviderConfig.objects.create(
            name="Test xAI",
            provider=Provider.XAI,
            model_name="grok-3-mini",
            encrypted_api_key=encrypt_api_key("xai-fake-key"),
            is_active=True,
            models_enabled=True,
        )

        # Two-step mock: Router call -> Writer call
        mock_complete.side_effect = [
            '{"intent": "response_lookup", "keywords": ["parking"], "question_keywords": [], "choice_filter": "", "numeric_filter": null}',
            '{"answer": "One respondent raised a concern about parking cost and signage.", "facts": [{"text": "Parking was cited as expensive and confusing.", "evidence_ids": ["R1"]}], "follow_ups": ["What improvements were suggested?"]}',
        ]

        res = self.client.post(self.chat_url, {"message": "Did anyone complain about parking?"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["mode"], "provider")
        self.assertIn("parking", res.data["answer"].lower())
        self.assertEqual(len(res.data["cited_responses"]), 1)
        self.assertEqual(res.data["cited_responses"][0]["response_id"], str(self.resp2.id))

        session_id = res.data["session_id"]
        turn = ChatTurn.objects.get(session_id=session_id)
        self.assertEqual(turn.outcome, ChatTurn.Outcome.PROVIDER)
        # Stored encrypted in DB, not plaintext
        self.assertNotIn("parking", turn.message)
        self.assertEqual(decrypt_transcript(turn.message), "Did anyone complain about parking?")

        # List & retrieve session history
        sessions_res = self.client.get(self.sessions_url)
        self.assertEqual(sessions_res.status_code, status.HTTP_200_OK)
        self.assertEqual(sessions_res.data["count"], 1)

        detail_url = reverse(
            "survey_chatbot_session_detail",
            kwargs={"survey_id": self.survey.id, "session_id": session_id},
        )
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail_res.data["turns"]), 1)
        self.assertEqual(detail_res.data["turns"][0]["question"], "Did anyone complain about parking?")

        # Delete session
        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ChatSession.objects.filter(id=session_id).exists())

    def test_survey_ownership_enforced(self) -> None:
        self.client.force_authenticate(user=self.other_user)
        res = self.client.post(self.chat_url, {"message": "Summarize responses"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.insights_url).status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    @patch("chatbot.llm.complete")
    def test_celery_ai_insight_generation(self, mock_complete) -> None:
        AIProviderConfig.objects.create(
            name="Test Gemini",
            provider=Provider.GEMINI,
            model_name="gemini-2.5-flash",
            encrypted_api_key=encrypt_api_key("gemini-fake-key"),
            is_active=True,
            models_enabled=True,
        )
        mock_complete.return_value = """{
            "feasibility_score": 78,
            "feasibility_verdict": "Strong Workshop Demand",
            "executive_summary": "Strong enthusiasm for AI workshops balanced by parking logistics concerns.",
            "key_opportunities": ["High interest in hands-on AI sessions"],
            "critical_risks": ["Parking cost and signage confusion"],
            "strategic_recommendations": ["Negotiate flat-rate parking for attendees"],
            "sentiment_breakdown": {"positive": 50, "neutral": 0, "negative": 50},
            "top_themes": [{"theme": "AI Workshops", "mentions": 1, "sentiment": "positive"}],
            "audience_personas": [{"name": "Tech Builder", "share_pct": 50, "profile": "Seeks hands-on workshops", "key_preference": "In-Person"}]
        }"""

        # Trigger via Celery task directly (matching on_commit dispatch)
        post_res = self.client.post(self.insights_url)
        self.assertEqual(post_res.status_code, status.HTTP_202_ACCEPTED)

        generate_survey_ai_insight_task(str(self.survey.id))

        get_res = self.client.get(self.insights_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data["status"], SurveyAIInsight.Status.COMPLETED)
        self.assertEqual(get_res.data["feasibility_score"], 78)
        self.assertEqual(get_res.data["feasibility_verdict"], "Strong Workshop Demand")
        self.assertFalse(get_res.data["is_stale"])
        self.assertTrue(AIUsageMetric.objects.exists())
