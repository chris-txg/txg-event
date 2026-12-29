'use client';

import React, { useState } from 'react';
import {
  ListOrdered,
  Plus,
  HelpCircle,
  Lock,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import { SurveyDetail, Question } from '@/features/surveys/types/survey.types';
import { useSwapQuestions, surveyKeys } from '@/features/surveys/hooks/useSurveys';
import { useQueryClient } from '@tanstack/react-query';
import { QuestionCard } from '@/features/surveys/components/QuestionCard';
import { QuestionModal } from '@/features/surveys/components/QuestionModal';
import { DeleteQuestionModal } from '@/features/surveys/components/DeleteQuestionModal';
import { BulkQuestionUploadModal } from '@/features/surveys/components/BulkQuestionUploadModal';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';

export interface QuestionBuilderProps {
  survey: SurveyDetail;
}

export function QuestionBuilder({ survey }: QuestionBuilderProps) {
  const hasResponses = survey.response_count > 0;
  const questions = survey.questions || [];

  // Modal states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [deletingQuestion, setDeletingQuestion] = useState<Question | null>(null);

  const queryClient = useQueryClient();

  // Reorder loading state
  const [reorderingQuestionId, setReorderingQuestionId] = useState<string | null>(null);
  const [reorderError, setReorderError] = useState<string | null>(null);

  const swapQuestionsMutation = useSwapQuestions(survey.id);
  const isReordering = swapQuestionsMutation.isPending || reorderingQuestionId !== null;

  // Stable sort matching Django's Question.Meta ordering = ["order", "created_at"]
  const sortedQuestions = [...questions].sort((a, b) => {
    const orderDiff = (a.order ?? 0) - (b.order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });

  // Handle reorder swaps via safe three-step mutation
  const handleSwapOrder = async (indexA: number, indexB: number) => {
    if (isReordering) return;
    if (
      indexA < 0 ||
      indexA >= sortedQuestions.length ||
      indexB < 0 ||
      indexB >= sortedQuestions.length
    ) {
      return;
    }

    const questionA = sortedQuestions[indexA];
    const questionB = sortedQuestions[indexB];
    if (!questionA || !questionB) return;

    setReorderError(null);
    setReorderingQuestionId(questionA.id);

    try {
      await swapQuestionsMutation.mutateAsync({
        questionA,
        questionB,
        indexA,
        indexB,
        allQuestions: sortedQuestions,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Question reordering failed. Persisted server order has been synchronized.';
      setReorderError(message);
    } finally {
      setReorderingQuestionId(null);
    }
  };

  return (
    <section
      id="survey-questions"
      className="services-reveal-2 vendor-elevated-surface rounded-3xl overflow-hidden text-left scroll-mt-6"
    >
      <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#D95D52]" />

      {/* Header */}
      <div className="px-6 sm:px-7 py-5 border-b border-[#F2E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FAF0F4] to-[#F4DFE8] border border-[#E6C5D3] text-[#762D46] flex items-center justify-center shrink-0 shadow-xs">
            <ListOrdered className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-[#24131A] tracking-tight">
                Survey Questions
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F6ECFA] text-[#5B2360] border border-[#DFC2EB]">
                {sortedQuestions.length} {sortedQuestions.length === 1 ? 'question' : 'questions'}
              </span>
            </div>
            <p className="text-xs text-[#75666D] mt-0.5">
              {sortedQuestions.length === 0
                ? 'Add at least one question before publishing your survey.'
                : hasResponses
                  ? 'Questions locked while responses are recorded. Reordering stays available.'
                  : `${sortedQuestions.length} ${sortedQuestions.length === 1 ? 'question' : 'questions'} authored for this survey.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasResponses ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FEF6E6] text-[#9E6514] border border-[#F2D59B]">
              <Lock className="w-3.5 h-3.5 text-[#C88A1E] shrink-0" />
              <span>Questions Locked (Responses Recorded)</span>
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsBulkUploadModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#5B2360] bg-[#FAF4FA] hover:bg-[#F3E6F6] border border-[#DFC2EB] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Import from Excel</span>
              </button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="vendor-cta-primary rounded-xl px-4 py-2 whitespace-nowrap shadow-sm"
                onClick={() => setIsCreateModalOpen(true)}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Add Question</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="p-6 sm:p-7 space-y-5">
        {/* Structural Lock Notification Banner */}
        {hasResponses && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#FFF9ED] border border-[#F2D59B] text-[#8E5810] text-xs leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-[#C88A1E] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold mb-0.5">
                Survey questionnaire is locked (Responses recorded)
              </p>
              <p className="text-[#9E6E2B]">
                Because participant responses have already been recorded, question wording,
                required status, questionnaire structure, and response choices are permanently
                locked. Question display reordering remains available.
              </p>
            </div>
          </div>
        )}

        {/* Reorder Error Banner */}
        {reorderError && (
          <Alert variant="error" title="Reordering Failed">
            <p>{reorderError}</p>
          </Alert>
        )}

        {/* Questions List */}
        {sortedQuestions.length > 0 ? (
          <div className="space-y-4">
            {sortedQuestions.map((question, index) => (
              <QuestionCard
                key={question.id}
                question={question}
                index={index}
                totalQuestions={sortedQuestions.length}
                surveyId={survey.id}
                responseCount={survey.response_count}
                onMoveUp={() => handleSwapOrder(index, index - 1)}
                onMoveDown={() => handleSwapOrder(index, index + 1)}
                onEdit={() => setEditingQuestion(question)}
                onDelete={() => setDeletingQuestion(question)}
                isReordering={isReordering}
              />
            ))}
          </div>
        ) : (
          /* Empty State */
          <div className="rounded-2xl border-2 border-dashed border-[#E6D1DC] bg-gradient-to-b from-[#FCF7FA] to-[#FFFDFB] py-12 px-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#F6ECFA] to-[#FDEEE9] border border-[#E7CED8] text-[#762D46] mx-auto flex items-center justify-center shadow-xs">
              <HelpCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-extrabold text-[#24131A]">No Questions Added Yet</h4>
              <p className="text-xs text-[#75666D] max-w-md mx-auto leading-relaxed">
                Build your survey questionnaire by adding text prompts, rating scales,
                single/multiple choices, or date pickers — or bulk import from Excel.
              </p>
            </div>
            {!hasResponses && (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="vendor-cta-primary rounded-xl px-5 py-2.5 shadow-md"
                  onClick={() => setIsCreateModalOpen(true)}
                >
                  <Plus className="w-4 h-4" />
                  <span>Add First Question</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setIsBulkUploadModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-[#5B2360] bg-white hover:bg-[#FAF4FA] border border-[#DFC2EB] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Import from Excel</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Question Modal */}
      <QuestionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        surveyId={survey.id}
        defaultOrder={sortedQuestions.length}
        responseCount={survey.response_count}
      />

      {/* Edit Question Modal */}
      <QuestionModal
        isOpen={Boolean(editingQuestion)}
        onClose={() => setEditingQuestion(null)}
        surveyId={survey.id}
        question={editingQuestion}
        responseCount={survey.response_count}
      />

      {/* Delete Question Modal */}
      <DeleteQuestionModal
        isOpen={Boolean(deletingQuestion)}
        onClose={() => setDeletingQuestion(null)}
        surveyId={survey.id}
        question={deletingQuestion}
      />

      {/* Bulk Excel Upload Modal */}
      <BulkQuestionUploadModal
        isOpen={isBulkUploadModalOpen}
        onClose={() => setIsBulkUploadModalOpen(false)}
        surveyId={survey.id}
        surveyTitle={survey.title}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: surveyKeys.detail(survey.id) });
        }}
      />
    </section>
  );
}
