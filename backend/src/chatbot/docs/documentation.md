# Survey AI & Chatbot Developer Guide

Survey AI & Chatbot provides two core AI capabilities scoped to each Event Survey (`survey.Survey`):

1. **Interactive Survey AI Analyst (`POST /api/chatbot/surveys/<survey_id>/chat/`)**: Organizers ask questions about aggregated statistics, ratings, distributions, and individual respondent comments using a grounded two-step LLM pipeline.
2. **Asynchronous Executive Survey Insights (`POST/GET /api/chatbot/surveys/<survey_id>/insights/`)**: A Celery background task (`generate_survey_ai_insight_task`) builds a full Feasibility Score, Executive Summary, Opportunities, Risks, Strategic Recommendations, Sentiment Breakdown, Top Themes, and Audience Personas stored in `SurveyAIInsight`.

---

## Provider Configuration (`AIProviderConfig`)

Open **Django Admin -> Survey AI & Chatbot -> AI Provider Configurations** (`/admin/chatbot/aiproviderconfig/`).

- Select a `provider` (`gemini`, `xai`, `openai`, `anthropic`, `groq`, `openrouter`, or `other`).
- Set `model_name` (e.g., `gemini-2.5-flash` or `grok-3-mini`).
- Leave `endpoint` blank to automatically use the provider's official HTTPS `/chat/completions` URL.
- Enter your `api_key` in the admin password field; it is stored Fernet-encrypted (`encrypted_api_key`) using `SECRET_KEY`.
- **Disable AI / Local Mode**: Uncheck `models_enabled` to switch immediately to deterministic PostgreSQL statistical summaries without deleting your saved API key.
- **Environment Fallback**: If no active `AIProviderConfig` row is stored in PostgreSQL, `llm.get_active_provider_config()` falls back to `.env` variables (`GEMINI_API_KEY`, `XAI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`).

---

## Request Lifecycle (Survey Chat)

1. **Authentication & Permissions**: DRF enforces JWT authentication (`IsAuthenticated`) and ownership (`IsSurveyOwnerOrStaff`), ensuring organizers can only query surveys they created.
2. **Rate Limiting**: Redis-backed per-user limit (`20 requests/minute`).
3. **Encrypted Session Storage**: `ChatSession` (UUID PK, scoped to `user` + `survey`) and `ChatTurn` encrypt questions and replies at rest using Fernet (`sessions.py`) with 90-day retention cleanup.
4. **Two-Step Grounded Pipeline**:
   - **Call 1 — Router (`ai_model.interpret`)**: Classifies intent (`summary`, `response_lookup`, `segmentation`, `recommendations`, `conversation`) and extracts safe search keywords, choice filters, and numeric rating filters.
   - **Retrieval (`survey_context.py`)**: Fetches aggregated statistics via `SurveyService.get_survey_analytics(survey)` and filters up to 25 matching `SurveyResponse` records with all PII (`respondent_ip`, emails, phones, URLs) scrubbed before LLM transmission.
   - **Call 2 — Writer (`ai_model.compose`)**: Produces a structured JSON reply citing exact `Q#` and `R#` evidence IDs and suggested follow-ups.

---

## Usage & Cost Diagnostics (`AIUsageMetric`)

Daily request counts, failures, and reported input/output tokens are aggregated per provider and model in `AIUsageMetric` (`/admin/chatbot/aiusagemetric/`).
