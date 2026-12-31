'use client';

import React, { Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
} from 'lucide-react';
import { useSurvey, useUpdateSurvey } from '@/features/surveys/hooks/useSurveys';
import { SurveyForm, type SurveyFormSubmitPayload } from '@/features/surveys/components/SurveyForm';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { BackButton } from '@/components/ui/BackButton';

function EditSurveyContent() {
  const params = useParams();
  const surveyId = params?.surveyId as string;
  const router = useRouter();

  const {
    data: survey,
    isLoading,
    isError,
    error,
    refetch,
  } = useSurvey(surveyId);

  const updateSurveyMutation = useUpdateSurvey();

  const handleUpdateSurvey = async (payload: SurveyFormSubmitPayload) => {
    await updateSurveyMutation.mutateAsync({
      surveyId,
      payload: {
        project: payload.project,
        title: payload.title,
        description: payload.description,
        visibility: payload.visibility,
        private_access_mode: payload.private_access_mode,
        access_passcode: payload.access_passcode,
        allowed_email_domains: payload.allowed_email_domains,
        allowed_emails: payload.allowed_emails,
        allow_anonymous: payload.allow_anonymous,
        duplicate_rule: payload.duplicate_rule,
        start_date: payload.start_date,
        end_date: payload.end_date,
      },
    });

    router.push(`/surveys/${surveyId}`);
  };

  if (isLoading) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo"
        />
        <div className="relative z-10 py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-[#75666D] mt-3">Loading survey for editing...</p>
        </div>
      </div>
    );
  }

  if (isError || !survey) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo"
        />
        <div className="relative z-10 space-y-6 max-w-xl w-full py-12 text-left">
          <Alert variant="error" title="Survey Not Found">
            <p>{error instanceof Error ? error.message : 'Could not load survey data for editing.'}</p>
          </Alert>
          <div className="flex items-center gap-3">
            <button
              onClick={() => refetch()}
              className="px-4 py-2 rounded-xl bg-white hover:bg-stone-100 border border-[#E3D3DC] text-[#30232A] font-semibold text-xs transition-colors cursor-pointer"
            >
              Retry Fetch
            </button>
            <BackButton
              fallbackHref="/surveys"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] text-white font-semibold text-xs hover:bg-[#5C2337] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go Back</span>
            </BackButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] text-left">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-6">
        {/* Compact Full-Width Analogous Hero Banner */}
        <section className="services-reveal-1 surveys-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 text-white shadow-lg">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#E5A93C]/22 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#9C4287]/35 blur-3xl"
          />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-[#E5A93C]/40 text-[11px] font-bold tracking-wide text-[#FFF0CE]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
                <span>Survey Settings</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Edit Survey Metadata
              </h1>
              <p className="text-xs sm:text-sm text-[#FBE6EC] max-w-2xl">
                Update title, instructions, scheduling, and respondent eligibility rules.
              </p>
            </div>

            <BackButton
              fallbackHref={`/surveys/${survey.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-md text-xs font-bold transition-all cursor-pointer shrink-0 self-start sm:self-center"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Cancel &amp; Return</span>
            </BackButton>
          </div>
        </section>

        {/* Full-Width Split-Screen Editor Form */}
        <SurveyForm
          mode="edit"
          initialData={survey}
          onSubmit={handleUpdateSurvey}
          isSubmitting={updateSurveyMutation.isPending}
        />
      </div>
    </div>
  );
}

export default function EditSurveyPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-stone-500 mt-3">Loading survey editor...</p>
        </div>
      }
    >
      <EditSurveyContent />
    </Suspense>
  );
}
