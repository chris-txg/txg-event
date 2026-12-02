"""
Management command to seed 1 published survey with exactly 30 questions
(5 of each of the 6 supported types) and 100 responses from 100 distinct users.

Usage:
    python manage.py seed_mass_survey
    python manage.py seed_mass_survey --owner <username_or_email>
"""

import random
from datetime import date, timedelta
from typing import Any

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from projects.models import EventProject
from survey.models import (
    Answer,
    Question,
    QuestionChoice,
    Survey,
    SurveyResponse,
)

User = get_user_model()

SURVEY_TITLE = "Global Tech & Event Experience 2026 — Mass Benchmark Survey"

QUESTIONS_SPEC: list[dict[str, Any]] = [
    # --- 5 Single Choice ---
    {
        "type": "single",
        "text": "1. How did you first hear about this event?",
        "required": True,
        "choices": ["LinkedIn", "Email Newsletter", "Colleague Referral", "Tech Community", "Search Engine"],
    },
    {
        "type": "single",
        "text": "2. What is your primary role in your organization?",
        "required": True,
        "choices": ["Software Engineer", "Product Manager", "Engineering Lead", "Executive / Founder", "Operations / HR"],
    },
    {
        "type": "single",
        "text": "3. How would you rate the keynote speaker lineup?",
        "required": True,
        "choices": ["Outstanding", "Good", "Average", "Below Expectations"],
    },
    {
        "type": "single",
        "text": "4. Which ticket tier did you attend with?",
        "required": False,
        "choices": ["Early Bird", "Standard Pass", "VIP Pass", "Speaker / Sponsor"],
    },
    {
        "type": "single",
        "text": "5. Which event format do you prefer for next year?",
        "required": True,
        "choices": ["In-Person Only", "Hybrid (In-Person + Live Stream)", "Virtual Only"],
    },
    # --- 5 Multiple Choice ---
    {
        "type": "multiple",
        "text": "6. Which content tracks did you attend?",
        "required": True,
        "choices": ["AI & Machine Learning", "Cloud & DevOps", "Product Strategy", "Security & Compliance", "Design Systems"],
    },
    {
        "type": "multiple",
        "text": "7. Which networking activities did you join?",
        "required": False,
        "choices": ["Morning Coffee Mixer", "Roundtable Discussions", "Expo Booths", "Evening Reception", "1-on-1 Mentoring"],
    },
    {
        "type": "multiple",
        "text": "8. What motivated you to register for the event?",
        "required": True,
        "choices": ["Skill Upskilling", "Networking", "Vendor Discovery", "Team Building", "Industry Trends"],
    },
    {
        "type": "multiple",
        "text": "9. Which event amenities need improvement?",
        "required": False,
        "choices": ["Wi-Fi Speed", "Catering Variety", "Session Seating", "Signage & Wayfinding", "Mobile App"],
    },
    {
        "type": "multiple",
        "text": "10. Which topics should we expand in future editions?",
        "required": False,
        "choices": ["Applied GenAI", "FinOps", "Developer Productivity", "Data Governance", "Startup Scaling"],
    },
    # --- 5 Number / Rating ---
    {
        "type": "number",
        "text": "11. Overall event satisfaction rating (1 to 10):",
        "required": True,
        "is_rating": True,
        "min_rating": 1,
        "max_rating": 10,
    },
    {
        "type": "number",
        "text": "12. Venue accessibility and comfort rating (1 to 5):",
        "required": True,
        "is_rating": True,
        "min_rating": 1,
        "max_rating": 5,
    },
    {
        "type": "number",
        "text": "13. Catering and refreshments quality rating (1 to 5):",
        "required": False,
        "is_rating": True,
        "min_rating": 1,
        "max_rating": 5,
    },
    {
        "type": "number",
        "text": "14. How many workshops or breakout sessions did you attend?",
        "required": True,
        "is_rating": False,
        "range": (1, 8),
    },
    {
        "type": "number",
        "text": "15. Maximum ticket price (INR) you would consider fair for a 2-day pass:",
        "required": False,
        "is_rating": False,
        "range": (1500, 12000),
    },
    # --- 5 Boolean ---
    {
        "type": "boolean",
        "text": "16. Would you recommend this event to a colleague?",
        "required": True,
    },
    {
        "type": "boolean",
        "text": "17. Did the registration and check-in process run smoothly?",
        "required": True,
    },
    {
        "type": "boolean",
        "text": "18. Did you find the mobile schedule and notifications helpful?",
        "required": False,
    },
    {
        "type": "boolean",
        "text": "19. Are you interested in speaking or hosting a workshop next year?",
        "required": False,
    },
    {
        "type": "boolean",
        "text": "20. Would you attend a regional meetup in your city?",
        "required": True,
    },
    # --- 5 Text ---
    {
        "type": "text",
        "text": "21. What was the single best highlight of the event for you?",
        "required": True,
        "samples": [
            "The hands-on AI architecture workshop was super practical.",
            "Great networking during the evening mixer with engineering leads.",
            "Opening keynote on production reliability hit the nail on the head.",
            "Expo hall demos were genuinely informative without hard sales pitches.",
            "Roundtable on scaling teams from 20 to 100 engineers was eye-opening.",
        ],
    },
    {
        "type": "text",
        "text": "22. What was your biggest frustration or pain point?",
        "required": False,
        "samples": [
            "Lunch queue was a bit slow on Day 1.",
            "Wi-Fi dropped briefly in Hall B during the afternoon demo.",
            "Two of my favorite sessions overlapped at the same time.",
            "Room temperature in Auditorium 2 was slightly too cold.",
            "Parking signage near the east gate could be clearer.",
        ],
    },
    {
        "type": "text",
        "text": "23. Which speaker or session stood out most and why?",
        "required": False,
        "samples": [
            "Distributed PostgreSQL deep dive — very clear benchmarks.",
            "Building resilient payment pipelines — loved the real incident stories.",
            "AI Evaluation in Production — actionable metrics we can adopt Monday.",
            "Design Systems at Scale — great before/after examples.",
            "Zero-Trust Kubernetes — concise and practical.",
        ],
    },
    {
        "type": "text",
        "text": "24. What one improvement would make next year's event a 10/10?",
        "required": True,
        "samples": [
            "Add more hands-on coding labs with smaller group sizes.",
            "Publish slide decks and recordings within 24 hours.",
            "More vegetarian and vegan lunch options.",
            "Extend Q&A time by 10 minutes after each technical talk.",
            "Dedicated quiet lounge for taking work calls.",
        ],
    },
    {
        "type": "text",
        "text": "25. Which city or region should host our next edition?",
        "required": False,
        "samples": ["Bengaluru", "Mumbai", "Hyderabad", "Pune", "Delhi NCR", "Chennai"],
    },
    # --- 5 Date ---
    {
        "type": "date",
        "text": "26. Which day did you arrive at the venue?",
        "required": True,
        "start_date": date(2026, 11, 10),
        "span_days": 3,
    },
    {
        "type": "date",
        "text": "27. Which day did you attend your favorite session?",
        "required": False,
        "start_date": date(2026, 11, 11),
        "span_days": 2,
    },
    {
        "type": "date",
        "text": "28. Preferred start date for next year's summit:",
        "required": False,
        "start_date": date(2027, 10, 1),
        "span_days": 45,
    },
    {
        "type": "date",
        "text": "29. Earliest date your team can finalize group bookings:",
        "required": False,
        "start_date": date(2027, 6, 1),
        "span_days": 60,
    },
    {
        "type": "date",
        "text": "30. When did you complete your event travel booking?",
        "required": False,
        "start_date": date(2026, 9, 15),
        "span_days": 40,
    },
]


class Command(BaseCommand):
    help = "Seeds 1 survey with exactly 30 questions (all types) and 100 responses from 100 distinct users."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument(
            "--owner",
            type=str,
            default="",
            help="Username or email of the organiser who owns the seeded project/survey.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        owner_arg = (options.get("owner") or "").strip()
        rng = random.Random(20261202)

        with transaction.atomic():
            owner = self._resolve_owner(owner_arg)
            project, _ = EventProject.objects.get_or_create(
                owner=owner,
                project_name="Mass Analytics Benchmark Event 2026",
                defaults={
                    "status": EventProject.Status.CREATED,
                    "event_segment": "B2B",
                    "event_category": "Tech Conference",
                    "project_description": "Seeded project for testing 30-question survey analytics and AI insights across 100 respondents.",
                    "event_objective": "Benchmark attendee satisfaction, pricing, and content preferences.",
                    "organiser_name": owner.get_full_name() or owner.username,
                    "official_email": owner.email,
                    "event_country": "India",
                    "event_city": "Bengaluru",
                    "event_format": "Hybrid",
                    "expected_attendance": 500,
                    "estimated_budget_range": "1500000",
                    "research_objective": "Evaluate event ROI and attendee sentiment.",
                },
            )

            # Remove any prior run of this exact benchmark survey so counts stay exact (30 Qs, 100 responses)
            Survey.objects.filter(project=project, title=SURVEY_TITLE).delete()

            survey = Survey.objects.create(
                project=project,
                created_by=owner,
                title=SURVEY_TITLE,
                description="30-question multi-type benchmark survey with 100 distinct user responses for analytics & AI testing.",
                status=Survey.Status.PUBLISHED,
                visibility=Survey.Visibility.PUBLIC,
                allow_anonymous=False,
                duplicate_rule=Survey.DuplicateRule.ONE_PER_USER,
                is_paid=True,
                start_date=timezone.now() - timedelta(days=14),
            )

            questions_with_choices: list[tuple[Question, dict[str, Any], list[QuestionChoice]]] = []
            for idx, spec in enumerate(QUESTIONS_SPEC):
                q = Question.objects.create(
                    survey=survey,
                    text=spec["text"],
                    question_type=spec["type"],
                    is_required=spec.get("required", True),
                    is_rating=spec.get("is_rating", False),
                    min_rating=spec.get("min_rating"),
                    max_rating=spec.get("max_rating"),
                    order=idx,
                )
                choices: list[QuestionChoice] = []
                if spec["type"] in ("single", "multiple"):
                    choice_objs = [
                        QuestionChoice(question=q, text=label, order=c_idx)
                        for c_idx, label in enumerate(spec["choices"])
                    ]
                    choices = QuestionChoice.objects.bulk_create(choice_objs)
                questions_with_choices.append((q, spec, choices))

            # Ensure 100 distinct respondent users
            respondents = self._ensure_respondents(100)

            now = timezone.now()
            responses = [
                SurveyResponse(
                    survey=survey,
                    user=user,
                    submitted_at=now - timedelta(hours=rng.randint(1, 300)),
                )
                for user in respondents
            ]
            created_responses = SurveyResponse.objects.bulk_create(responses, batch_size=500)

            answers_to_create: list[Answer] = []
            for resp in created_responses:
                for q, spec, choices in questions_with_choices:
                    val = self._generate_answer_value(spec, choices, rng)
                    answers_to_create.append(Answer(response=resp, question=q, value=val))

            Answer.objects.bulk_create(answers_to_create, batch_size=500)

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded survey '{survey.title}' (ID: {survey.id}) | "
                f"Questions: {survey.questions.count()} | "
                f"Responses: {survey.responses.count()} | "
                f"Distinct users: {survey.responses.values('user').distinct().count()}"
            )
        )

    def _resolve_owner(self, owner_arg: str) -> Any:
        if owner_arg:
            user = (
                User.objects.filter(username=owner_arg).first()
                or User.objects.filter(email__iexact=owner_arg).first()
            )
            if user:
                return user

        existing = User.objects.exclude(username__startswith="mass_respondent_").first()
        if existing:
            return existing

        user, _ = User.objects.get_or_create(
            username="organiser_demo",
            defaults={
                "email": "organiser_demo@example.com",
                "first_name": "Demo",
                "last_name": "Organiser",
                "is_verified": True,
            },
        )
        if not user.has_usable_password():
            user.set_password("DemoPass123!")
            user.save(update_fields=["password"])
        return user

    def _ensure_respondents(self, count: int) -> list[Any]:
        usernames = [f"mass_respondent_{i:03d}" for i in range(1, count + 1)]
        existing_map = {
            u.username: u for u in User.objects.filter(username__in=usernames)
        }
        to_create = []
        for idx, uname in enumerate(usernames, start=1):
            if uname not in existing_map:
                u = User(
                    username=uname,
                    email=f"{uname}@example.com",
                    first_name="Respondent",
                    last_name=f"User{idx:03d}",
                    is_verified=True,
                )
                u.set_unusable_password()
                to_create.append(u)

        if to_create:
            User.objects.bulk_create(to_create, batch_size=500)
            existing_map = {
                u.username: u for u in User.objects.filter(username__in=usernames)
            }

        return [existing_map[uname] for uname in usernames]

    def _generate_answer_value(
        self,
        spec: dict[str, Any],
        choices: list[QuestionChoice],
        rng: random.Random,
    ) -> Any:
        q_type = spec["type"]
        if q_type == "single":
            return str(rng.choice(choices).id)
        if q_type == "multiple":
            k = rng.randint(1, min(3, len(choices)))
            return [str(c.id) for c in rng.sample(choices, k)]
        if q_type == "number":
            if spec.get("is_rating"):
                return rng.randint(spec["min_rating"], spec["max_rating"])
            low, high = spec["range"]
            return rng.randint(low, high)
        if q_type == "boolean":
            return rng.choice([True, False])
        if q_type == "text":
            return rng.choice(spec["samples"])
        if q_type == "date":
            d = spec["start_date"] + timedelta(days=rng.randint(0, spec["span_days"]))
            return d.isoformat()
        return ""
