import { bffFetch, BffResponse } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import {
  ChatSessionDetail,
  ChatSessionSummary,
  SurveyAIInsight,
  SurveyChatResponse,
} from '@/features/chatbot/types/chatbot.types';

export const chatbotClientService = {
  async sendMessage(
    surveyId: string,
    payload: { message: string; session_id?: string | null },
    signal?: AbortSignal
  ): Promise<BffResponse<SurveyChatResponse>> {
    return bffFetch<SurveyChatResponse>(BFF_ENDPOINTS.CHATBOT.CHAT(surveyId), {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  async getSessions(
    surveyId: string
  ): Promise<BffResponse<{ results?: ChatSessionSummary[] } | ChatSessionSummary[]>> {
    return bffFetch<{ results?: ChatSessionSummary[] } | ChatSessionSummary[]>(
      BFF_ENDPOINTS.CHATBOT.SESSIONS(surveyId),
      { method: 'GET' }
    );
  },

  async getSessionDetail(
    surveyId: string,
    sessionId: string
  ): Promise<BffResponse<ChatSessionDetail>> {
    return bffFetch<ChatSessionDetail>(
      BFF_ENDPOINTS.CHATBOT.SESSION_DETAIL(surveyId, sessionId),
      { method: 'GET' }
    );
  },

  async deleteSession(surveyId: string, sessionId: string): Promise<BffResponse<void>> {
    return bffFetch<void>(BFF_ENDPOINTS.CHATBOT.SESSION_DETAIL(surveyId, sessionId), {
      method: 'DELETE',
    });
  },

  async getInsights(surveyId: string): Promise<BffResponse<SurveyAIInsight>> {
    return bffFetch<SurveyAIInsight>(BFF_ENDPOINTS.CHATBOT.INSIGHTS(surveyId), {
      method: 'GET',
    });
  },

  async triggerInsights(surveyId: string): Promise<BffResponse<SurveyAIInsight>> {
    return bffFetch<SurveyAIInsight>(BFF_ENDPOINTS.CHATBOT.INSIGHTS(surveyId), {
      method: 'POST',
    });
  },

  async cancelInsights(surveyId: string): Promise<BffResponse<SurveyAIInsight>> {
    return bffFetch<SurveyAIInsight>(BFF_ENDPOINTS.CHATBOT.INSIGHTS(surveyId), {
      method: 'DELETE',
    });
  },
};
