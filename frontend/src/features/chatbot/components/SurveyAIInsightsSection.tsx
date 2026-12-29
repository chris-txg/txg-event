'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  Users,
  Tag,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { chatbotClientService } from '@/features/chatbot/services/chatbotClientService';
import { SurveyAIInsight } from '@/features/chatbot/types/chatbot.types';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/components/ui/Toast';

export interface SurveyAIInsightsSectionProps {
  surveyId: string;
  responseCount: number;
}

export function SurveyAIInsightsSection({
  surveyId,
  responseCount,
}: SurveyAIInsightsSectionProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);

  const { data: insight, isLoading, isError } = useQuery<SurveyAIInsight>({
    queryKey: ['survey-ai-insights', surveyId],
    queryFn: async () => {
      const res = await chatbotClientService.getInsights(surveyId);
      if (res.status === 404) {
        return { survey_id: surveyId, status: 'not_generated' };
      }
      if (!res.ok || !res.data) {
        throw new Error('Failed to load AI insights');
      }
      return res.data;
    },
    enabled: Boolean(surveyId),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === 'pending' || st === 'processing' ? 3000 : false;
    },
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await chatbotClientService.triggerInsights(surveyId);
      if (!res.ok || !res.data) {
        throw new Error(
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to trigger AI insights generation.'
        );
      }
      return res.data;
    },
    onSuccess: (data) => {
      setIsConfirmOpen(false);
      queryClient.setQueryData(['survey-ai-insights', surveyId], data);
    },
    onError: () => {
      setIsConfirmOpen(false);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await chatbotClientService.cancelInsights(surveyId);
      if (!res.ok || !res.data) {
        throw new Error(
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to cancel AI insights generation.'
        );
      }
      return res.data;
    },
    onSuccess: (data) => {
      setIsCancelConfirmOpen(false);
      queryClient.setQueryData(['survey-ai-insights', surveyId], data);
      queryClient.invalidateQueries({ queryKey: ['survey-ai-insights', surveyId] });
      toast.success('AI insights generation cancelled.');
    },
    onError: (err: Error) => {
      setIsCancelConfirmOpen(false);
      toast.error(err.message || 'Could not cancel AI insights generation.');
    },
  });

  const isRunning = insight?.status === 'pending' || insight?.status === 'processing';

  return (
    <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 sm:p-6 shadow-xs space-y-5 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F8EFF2]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#762D46] to-[#542037] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[#30232A]">AI Executive Insights</h3>
              {insight?.is_stale && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  New Responses Available
                </span>
              )}
            </div>
            <p className="text-xs text-[#75666D]">
              Automated feasibility score, sentiment, themes, risks, and audience personas
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isRunning && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelMutation.isPending}
              isLoading={cancelMutation.isPending}
              onClick={() => setIsCancelConfirmOpen(true)}
              className="border-rose-200 text-rose-700 hover:bg-rose-50"
            >
              <XCircle className="w-3.5 h-3.5 mr-1.5" />
              <span>Cancel Generation</span>
            </Button>
          )}
          <Button
            type="button"
            variant={insight?.status === 'completed' ? 'outline' : 'primary'}
            size="sm"
            disabled={responseCount === 0 || isRunning || generateMutation.isPending}
            isLoading={generateMutation.isPending || isRunning}
            onClick={() => setIsConfirmOpen(true)}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            <span>
              {isRunning
                ? 'Generating...'
                : insight?.status === 'completed'
                ? 'Regenerate Insights'
                : 'Generate AI Insights'}
            </span>
          </Button>
        </div>
      </div>

      {generateMutation.isError && (
        <Alert variant="error" title="Generation Failed">
          {generateMutation.error instanceof Error
            ? generateMutation.error.message
            : 'Unable to generate AI insights.'}
        </Alert>
      )}

      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#75666D]">
          <Spinner size="sm" />
          <span>Loading AI insights...</span>
        </div>
      ) : isError ? (
        <Alert variant="error" title="Error">
          Could not load AI insights for this survey.
        </Alert>
      ) : responseCount === 0 ? (
        <div className="py-6 text-center text-xs text-[#75666D] bg-[#FBF7F8] rounded-xl border border-[#E9DDE1]/60">
          Collect at least 1 survey response to generate AI Executive Insights.
        </div>
      ) : isRunning ? (
        <div className="py-8 flex flex-col items-center justify-center gap-2.5 bg-[#FAF5F7] rounded-xl border border-[#E9DDE1] text-center px-4">
          <Spinner size="md" />
          <p className="text-xs font-semibold text-[#421827]">
            Analyzing {responseCount} responses in background...
          </p>
          <p className="text-[11px] text-[#75666D]">
            This updates automatically when ready.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={cancelMutation.isPending}
            isLoading={cancelMutation.isPending}
            onClick={() => setIsCancelConfirmOpen(true)}
            className="mt-1 border-rose-200 text-rose-700 hover:bg-rose-50"
          >
            <XCircle className="w-3.5 h-3.5 mr-1.5" />
            <span>Cancel Generation</span>
          </Button>
        </div>
      ) : insight?.status === 'failed' ? (
        <Alert variant="error" title="Insight Generation Failed">
          {insight.error_message || 'The AI worker encountered an error. Try regenerating.'}
        </Alert>
      ) : insight?.status !== 'completed' ? (
        <div className="py-6 text-center space-y-2 bg-[#FBF7F8] rounded-xl border border-dashed border-[#E9DDE1]">
          <p className="text-xs font-semibold text-[#30232A]">
            No AI Executive Insights generated yet
          </p>
          <p className="text-[11px] text-[#75666D]">
            Click <strong>Generate AI Insights</strong> to compute feasibility, themes, and personas.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Score + Executive Summary */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-gradient-to-br from-[#FAF3F5] to-white border border-[#E9DDE1] flex flex-col justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#762D46]">
                Feasibility Score
              </span>
              <div className="my-2 flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#421827]">
                  {insight.feasibility_score ?? '--'}
                </span>
                <span className="text-xs text-stone-500 font-semibold">/ 100</span>
              </div>
              {insight.feasibility_verdict && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full w-fit">
                  <CheckCircle2 className="w-3 h-3" />
                  {insight.feasibility_verdict}
                </span>
              )}
            </div>

            <div className="md:col-span-3 p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#421827]">
                  Executive Summary
                </span>
                {insight.generated_at && (
                  <span className="text-[10px] text-stone-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(insight.generated_at).toLocaleDateString()}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#30232A] leading-relaxed">
                {insight.executive_summary}
              </p>
            </div>
          </div>

          {/* Opportunities, Risks, Recommendations */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {insight.key_opportunities && insight.key_opportunities.length > 0 && (
              <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                <h4 className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                  Key Opportunities
                </h4>
                <ul className="space-y-1.5 text-xs text-emerald-950 list-disc pl-4">
                  {insight.key_opportunities.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {insight.critical_risks && insight.critical_risks.length > 0 && (
              <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 space-y-2">
                <h4 className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />
                  Critical Risks
                </h4>
                <ul className="space-y-1.5 text-xs text-rose-950 list-disc pl-4">
                  {insight.critical_risks.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {insight.strategic_recommendations && insight.strategic_recommendations.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2">
                <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-700" />
                  Recommendations
                </h4>
                <ul className="space-y-1.5 text-xs text-amber-950 list-disc pl-4">
                  {insight.strategic_recommendations.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sentiment, Themes & Personas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {insight.top_themes && insight.top_themes.length > 0 && (
              <div className="p-4 rounded-xl bg-white border border-[#E9DDE1] space-y-2.5">
                <h4 className="text-xs font-bold text-[#30232A] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#762D46]" />
                  Top Themes
                </h4>
                <div className="flex flex-wrap gap-2">
                  {insight.top_themes.map((t, idx) => {
                    const label = typeof t === 'string' ? t : t.theme;
                    const count = typeof t === 'object' && t.count ? ` (${t.count})` : '';
                    return (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-full text-xs font-medium bg-[#FAF5F7] text-[#421827] border border-[#E9DDE1]"
                      >
                        {label}
                        {count}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {insight.audience_personas && insight.audience_personas.length > 0 && (
              <div className="p-4 rounded-xl bg-white border border-[#E9DDE1] space-y-2.5">
                <h4 className="text-xs font-bold text-[#30232A] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#762D46]" />
                  Audience Personas
                </h4>
                <div className="space-y-2">
                  {insight.audience_personas.map((p, idx) => {
                    if (typeof p === 'string') {
                      return (
                        <p key={idx} className="text-xs text-[#30232A] bg-[#FBF7F8] px-3 py-2 rounded-lg">
                          {p}
                        </p>
                      );
                    }
                    return (
                      <div key={idx} className="p-2.5 rounded-lg bg-[#FBF7F8] border border-[#E9DDE1]/70">
                        <p className="text-xs font-bold text-[#421827]">{p.name || p.title}</p>
                        {p.description && (
                          <p className="text-[11px] text-[#75666D] mt-0.5">{p.description}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={isConfirmOpen}
        variant="primary"
        title={
          insight?.status === 'completed'
            ? 'Regenerate AI Executive Insights?'
            : 'Generate AI Executive Insights?'
        }
        description={
          insight?.status === 'completed'
            ? `Re-run AI analysis on all ${responseCount} responses and replace the existing executive summary?`
            : `Run AI analysis on ${responseCount} survey responses to compute feasibility score, themes, risks, and audience personas?`
        }
        confirmLabel={
          insight?.status === 'completed' ? 'Yes, Regenerate Insights' : 'Yes, Generate Insights'
        }
        isLoading={generateMutation.isPending}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={() => generateMutation.mutate()}
      />

      <ConfirmActionModal
        open={isCancelConfirmOpen}
        variant="danger"
        title="Cancel AI insights generation?"
        description="Stop the in-progress AI Executive Insights run? Any held AI credits for this run will be refunded, and you can regenerate anytime."
        confirmLabel="Yes, Cancel Generation"
        isLoading={cancelMutation.isPending}
        onCancel={() => setIsCancelConfirmOpen(false)}
        onConfirm={() => cancelMutation.mutate()}
      />
    </div>
  );
}
