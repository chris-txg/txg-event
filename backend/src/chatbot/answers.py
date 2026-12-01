"""Orchestrate grounded Survey Analysis & Response Q&A using configured LLM or local statistical fallback."""

import logging
import re
from typing import Any

from django.views.decorators.debug import sensitive_variables

from . import ai_model, llm
from .history import EMPTY_HISTORY, ConversationHistory
from .input import MAX_SEARCH_TERMS, MAX_TERM_LENGTH, redact_question
from .metrics import stage
from .models import SurveyAIInsight
from .survey_context import build_survey_stats_context, retrieve_survey_responses

logger = logging.getLogger(__name__)


def _extract_terms(phrase: str) -> tuple[str, ...]:
    safe = redact_question(phrase)
    stop = {"the", "and", "for", "are", "what", "how", "why", "did", "who", "with", "this", "that", "about", "survey", "responses"}
    words = [
        word
        for word in re.findall(r"[^\W_]+", safe.lower())
        if 3 <= len(word) <= MAX_TERM_LENGTH and word not in stop and word != "redacted"
    ]
    return tuple(dict.fromkeys(words))[:MAX_SEARCH_TERMS]


@sensitive_variables()
def _local_statistical_answer(survey, question: str, metrics: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic fallback when AIProviderConfig.models_enabled is False
    or no LLM API key is configured. Uses pure PostgreSQL analytics + keyword search.
    """
    metrics["provider"] = "local"
    metrics["intent"] = "local_stats"

    with stage(metrics, "stats_retrieval"):
        stats = build_survey_stats_context(survey)
        terms = _extract_terms(question)
        matched_responses = retrieve_survey_responses(survey, keywords=terms, limit=5)

    total = stats.get("total_responses", 0)
    questions = stats.get("questions", [])
    facts: list[dict[str, Any]] = []

    if total == 0:
        return {
            "answer": f"'{survey.title}' currently has 0 submitted responses. Share the survey link to collect responses before running analysis.",
            "facts": [],
            "cited_responses": [],
            "follow_ups": [],
            "mode": "local",
        }

    lines = [
        f"Summary for '{survey.title}' ({total} total responses across {len(questions)} questions):"
    ]
    for q in questions[:5]:
        qid = q["evidence_id"]
        if "distribution" in q and q["distribution"]:
            top = max(q["distribution"], key=lambda d: d["count"])
            fact_text = f"{q['text']}: Leading choice is '{top['option']}' ({top['percentage']}%, {top['count']} responses)."
            facts.append({"text": fact_text, "evidence_ids": [qid]})
        elif "summary" in q and q["summary"].get("avg") is not None:
            s = q["summary"]
            fact_text = f"{q['text']}: Avg {s['avg']} (Min {s['min']}, Max {s['max']}, Median {s['median']})."
            facts.append({"text": fact_text, "evidence_ids": [qid]})

    cited_responses = [
        {
            "evidence_id": r["evidence_id"],
            "response_id": r["response_id"],
            "submitted_at": r["submitted_at"],
            "answers": r["answers"][:3],
        }
        for r in matched_responses[:3]
    ]

    if matched_responses and terms:
        lines.append(f"Found {len(matched_responses)} matching response(s) for keywords: {', '.join(terms)}.")
    lines.append("Enable an AI provider in AI Provider Selection (or configure GEMINI_API_KEY / XAI_API_KEY) for conversational insights.")

    return {
        "answer": " ".join(lines),
        "facts": facts,
        "cited_responses": cited_responses,
        "follow_ups": [
            "Which question had the highest engagement?",
            "Show recent text feedback",
        ],
        "mode": "local",
    }


@sensitive_variables()
def answer_survey_question(
    survey,
    question: str,
    metrics: dict[str, Any],
    *,
    history: ConversationHistory = EMPTY_HISTORY,
) -> dict[str, Any]:
    """
    Answers an organizer's question grounded strictly in the target survey's
    aggregated statistics and anonymized individual responses.
    """
    with stage(metrics, "provider_setup"):
        config = llm.get_active_provider_config()

    question = redact_question(question)

    if config is None or not config.models_enabled:
        return _local_statistical_answer(survey, question, metrics)

    metrics.update(provider=config.provider, model_name=config.model_name)

    with stage(metrics, "survey_overview"):
        stats_context = build_survey_stats_context(survey)
        insight = SurveyAIInsight.objects.filter(
            survey=survey, status=SurveyAIInsight.Status.COMPLETED
        ).first()
        precomputed_insight = None
        if insight:
            precomputed_insight = {
                "feasibility_score": insight.feasibility_score,
                "feasibility_verdict": insight.feasibility_verdict,
                "top_themes": insight.top_themes,
                "sentiment_breakdown": insight.sentiment_breakdown,
            }

    with stage(metrics, "routing"):
        route = ai_model.interpret(config, question, stats_context, metrics, history=history)
    metrics["intent"] = route.intent

    with stage(metrics, "response_retrieval"):
        if route.intent == "conversation":
            responses = []
        else:
            responses = retrieve_survey_responses(
                survey,
                keywords=route.keywords,
                question_keywords=route.question_keywords,
                choice_filter=route.choice_filter,
                numeric_filter=route.numeric_filter,
            )

    payload: dict[str, Any] = {
        "question": question,
        "intent": route.intent,
        "conversation_history": history.as_payload(),
        "survey_stats": stats_context,
        "responses": responses,
    }
    if precomputed_insight:
        payload["precomputed_insight"] = precomputed_insight

    with stage(metrics, "generation"):
        answer, facts, cited_ids, follow_ups = ai_model.compose(config, payload, metrics)

    response_lookup = {r["evidence_id"]: r for r in responses}
    cited_responses = [
        {
            "evidence_id": eid,
            "response_id": response_lookup[eid]["response_id"],
            "submitted_at": response_lookup[eid]["submitted_at"],
            "answers": response_lookup[eid]["answers"],
        }
        for eid in cited_ids
        if eid in response_lookup
    ]

    return {
        "answer": answer,
        "facts": facts,
        "cited_responses": cited_responses,
        "follow_ups": follow_ups,
        "mode": "provider",
    }
