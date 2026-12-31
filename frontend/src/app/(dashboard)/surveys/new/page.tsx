'use client';

import React, { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useCreateSurvey } from '@/features/surveys/hooks/useSurveys';
import { SurveyForm, type SurveyFormSubmitPayload } from '@/features/surveys/components/SurveyForm';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { Spinner } from '@/components/ui/Spinner';
import { BackButton } from '@/components/ui/BackButton';
import {
  ArrowLeft,
} from 'lucide-react';

function NewSurveyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectIdParam = searchParams.get('project');

  // If created with a project param, fetch project name for display
  const { data: lockedProject } = useQuery({
    queryKey: ['project', projectIdParam],
    queryFn: async () => {
      if (!projectIdParam) return null;
      const res = await projectClientService.getProjectById(projectIdParam);
      if (!res.ok || !res.data) return null;
      return res.data;
    },
    enabled: Boolean(projectIdParam),
    staleTime: 5 * 60 * 1000,
  });

  const createSurveyMutation = useCreateSurvey();

  const handleCreateSurvey = async (payload: SurveyFormSubmitPayload) => {
    const createdSurvey = await createSurveyMutation.mutateAsync(payload);
    router.push(`/surveys/${createdSurvey.id}`);
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] text-left">
      {/* Topographic Waves Minimalistic Background Pattern */}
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
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#D95D52]/25 blur-3xl"
          />

          <svg
            aria-hidden="true"
            className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 w-52 h-52 opacity-25 hidden md:block"
            viewBox="0 0 220 220"
            fill="none"
          >
            <g className="partner-orbit-cw" style={{ transformOrigin: '110px 110px' }}>
              <circle
                cx="110"
                cy="110"
                r="88"
                stroke="#FFE6B0"
                strokeWidth="1.1"
                strokeDasharray="6 8"
              />
              <circle cx="198" cy="110" r="3.5" fill="#FFE6B0" />
            </g>
            <g className="partner-orbit-ccw" style={{ transformOrigin: '110px 110px' }}>
              <circle
                cx="110"
                cy="110"
                r="56"
                stroke="#FFFFFF"
                strokeOpacity="0.55"
                strokeWidth="1"
                strokeDasharray="26 10 8 10"
              />
              <circle cx="110" cy="54" r="3" fill="#F8D2DB" />
            </g>
          </svg>

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-[#E5A93C]/40 text-[11px] font-bold tracking-wide text-[#FFF0CE]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
                <span>Survey Setup · Step 1 of 2</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Create Audience Survey
              </h1>
              <p className="text-xs sm:text-sm text-[#FBE6EC] max-w-2xl">
                Author a new questionnaire campaign, link it to an Event Project, and configure
                respondent visibility &amp; privacy rules.
              </p>
            </div>

            <BackButton
              fallbackHref={projectIdParam ? `/projects/${projectIdParam}` : '/surveys'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-md text-xs font-bold transition-all cursor-pointer shrink-0 self-start sm:self-center"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{projectIdParam ? 'Back to Event' : 'Back to Surveys'}</span>
            </BackButton>
          </div>
        </section>

        {/* Full-Width Split-Screen Builder Form */}
        <SurveyForm
          mode="create"
          lockedProjectId={projectIdParam || undefined}
          lockedProjectName={lockedProject?.project_name || undefined}
          onSubmit={handleCreateSurvey}
          isSubmitting={createSurveyMutation.isPending}
        />
      </div>
    </div>
  );
}

export default function NewSurveyPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-stone-500 mt-3">Loading survey creator...</p>
        </div>
      }
    >
      <NewSurveyContent />
    </Suspense>
  );
}
