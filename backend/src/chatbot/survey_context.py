"""Read-only, PII-redacted Survey Analytics & Response retrieval for grounded AI reasoning."""

import logging
from typing import Any

from django.db.models import Prefetch

from survey.models import Answer, Question, Survey, SurveyResponse
from survey.services import SurveyService

from .input import redact_text_for_llm

logger = logging.getLogger(__name__)

MAX_RESPONSE_EVIDENCE = 25
MAX_ANSWER_CHARS = 500


def format_answer_value(question: Question, raw_val: Any, choice_map: dict[str, str]) -> str:
    """Converts raw JSON answer payloads (UUIDs, booleans, lists) into human-readable text."""
    if raw_val is None or raw_val == "":
        return ""
    if question.question_type == Question.QuestionType.BOOLEAN:
        if raw_val in (True, "true", "True", 1, "1"):
            return "Yes"
        if raw_val in (False, "false", "False", 0, "0"):
            return "No"
        return str(raw_val)
    if question.question_type == Question.QuestionType.MULTIPLE and isinstance(raw_val, list):
        return ", ".join(choice_map.get(str(item), str(item)) for item in raw_val)
    if question.question_type == Question.QuestionType.SINGLE:
        return choice_map.get(str(raw_val), str(raw_val))
    return str(raw_val)


def build_survey_stats_context(survey: Survey) -> dict[str, Any]:
    """
    Constructs a compact JSON-serializable overview of the survey, questions,
    and aggregated distribution/numeric stats from SurveyService.
    """
    analytics = SurveyService.get_survey_analytics(survey)
    project = survey.project

    questions_summary = []
    for index, q in enumerate(analytics.get("questions", []), 1):
        entry: dict[str, Any] = {
            "evidence_id": f"Q{index}",
            "question_id": q["question_id"],
            "text": redact_text_for_llm(q["text"]),
            "type": q["question_type"],
            "answered_count": q["answered_count"],
        }
        if "distribution" in q:
            entry["distribution"] = q["distribution"]
        if "summary" in q:
            entry["summary"] = q["summary"]
        if "recent_samples" in q:
            entry["sample_text_answers"] = [
                redact_text_for_llm(s)[:MAX_ANSWER_CHARS] for s in q["recent_samples"][:5]
            ]
        questions_summary.append(entry)

    context: dict[str, Any] = {
        "survey_id": str(survey.id),
        "title": redact_text_for_llm(survey.title),
        "description": redact_text_for_llm(survey.description or ""),
        "status": survey.status,
        "total_responses": analytics.get("total_responses", 0),
        "questions": questions_summary,
    }

    if project:
        context["event_project"] = {
            "name": redact_text_for_llm(project.project_name),
            "category": project.event_category,
            "city": project.event_city,
            "proposed_date": str(project.proposed_date) if project.proposed_date else None,
            "expected_attendance": project.expected_attendance,
            "estimated_budget_range": project.estimated_budget_range,
        }

    return context


def retrieve_survey_responses(
    survey: Survey,
    *,
    keywords: tuple[str, ...] = (),
    question_keywords: tuple[str, ...] = (),
    choice_filter: str = "",
    numeric_filter: dict[str, Any] | None = None,
    limit: int = MAX_RESPONSE_EVIDENCE,
) -> list[dict[str, Any]]:
    """
    Retrieves bounded, anonymized SurveyResponse records matching optional filter criteria.
    PII fields (IP address, user email, username) are NEVER included.
    """
    questions = list(survey.questions.prefetch_related("choices").all())
    question_map: dict[str, Question] = {str(q.id): q for q in questions}
    choice_maps: dict[str, dict[str, str]] = {
        str(q.id): {str(c.id): c.text for c in q.choices.all()} for q in questions
    }

    responses_qs = (
        SurveyResponse.objects.filter(survey=survey)
        .prefetch_related(Prefetch("answers", queryset=Answer.objects.select_related("question")))
        .order_by("-submitted_at")
    )

    # Bound DB fetch to 200 most recent responses so cross-filtering stays fast
    recent_responses = list(responses_qs[:200])

    lower_keywords = [kw.lower().strip() for kw in keywords if kw and kw.strip()]
    lower_q_keywords = [kw.lower().strip() for kw in question_keywords if kw and kw.strip()]
    lower_choice = (choice_filter or "").lower().strip()

    scored_matches: list[tuple[int, int, dict[str, Any]]] = []

    for idx, resp in enumerate(recent_responses):
        formatted_answers: list[dict[str, Any]] = []
        has_text_answer = False
        keyword_hits = 0
        q_focus_hits = 0
        choice_matched = not bool(lower_choice)
        numeric_matched = not bool(numeric_filter)

        for ans in resp.answers.all():
            qid = str(ans.question_id)
            q_obj = question_map.get(qid)
            if not q_obj:
                continue

            human_val = format_answer_value(q_obj, ans.value, choice_maps.get(qid, {}))
            if not human_val:
                continue

            safe_val = redact_text_for_llm(human_val)[:MAX_ANSWER_CHARS]
            safe_q_text = redact_text_for_llm(q_obj.text)[:200]
            if q_obj.question_type == Question.QuestionType.TEXT:
                has_text_answer = True

            formatted_answers.append({
                "question": safe_q_text,
                "type": q_obj.question_type,
                "answer": safe_val,
            })

            val_lower = safe_val.lower()
            q_lower = safe_q_text.lower()

            for kw in lower_keywords:
                if kw in val_lower or kw in q_lower:
                    keyword_hits += 1

            for qkw in lower_q_keywords:
                if qkw in q_lower:
                    q_focus_hits += 1

            if lower_choice and lower_choice in val_lower:
                choice_matched = True

            if numeric_filter and q_obj.question_type == Question.QuestionType.NUMBER:
                try:
                    num_val = float(ans.value)
                    target = float(numeric_filter.get("value"))
                    op = numeric_filter.get("op", "")
                    if (
                        (op == "lt" and num_val < target)
                        or (op == "lte" and num_val <= target)
                        or (op == "gt" and num_val > target)
                        or (op == "gte" and num_val >= target)
                        or (op == "eq" and num_val == target)
                    ):
                        numeric_matched = True
                except (TypeError, ValueError):
                    pass

        if not formatted_answers:
            continue

        if lower_choice and not choice_matched:
            continue
        if numeric_filter and not numeric_matched:
            continue
        if lower_keywords and keyword_hits == 0 and q_focus_hits == 0:
            continue

        score = (keyword_hits * 3) + (q_focus_hits * 2) + (1 if has_text_answer else 0)
        scored_matches.append((
            score,
            idx,
            {
                "response_id": str(resp.id),
                "submitted_at": resp.submitted_at.strftime("%Y-%m-%d %H:%M"),
                "answers": formatted_answers,
            },
        ))

    # Fallback: if strict filters found 0 hits, fall back to most recent responses with text answers
    if not scored_matches and (lower_keywords or lower_choice or numeric_filter):
        for idx, resp in enumerate(recent_responses[:limit]):
            formatted_answers = []
            for ans in resp.answers.all():
                qid = str(ans.question_id)
                q_obj = question_map.get(qid)
                if not q_obj:
                    continue
                human_val = format_answer_value(q_obj, ans.value, choice_maps.get(qid, {}))
                if human_val:
                    formatted_answers.append({
                        "question": redact_text_for_llm(q_obj.text)[:200],
                        "type": q_obj.question_type,
                        "answer": redact_text_for_llm(human_val)[:MAX_ANSWER_CHARS],
                    })
            if formatted_answers:
                scored_matches.append((
                    0,
                    idx,
                    {
                        "response_id": str(resp.id),
                        "submitted_at": resp.submitted_at.strftime("%Y-%m-%d %H:%M"),
                        "answers": formatted_answers,
                    },
                ))

    scored_matches.sort(key=lambda item: (-item[0], item[1]))
    results = []
    for index, (_, _, item) in enumerate(scored_matches[:limit], 1):
        results.append({
            "evidence_id": f"R{index}",
            **item,
        })
    return results
