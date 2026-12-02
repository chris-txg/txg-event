export interface CitedResponseAnswer {
  question?: string;
  answer?: string;
  type?: string;
  question_order?: number;
  question_text?: string;
  answer_text?: string;
}

export interface CitedResponse {
  evidence_id: string;
  response_id: string;
  submitted_at: string;
  answers: CitedResponseAnswer[];
}

export interface SurveyChatResponse {
  session_id: string;
  turn_id: string;
  answer: string;
  facts?: string[];
  cited_responses?: CitedResponse[];
  follow_ups?: string[];
  mode?: string;
  elapsed_ms?: number;
}

export interface ChatSessionSummary {
  id: string;
  survey_id: string;
  title: string;
  turn_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChatTurnItem {
  id: string;
  question: string;
  answer: string;
  outcome: 'pending' | 'local' | 'provider' | 'failed';
  intent?: string;
  facts?: string[];
  cited_responses?: CitedResponse[];
  follow_ups?: string[];
  elapsed_ms?: number;
  created_at: string;
}

export interface ChatSessionDetail {
  id: string;
  survey_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  turns: ChatTurnItem[];
}

export type AIInsightStatus = 'not_generated' | 'pending' | 'processing' | 'completed' | 'failed';

export interface SurveyAIInsight {
  id?: string;
  survey_id: string;
  survey_title?: string;
  status: AIInsightStatus;
  feasibility_score?: number | null;
  feasibility_verdict?: string;
  executive_summary?: string;
  key_opportunities?: string[];
  critical_risks?: string[];
  strategic_recommendations?: string[];
  sentiment_breakdown?: Record<string, number>;
  top_themes?: Array<string | { theme: string; count?: number; sentiment?: string }>;
  audience_personas?: Array<
    string | { name?: string; title?: string; description?: string; traits?: string[] }
  >;
  error_message?: string;
  response_count_at_generation?: number;
  is_stale?: boolean;
  generated_at?: string | null;
  updated_at?: string;
  detail?: string;
}
