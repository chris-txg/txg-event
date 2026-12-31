'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardList,
  Edit3,
  Trash2,
  Clock,
  Globe,
  Lock,
  UserCheck,
  ShieldCheck,
  ArrowLeft,
  FolderKanban,
} from 'lucide-react';
import { useSurvey } from '@/features/surveys/hooks/useSurveys';
import { BackButton } from '@/components/ui/BackButton';
import { surveyClientService } from '@/features/surveys/services/surveyClientService';
import { projectClientService } from '@/features/projects/services/projectClientService';
import {
  SurveyStatus,
  SurveyVisibility,
  DuplicateRule,
} from '@/features/surveys/types/survey.types';
import { DeleteSurveyModal } from '@/features/surveys/components/DeleteSurveyModal';
import { FloatingSurveyAIChat } from '@/features/chatbot/components/FloatingSurveyAIChat';
import { QuestionBuilder } from '@/features/surveys/components/QuestionBuilder';
import { SurveyPublishSection } from '@/features/surveys/components/SurveyPublishSection';
import { SurveyShareSection } from '@/features/surveys/components/SurveyShareSection';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { useToast } from '@/components/ui/Toast';

function SurveyDetailContent() {
  const params = useParams();
  const surveyId = params?.surveyId as string;
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [isLinkConfirmOpen, setIsLinkConfirmOpen] = useState(false);

  const {
    data: survey,
    isLoading,
    isError,
    error,
    refetch,
  } = useSurvey(surveyId);

  const { data: myProjects = [] } = useQuery({
    queryKey: ['projects', 'selector'],
    queryFn: async () => {
      const res = await projectClientService.getProjects({ page_size: 100 });
      if (!res.ok || !res.data) return [];
      return res.data.results ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (survey) {
      setSelectedProjectId(survey.project || '');
    }
  }, [survey]);

  const linkProjectMutation = useMutation({
    mutationFn: async (nextProjectId: string) => {
      const res = await surveyClientService.updateSurvey(surveyId, {
        project: nextProjectId || null,
      });
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to update project link';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: () => {
      setIsLinkConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ['survey', surveyId] });
      queryClient.invalidateQueries({ queryKey: ['surveys'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success(
        selectedProjectId ? 'Survey linked to project.' : 'Survey unlinked (now standalone).'
      );
    },
    onError: (err: Error) => {
      setIsLinkConfirmOpen(false);
      toast.error(err.message || 'Could not update project link.');
    },
  });

  const renderHeroStatusBadge = (status: SurveyStatus) => {
    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#1E8E73]/30 text-[#CCFBF1] border border-[#6EE7B7]/45">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] animate-pulse" />
            <span>Published &amp; Active</span>
          </span>
        );
      case 'closed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/15 text-[#F0E4E9] border border-white/25">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D8C7D0]" />
            <span>Closed</span>
          </span>
        );
      case 'draft':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7]/20 text-[#FFE6A3] border border-[#E5A93C]/45">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
            <span>Draft Mode</span>
          </span>
        );
    }
  };

  const renderHeroVisibilityBadge = (visibility: SurveyVisibility) => {
    if (visibility === 'public') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-white/12 text-[#E8F8F3] border border-white/20">
          <Globe className="w-3 h-3 text-[#6EE7B7]" />
          <span>Public Survey</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-white/12 text-[#F6E4FA] border border-white/20">
        <Lock className="w-3 h-3 text-[#E2B5F0]" />
        <span>Private Survey</span>
      </span>
    );
  };

  const renderDuplicateRuleText = (rule: DuplicateRule) => {
    switch (rule) {
      case 'one_per_ip':
        return 'One per IP address';
      case 'one_per_user':
        return 'One per user';
      case 'allow_multiple':
      default:
        return 'Multiple allowed';
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return 'Not set';
    const d = new Date(isoString);
    return isNaN(d.getTime()) ? isoString : d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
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
          <p className="text-sm font-medium text-[#75666D] mt-3">Loading survey details...</p>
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
          <Alert variant="error" title="Survey Not Found or Access Denied">
            <p>{error instanceof Error ? error.message : 'The requested survey could not be retrieved.'}</p>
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

  const questionCount = survey.questions?.length ?? 0;
  const hasQuestions = questionCount > 0;
  const isPublished = survey.status === 'published';
  const isClosed = survey.status === 'closed';
  const hasPendingLinkChange = selectedProjectId !== (survey.project || '');

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] text-left">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-5">
        {/* 1. SURVEY HERO BANNER + INTEGRATED EVENT LINK & 4 HAIRLINE METRICS */}
        <section className="services-reveal-1 vendor-elevated-surface rounded-3xl overflow-hidden">
          {/* Analogous Gradient Hero Top */}
          <div className="surveys-hero-banner relative overflow-hidden px-6 sm:px-8 py-6 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#E5A93C]/24 blur-3xl"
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
              className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 w-52 h-52 opacity-25 hidden md:block"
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

            <div className="relative flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <BackButton
                    fallbackHref="/surveys"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/12 hover:bg-white/22 text-white border border-white/20 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Surveys</span>
                  </BackButton>
                  {renderHeroStatusBadge(survey.status)}
                  {renderHeroVisibilityBadge(survey.visibility)}
                </div>

                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white break-words">
                    {survey.title}
                  </h1>
                  {survey.description && (
                    <p className="text-xs sm:text-sm text-[#FBE6EC] mt-1 max-w-3xl leading-relaxed whitespace-pre-line">
                      {survey.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href={`/surveys/${survey.id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-md text-xs font-bold transition-all"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Metadata</span>
                </Link>

                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 border border-rose-300/35 backdrop-blur-md text-xs font-bold transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>

          {/* Integrated Event Link Selector Bar */}
          <div className="px-6 sm:px-8 py-3.5 bg-gradient-to-r from-[#FFFDFB] via-[#FCF8FA] to-[#FFFDFB] border-b border-[#EFE3EA] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#F6ECFA] text-[#5B2360] flex items-center justify-center shrink-0">
                <FolderKanban className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[#24131A] shrink-0">Linked Event:</span>
              {survey.project && survey.project_name ? (
                <Link
                  href={`/projects/${survey.project}`}
                  className="font-extrabold text-[#762D46] hover:underline truncate"
                >
                  {survey.project_name}
                </Link>
              ) : (
                <span className="text-[#75666D] font-medium truncate">
                  Standalone (No linked event)
                </span>
              )}
            </div>

            {survey.status !== 'closed' && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  aria-label="Link survey to event"
                  className="px-3 py-1.5 rounded-xl border border-[#E3D3DC] bg-white text-xs font-medium text-[#24131A] focus:outline-none focus:border-[#762D46] cursor-pointer"
                >
                  <option value="">-- Standalone (No Linked Event) --</option>
                  {myProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant={hasPendingLinkChange ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setIsLinkConfirmOpen(true)}
                  disabled={linkProjectMutation.isPending || !hasPendingLinkChange}
                >
                  {linkProjectMutation.isPending ? 'Saving...' : 'Update Link'}
                </Button>
              </div>
            )}
          </div>

          {/* 4 Clean Hairline Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#F2E7EC] bg-white text-xs">
            <div className="px-5 py-3.5 flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#F6ECFA] text-[#5B2360] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7582]">
                  Anonymous
                </p>
                <p className="text-xs sm:text-sm font-extrabold text-[#24131A] truncate">
                  {survey.allow_anonymous ? 'Allowed' : 'Requires Login'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#FDEEE9] text-[#C2453B] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7582]">
                  Duplicate Rule
                </p>
                <p className="text-xs sm:text-sm font-extrabold text-[#24131A] truncate">
                  {renderDuplicateRuleText(survey.duplicate_rule)}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#E9F7F3] text-[#17725C] flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7582]">
                  Recorded Responses
                </p>
                <p className="text-xs sm:text-sm font-extrabold text-[#762D46] truncate">
                  {survey.response_count} {survey.response_count === 1 ? 'Response' : 'Responses'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#FEF5E2] text-[#A86A14] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7582]">
                  Schedule Window
                </p>
                <p
                  className="text-xs sm:text-sm font-extrabold text-[#24131A] truncate"
                  title={
                    survey.start_date || survey.end_date
                      ? `${formatDate(survey.start_date)} to ${formatDate(survey.end_date)}`
                      : 'Always active when published'
                  }
                >
                  {survey.start_date || survey.end_date
                    ? `${formatDate(survey.start_date)} – ${formatDate(survey.end_date)}`
                    : 'Always active when live'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FULL-WIDTH SPLIT-SCREEN COMMAND STUDIO (8/12 Questions + Publishing | 4/12 Sticky Share & Launch Checklist) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (8/12): QUESTIONS FIRST + PUBLISHING & LIFECYCLE */}
          <div className="xl:col-span-8 space-y-6">
            <QuestionBuilder survey={survey} />

            <SurveyPublishSection
              survey={survey}
              onSurveyUpdated={() => {
                refetch();
              }}
              onNavigateToAnalytics={() => {
                router.push(`/surveys?tab=analytics&surveyId=${encodeURIComponent(survey.id)}`);
              }}
            />
          </div>

          {/* RIGHT COLUMN (4/12): STICKY SHARE & DISTRIBUTE + LAUNCH CHECKLIST */}
          <aside className="xl:col-span-4 xl:sticky xl:top-6 space-y-5 services-reveal-3">
            <SurveyShareSection survey={survey} />

            {/* Launch Readiness Checklist */}
            <div className="rounded-2xl p-5 bg-white/90 backdrop-blur-sm border border-[#EADCE3] shadow-xs space-y-3">
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#8C7582]">
                Launch Checklist
              </p>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-[#24131A]">
                    <span className="w-5 h-5 rounded-full bg-[#E9F7F3] text-[#17725C] flex items-center justify-center text-[10px] font-bold shrink-0">
                      ✓
                    </span>
                    <span>Survey metadata &amp; rules</span>
                  </span>
                  <span className="text-[10px] font-bold text-[#17725C]">Done</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-[#24131A]">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                        hasQuestions
                          ? 'bg-[#E9F7F3] text-[#17725C]'
                          : 'bg-[#FDEEE9] text-[#C2453B]'
                      }`}
                    >
                      {hasQuestions ? '✓' : '2'}
                    </span>
                    <span>Author survey questions</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      hasQuestions ? 'text-[#17725C]' : 'text-[#C2453B]'
                    }`}
                  >
                    {hasQuestions ? `${questionCount} added` : 'Required'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-[#24131A]">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                        isPublished || isClosed
                          ? 'bg-[#E9F7F3] text-[#17725C]'
                          : hasQuestions
                            ? 'bg-[#FEF6E6] text-[#A86A14]'
                            : 'bg-[#F3EAEF] text-[#8C7582]'
                      }`}
                    >
                      {isPublished || isClosed ? '✓' : '3'}
                    </span>
                    <span>Publish &amp; share link</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      isPublished
                        ? 'text-[#17725C]'
                        : isClosed
                          ? 'text-[#75666D]'
                          : hasQuestions
                            ? 'text-[#A86A14]'
                            : 'text-[#8C7582]'
                    }`}
                  >
                    {isPublished ? 'Live' : isClosed ? 'Closed' : hasQuestions ? 'Ready' : 'Pending'}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Delete Survey Confirmation Modal */}
      <DeleteSurveyModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        survey={survey}
        onSuccess={() => {
          router.push('/surveys');
        }}
      />

      {/* Update Linked Event Confirmation Modal */}
      <ConfirmActionModal
        open={isLinkConfirmOpen}
        variant="primary"
        title={selectedProjectId ? 'Link survey to event?' : 'Unlink survey from event?'}
        description={
          selectedProjectId ? (
            <>
              Link this survey to{' '}
              <strong className="text-[#30232A]">
                {myProjects.find((p) => p.id === selectedProjectId)?.project_name || 'the selected event'}
              </strong>
              ?
            </>
          ) : (
            'Remove the event link and make this a standalone survey?'
          )
        }
        confirmLabel="Yes, Update Link"
        isLoading={linkProjectMutation.isPending}
        onCancel={() => setIsLinkConfirmOpen(false)}
        onConfirm={() => linkProjectMutation.mutate(selectedProjectId)}
      />

      {survey.status !== 'draft' && (
        <FloatingSurveyAIChat surveyId={survey.id} surveyTitle={survey.title} />
      )}
    </div>
  );
}

export default function SurveyDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-stone-500 mt-3">Loading survey...</p>
        </div>
      }
    >
      <SurveyDetailContent />
    </Suspense>
  );
}
