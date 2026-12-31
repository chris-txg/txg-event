'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  createSurveySchema,
  parseDomainsInput,
  parseEmailsInput,
} from '@/features/surveys/schemas/survey.schema';

type SurveyFormInput = z.input<typeof createSurveySchema>;
type SurveyFormOutput = z.output<typeof createSurveySchema>;
import {
  SurveyDetail,
  SurveyVisibility,
  PrivateAccessMode,
  DuplicateRule,
} from '@/features/surveys/types/survey.types';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { SurveyApiError } from '@/features/surveys/hooks/useSurveys';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import {
  ClipboardList,
  FolderKanban,
  Calendar,
  Lock,
  Globe,
  ShieldCheck,
  UserCheck,
  Clock,
  ArrowLeft,
  Save,
  KeyRound,
  MailCheck,
  Sparkles,
  Check,
} from 'lucide-react';
import { scrollToFirstFormError, getNowDateTimeLocalString } from '@/lib/utils/formValidation';
import { getFieldClass } from '@/lib/utils/formStyles';

function toLocalDatetimeInput(isoString?: string | null): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => n.toString().padStart(2, '0');
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const mins = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${mins}`;
  } catch {
    return '';
  }
}

function toBackendIsoString(localValue?: string | null): string | null {
  if (!localValue || localValue.trim() === '') return null;
  try {
    const d = new Date(localValue);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  } catch {
    return null;
  }
}

export interface SurveyFormSubmitPayload {
  project?: string | null;
  title: string;
  description?: string;
  visibility: SurveyVisibility;
  private_access_mode: PrivateAccessMode;
  access_passcode?: string;
  allowed_email_domains?: string[];
  allowed_emails?: string[];
  allow_anonymous: boolean;
  duplicate_rule: DuplicateRule;
  start_date?: string | null;
  end_date?: string | null;
}

export interface SurveyFormProps {
  mode: 'create' | 'edit';
  initialData?: SurveyDetail;
  lockedProjectId?: string;
  lockedProjectName?: string;
  onSubmit: (payload: SurveyFormSubmitPayload) => Promise<void>;
  isSubmitting: boolean;
  submitError?: string | null;
}

export function SurveyForm({
  mode,
  initialData,
  lockedProjectId,
  lockedProjectName,
  onSubmit,
  isSubmitting,
  submitError: externalSubmitError,
}: SurveyFormProps) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const canCreateEvent = !isAuthLoading && user?.user_type !== 'VENDOR';
  const [generalError, setGeneralError] = useState<string | null>(null);

  // Fetch organiser projects if not pre-locked
  const shouldFetchProjects = !lockedProjectId;
  const { data: projects, isLoading: isLoadingProjects } = useQuery({
    queryKey: ['projects', 'selector'],
    queryFn: async () => {
      const res = await projectClientService.getProjects({ page_size: 100 });
      if (!res.ok || !res.data) {
        throw new Error('Failed to load projects');
      }
      return res.data.results;
    },
    enabled: shouldFetchProjects,
    staleTime: 5 * 60 * 1000,
  });

  const effectiveProjectId =
    lockedProjectId ||
    initialData?.project ||
    '';

  const defaultValues: SurveyFormInput = {
    project: effectiveProjectId,
    title: initialData?.title ?? '',
    description: initialData?.description ?? '',
    visibility: initialData?.visibility ?? 'public',
    private_access_mode: initialData?.private_access_mode ?? 'registered_users',
    access_passcode: initialData?.access_passcode ?? '',
    allowed_email_domains_input: (initialData?.allowed_email_domains ?? []).join(', '),
    allowed_emails_input: (initialData?.allowed_emails ?? []).join('\n'),
    allow_anonymous: initialData?.allow_anonymous ?? false,
    duplicate_rule: initialData?.duplicate_rule ?? 'one_per_user',
    start_date: toLocalDatetimeInput(initialData?.start_date),
    end_date: toLocalDatetimeInput(initialData?.end_date),
  };

  const [minDateTime, setMinDateTime] = useState<string | undefined>(undefined);

  useEffect(() => {
    setMinDateTime(getNowDateTimeLocalString());
  }, []);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isDirty },
  } = useForm<SurveyFormInput>({
    resolver: zodResolver(createSurveySchema),
    defaultValues,
  });

  useEffect(() => {
    if (mode === 'create') {
      reset({
        project: effectiveProjectId,
        title: '',
        description: '',
        visibility: 'public',
        private_access_mode: 'registered_users',
        access_passcode: '',
        allowed_email_domains_input: '',
        allowed_emails_input: '',
        allow_anonymous: false,
        duplicate_rule: 'one_per_user',
        start_date: '',
        end_date: '',
      });
    }
  }, [mode, effectiveProjectId, reset]);

  // Keep project field updated when effectiveProjectId changes
  useEffect(() => {
    if (effectiveProjectId) {
      setValue('project', effectiveProjectId, { shouldValidate: true });
    }
  }, [effectiveProjectId, setValue]);

  const watchedProject = watch('project');
  const watchedTitle = watch('title');
  const watchedDescription = watch('description');
  const watchedStartDate = watch('start_date');
  const watchedEndDate = watch('end_date');
  const watchedAllowAnonymous = watch('allow_anonymous');
  const watchedVisibility = watch('visibility');
  const watchedPrivateMode = watch('private_access_mode') ?? 'registered_users';
  const watchedDuplicateRule = watch('duplicate_rule') ?? 'one_per_user';
  const [pendingPayload, setPendingPayload] = useState<SurveyFormSubmitPayload | null>(null);

  const selectedProjectLabel = lockedProjectId
    ? lockedProjectName || initialData?.project_name || 'Current Event Project'
    : watchedProject
      ? projects?.find((p) => p.id === watchedProject)?.project_name ||
        initialData?.project_name ||
        'Linked Event'
      : '';

  const accessSummaryLabel =
    watchedVisibility === 'public'
      ? 'Open Link'
      : watchedPrivateMode === 'passcode'
        ? 'Passcode Lock'
        : watchedPrivateMode === 'email_list'
          ? 'Email / Domain OTP'
          : 'Registered Users';

  const duplicateSummaryLabel =
    watchedDuplicateRule === 'one_per_user'
      ? 'One per User'
      : watchedDuplicateRule === 'one_per_ip'
        ? 'One per IP'
        : 'Allow Multiple';

  const scheduleSummaryLabel =
    watchedStartDate && watchedEndDate
      ? `${watchedStartDate.slice(0, 10)} → ${watchedEndDate.slice(0, 10)}`
      : watchedStartDate
        ? `Starts ${watchedStartDate.slice(0, 10)}`
        : watchedEndDate
          ? `Ends ${watchedEndDate.slice(0, 10)}`
          : 'Immediate / Open';

  const handleGeneratePasscode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    setValue('access_passcode', code, { shouldValidate: true, shouldDirty: true });
  };

  const handleFormSubmit = (data: SurveyFormInput) => {
    setGeneralError(null);
    const validated = data as SurveyFormOutput;
    const isPrivate = validated.visibility === 'private';
    const privateMode: PrivateAccessMode = isPrivate
      ? (validated.private_access_mode ?? 'registered_users')
      : 'registered_users';

    const formattedPayload: SurveyFormSubmitPayload = {
      project: validated.project ? validated.project : null,
      title: validated.title.trim(),
      description: validated.description?.trim() || undefined,
      visibility: validated.visibility,
      private_access_mode: privateMode,
      access_passcode:
        isPrivate && privateMode === 'passcode'
          ? (validated.access_passcode ?? '').trim()
          : '',
      allowed_email_domains:
        isPrivate && privateMode === 'email_list'
          ? parseDomainsInput(validated.allowed_email_domains_input)
          : [],
      allowed_emails:
        isPrivate && privateMode === 'email_list'
          ? parseEmailsInput(validated.allowed_emails_input)
          : [],
      allow_anonymous: validated.allow_anonymous,
      duplicate_rule: validated.duplicate_rule,
      start_date: toBackendIsoString(validated.start_date),
      end_date: toBackendIsoString(validated.end_date),
    };
    setPendingPayload(formattedPayload);
  };

  const executeFormSubmit = async () => {
    if (!pendingPayload) return;
    const payload = pendingPayload;
    setPendingPayload(null);
    setGeneralError(null);
    try {
      await onSubmit(payload);
    } catch (err) {
      if (err instanceof SurveyApiError) {
        setGeneralError(err.message);
      } else if (err instanceof Error) {
        setGeneralError(err.message);
      } else {
        setGeneralError('An unexpected error occurred while saving the survey.');
      }
    }
  };

  const activeError = externalSubmitError || generalError;

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit, (errs) => scrollToFirstFormError(errs))}
      className="space-y-6 text-left w-full"
      autoComplete="off"
      noValidate
    >
      {activeError && (
        <Alert variant="error" className="animate-shake">
          {activeError}
        </Alert>
      )}

      {/* Full-Width Split-Screen Builder (8/12 Form Cards + 4/12 Sticky Live Summary & Jump Rail) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* ==================== LEFT COLUMN (8/12): 3 NUMBERED COLOR-CODED SECTIONS ==================== */}
        <div className="xl:col-span-8 space-y-6">
          {/* Section 01: Project Association (Royal Plum -> Mulberry Orchid -> Coral) */}
          <section
            id="survey-section-event"
            className="services-reveal-1 vendor-elevated-surface rounded-3xl overflow-hidden scroll-mt-6"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D95D52]" />
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#F2E7EC]">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F6ECFA] to-[#EFE0F5] border border-[#DFC2EB] text-[#5B2360] flex items-center justify-center shrink-0 shadow-xs">
                    <FolderKanban className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#9C4287]">
                        Step 01
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F6ECFA] text-[#6E2C66]">
                        {lockedProjectId ? 'Linked Event' : 'Optional'}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#24131A] tracking-tight">
                      Event Association
                    </h3>
                    <p className="text-xs text-[#75666D]">
                      Optionally link this survey to an Event, or keep it standalone and link it later.
                    </p>
                  </div>
                </div>
              </div>

              {lockedProjectId ? (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#59424D]">
                    Assigned Project
                  </label>
                  <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[#E5D5DF] bg-[#FCF8FA] text-sm text-[#421827]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FolderKanban className="w-4 h-4 text-[#762D46] shrink-0" />
                      <span className="font-bold truncate">
                        {lockedProjectName || initialData?.project_name || 'Current Event Project'}
                      </span>
                      <span className="text-xs text-[#75666D] font-mono hidden sm:inline truncate">
                        ({lockedProjectId || initialData?.project})
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F6ECFA] text-[#5B2360] border border-[#DFC2EB] shrink-0">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  </div>
                  <input type="hidden" {...register('project')} />
                </div>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="survey-project-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#59424D]"
                  >
                    Link Event{' '}
                    <span className="text-[#9A858F] font-normal normal-case">(Optional)</span>
                  </label>

                  {isLoadingProjects ? (
                    <div className="flex items-center gap-2 p-3 text-xs text-[#75666D] bg-[#FCF8FA] rounded-2xl border border-[#E5D5DF]">
                      <Spinner size="sm" />
                      <span>Loading your events...</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <select
                        id="survey-project-select"
                        aria-invalid={Boolean(errors.project)}
                        {...register('project')}
                        className={getFieldClass(
                          Boolean(errors.project),
                          'cursor-pointer rounded-2xl py-3 px-4 bg-[#FCF9FA]'
                        )}
                      >
                        <option value="">-- Standalone (No Linked Event) --</option>
                        {projects?.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.project_name} ({proj.event_category || 'General'})
                          </option>
                        ))}
                      </select>
                      {errors.project && (
                        <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                          {errors.project.message}
                        </p>
                      )}
                      {(!projects || projects.length === 0) && (
                        <p className="text-xs text-[#75666D]">
                          You can create this survey as a standalone survey.
                          {canCreateEvent && (
                            <>
                              {' '}
                              You can also{' '}
                              <Link
                                href="/projects/new"
                                className="text-[#762D46] font-semibold hover:underline"
                              >
                                create an event
                              </Link>{' '}
                              and link it later.
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 02: Survey Information (Burgundy -> Sunset Coral -> Gold) */}
          <section
            id="survey-section-info"
            className="services-reveal-2 vendor-elevated-surface rounded-3xl overflow-hidden scroll-mt-6"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]" />
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#F2E7EC]">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FDEEE9] to-[#FCE2D9] border border-[#F3C9BC] text-[#C2453B] flex items-center justify-center shrink-0 shadow-xs">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#C2453B]">
                        Step 02
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FDEEE9] text-[#B83E35]">
                        Required
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#24131A] tracking-tight">
                      Survey Information
                    </h3>
                    <p className="text-xs text-[#75666D]">
                      Define public title, respondent instructions, and scheduling.
                    </p>
                  </div>
                </div>
              </div>

              {/* Title */}
              <Input
                label="Survey Title"
                required
                placeholder="e.g. 2026 Tech Summit Attendee Preferences & Feedback"
                error={errors.title?.message}
                {...register('title')}
              />

              {/* Description */}
              <div className="space-y-1.5">
                <label
                  htmlFor="survey-description"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#59424D]"
                >
                  Description / Instructions
                </label>
                <textarea
                  id="survey-description"
                  rows={4}
                  placeholder="Explain the purpose of this survey, expected completion time, or guidelines for respondents..."
                  aria-invalid={Boolean(errors.description)}
                  className={getFieldClass(
                    Boolean(errors.description),
                    'resize-y rounded-2xl px-4 py-3 bg-[#FCF9FA]'
                  )}
                  {...register('description')}
                />
                {errors.description && (
                  <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                    {errors.description.message}
                  </p>
                )}
              </div>

              {/* Dates Schedule Tray */}
              <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-[#FCF8FA] via-[#FFFBF8] to-[#FEF9F2] border border-[#EFE2E8]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="survey-start-date"
                      className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#59424D]"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#762D46]" />
                      <span>
                        Start Date &amp; Time{' '}
                        <span className="font-normal normal-case text-[#9A858F]">(Optional)</span>
                      </span>
                    </label>
                    <input
                      id="survey-start-date"
                      type="datetime-local"
                      min={mode === 'create' ? minDateTime : undefined}
                      aria-invalid={Boolean(errors.start_date)}
                      className={getFieldClass(Boolean(errors.start_date), 'bg-white')}
                      {...register('start_date')}
                    />
                    {errors.start_date && (
                      <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                        {errors.start_date.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="survey-end-date"
                      className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#59424D]"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#C88A1E]" />
                      <span>
                        End Date &amp; Time{' '}
                        <span className="font-normal normal-case text-[#9A858F]">(Optional)</span>
                      </span>
                    </label>
                    <input
                      id="survey-end-date"
                      type="datetime-local"
                      min={watchedStartDate || (mode === 'create' ? minDateTime : undefined)}
                      aria-invalid={Boolean(errors.end_date)}
                      className={getFieldClass(Boolean(errors.end_date), 'bg-white')}
                      {...register('end_date')}
                    />
                    {errors.end_date && (
                      <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                        {errors.end_date.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 03: Participation Rules & Visibility (Plum -> Burgundy -> Jewel Emerald) */}
          <section
            id="survey-section-rules"
            className="services-reveal-3 vendor-elevated-surface rounded-3xl overflow-hidden scroll-mt-6"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#1E8E73]" />
            <div className="p-6 sm:p-7 space-y-6">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#F2E7EC]">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#E9F7F3] to-[#DDF2EC] border border-[#BFE6DC] text-[#17725C] flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#17725C]">
                        Step 03
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E9F7F3] text-[#17725C]">
                        Access &amp; Privacy
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#24131A] tracking-tight">
                      Participation Rules &amp; Visibility
                    </h3>
                    <p className="text-xs text-[#75666D]">
                      Configure respondent eligibility, privacy policies, and duplicate submission
                      controls.
                    </p>
                  </div>
                </div>
              </div>

              {/* Visibility */}
              <div className="space-y-2.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#59424D]">
                  Survey Visibility <span className="text-[#D95D52] font-bold ml-0.5">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label
                    className={`survey-option-card block p-4 rounded-2xl cursor-pointer ${
                      watchedVisibility === 'public'
                        ? 'border-2 border-[#1E8E73] bg-gradient-to-br from-[#F2FBF8] to-white shadow-sm'
                        : errors.visibility
                          ? 'border border-rose-400 bg-rose-50/10'
                          : 'border border-[#E3D3DC] bg-white hover:border-[#1E8E73]/50'
                    }`}
                  >
                    <input
                      type="radio"
                      value="public"
                      {...register('visibility')}
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-xl bg-[#E4F6F0] text-[#17725C] flex items-center justify-center shrink-0">
                          <Globe className="w-4 h-4" />
                        </span>
                        <span className="text-sm font-extrabold text-[#24131A]">Public Survey</span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          watchedVisibility === 'public'
                            ? 'bg-[#1E8E73] text-white'
                            : 'border-2 border-[#D6C3CE]'
                        }`}
                      >
                        {watchedVisibility === 'public' && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>
                    <p className="text-xs text-[#68555E] mt-2 leading-relaxed">
                      Discoverable by audience members; anyone with link can take it when published.
                    </p>
                  </label>

                  <label
                    className={`survey-option-card block p-4 rounded-2xl cursor-pointer ${
                      watchedVisibility === 'private'
                        ? 'border-2 border-[#762D46] bg-gradient-to-br from-[#FAF0F8] to-white shadow-sm'
                        : errors.visibility
                          ? 'border border-rose-400 bg-rose-50/10'
                          : 'border border-[#E3D3DC] bg-white hover:border-[#9C4287]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      value="private"
                      {...register('visibility')}
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-xl bg-[#F6ECFA] text-[#6E2C66] flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4" />
                        </span>
                        <span className="text-sm font-extrabold text-[#24131A]">
                          Private Survey
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          watchedVisibility === 'private'
                            ? 'bg-[#762D46] text-white'
                            : 'border-2 border-[#D6C3CE]'
                        }`}
                      >
                        {watchedVisibility === 'private' && (
                          <Check className="w-3 h-3 stroke-[3]" />
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-[#68555E] mt-2 leading-relaxed">
                      Restricted access — protect with a passcode, verified guest email/domain OTP,
                      or registered accounts.
                    </p>
                  </label>
                </div>
                {errors.visibility && (
                  <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                    {errors.visibility.message}
                  </p>
                )}
              </div>

              {/* Hybrid Private Access Lock Method (shown only when Private is selected) */}
              {watchedVisibility === 'private' && (
                <div className="survey-panel-reveal p-5 rounded-2xl border border-[#E2C5EB] bg-gradient-to-br from-[#FBF6FD] via-[#FDF8FA] to-[#FFFBF7] space-y-4">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#5B2360]">
                      Private Access Method <span className="text-[#D95D52] font-bold ml-0.5">*</span>
                    </label>
                    <p className="text-xs text-[#68555E] mt-0.5">
                      Pick one lock type for this survey. Respondents only need to verify with the
                      option you select below.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label
                      className={`survey-option-card block p-3.5 rounded-xl cursor-pointer ${
                        watchedPrivateMode === 'passcode'
                          ? 'border-2 border-[#762D46] bg-[#FAF0F4]/70 shadow-xs'
                          : 'border border-[#E2D2DC] bg-white hover:border-[#762D46]/50'
                      }`}
                    >
                      <input
                        type="radio"
                        value="passcode"
                        {...register('private_access_mode')}
                        className="sr-only"
                      />
                      <div className="flex items-center gap-2 text-xs font-bold text-[#24131A]">
                        <KeyRound className="w-3.5 h-3.5 text-[#762D46] shrink-0" />
                        <span>Passcode</span>
                      </div>
                      <p className="text-[11px] text-[#75666D] mt-1 leading-snug">
                        Anyone with the link + code can open &amp; submit. No account needed.
                      </p>
                    </label>

                    <label
                      className={`survey-option-card block p-3.5 rounded-xl cursor-pointer ${
                        watchedPrivateMode === 'email_list'
                          ? 'border-2 border-[#762D46] bg-[#FAF0F4]/70 shadow-xs'
                          : 'border border-[#E2D2DC] bg-white hover:border-[#762D46]/50'
                      }`}
                    >
                      <input
                        type="radio"
                        value="email_list"
                        {...register('private_access_mode')}
                        className="sr-only"
                      />
                      <div className="flex items-center gap-2 text-xs font-bold text-[#24131A]">
                        <MailCheck className="w-3.5 h-3.5 text-[#9C4287] shrink-0" />
                        <span>Guest Email / Domain</span>
                      </div>
                      <p className="text-[11px] text-[#75666D] mt-1 leading-snug">
                        Only listed emails or @company domains. Verified via 6-digit email OTP.
                      </p>
                    </label>

                    <label
                      className={`survey-option-card block p-3.5 rounded-xl cursor-pointer ${
                        watchedPrivateMode === 'registered_users'
                          ? 'border-2 border-[#762D46] bg-[#FAF0F4]/70 shadow-xs'
                          : 'border border-[#E2D2DC] bg-white hover:border-[#762D46]/50'
                      }`}
                    >
                      <input
                        type="radio"
                        value="registered_users"
                        {...register('private_access_mode')}
                        className="sr-only"
                      />
                      <div className="flex items-center gap-2 text-xs font-bold text-[#24131A]">
                        <Lock className="w-3.5 h-3.5 text-[#5B2360] shrink-0" />
                        <span>Registered Users Only</span>
                      </div>
                      <p className="text-[11px] text-[#75666D] mt-1 leading-snug">
                        Respondents must sign in to an Event Manager account.
                      </p>
                    </label>
                  </div>

                  {watchedPrivateMode === 'passcode' && (
                    <div className="survey-panel-reveal pt-3 border-t border-[#E2C5EB]/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="survey-access-passcode"
                          className="block text-[11px] font-bold uppercase tracking-wider text-[#5B2360]"
                        >
                          Access Passcode <span className="text-[#D95D52] font-bold">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleGeneratePasscode}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF0F4] hover:bg-[#F3DFE8] text-[11px] font-bold text-[#762D46] border border-[#E5C8D4] transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Generate Code</span>
                        </button>
                      </div>
                      <input
                        id="survey-access-passcode"
                        type="text"
                        maxLength={32}
                        placeholder="e.g. SUMMIT2026"
                        aria-invalid={Boolean(errors.access_passcode)}
                        className={getFieldClass(
                          Boolean(errors.access_passcode),
                          'font-mono font-bold tracking-widest bg-white'
                        )}
                        {...register('access_passcode')}
                      />
                      {errors.access_passcode ? (
                        <p className="text-xs text-rose-600 font-medium leading-tight">
                          {errors.access_passcode.message}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#75666D]">
                          4 to 32 characters. Share this code alongside your survey link (or show it
                          on stage/QR slide).
                        </p>
                      )}
                    </div>
                  )}

                  {watchedPrivateMode === 'email_list' && (
                    <div className="survey-panel-reveal pt-3 border-t border-[#E2C5EB]/70 space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="survey-allowed-domains"
                          className="block text-[11px] font-bold uppercase tracking-wider text-[#5B2360]"
                        >
                          Allowed Email Domains
                        </label>
                        <input
                          id="survey-allowed-domains"
                          type="text"
                          placeholder="e.g. acme.com, partner.org"
                          aria-invalid={Boolean(errors.allowed_email_domains_input)}
                          className={getFieldClass(
                            Boolean(errors.allowed_email_domains_input),
                            'bg-white'
                          )}
                          {...register('allowed_email_domains_input')}
                        />
                        {errors.allowed_email_domains_input ? (
                          <p className="text-xs text-rose-600 font-medium leading-tight">
                            {errors.allowed_email_domains_input.message}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#75666D]">
                            Separate multiple domains with commas. Any guest with a matching work
                            email can request a 6-digit OTP.
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="survey-allowed-emails"
                          className="block text-[11px] font-bold uppercase tracking-wider text-[#5B2360]"
                        >
                          Invited Guest Emails{' '}
                          <span className="text-[#9A858F] font-normal normal-case">
                            (Optional if domains set)
                          </span>
                        </label>
                        <textarea
                          id="survey-allowed-emails"
                          rows={3}
                          placeholder={'alice@gmail.com\nbob@outlook.com'}
                          aria-invalid={Boolean(errors.allowed_emails_input)}
                          className={getFieldClass(
                            Boolean(errors.allowed_emails_input),
                            'bg-white resize-y font-mono text-xs'
                          )}
                          {...register('allowed_emails_input')}
                        />
                        {errors.allowed_emails_input ? (
                          <p className="text-xs text-rose-600 font-medium leading-tight">
                            {errors.allowed_emails_input.message}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#75666D]">
                            Enter one email per line or comma-separated. Guests verify their inbox
                            with a 6-digit code before opening the survey.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Duplicate Rules */}
              <div className="space-y-2.5 pt-2 border-t border-[#F2E7EC]">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#59424D]">
                  Duplicate Response Prevention
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      value: 'one_per_user',
                      label: 'One per User Account',
                      desc: 'Requires respondent sign-in',
                    },
                    {
                      value: 'one_per_ip',
                      label: 'One per IP Address',
                      desc: 'Device & network tracking',
                    },
                    {
                      value: 'allow_multiple',
                      label: 'Allow Multiple',
                      desc: 'Unrestricted submissions',
                    },
                  ].map((opt) => {
                    const isSelected = watchedDuplicateRule === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`survey-option-card block p-3.5 rounded-2xl cursor-pointer ${
                          isSelected
                            ? 'border-2 border-[#762D46] bg-[#FAF0F4]/60'
                            : 'border border-[#E3D3DC] bg-white hover:border-[#762D46]/50'
                        }`}
                      >
                        <input
                          type="radio"
                          value={opt.value}
                          {...register('duplicate_rule')}
                          className="sr-only"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#24131A]">{opt.label}</span>
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-[#762D46] text-white'
                                : 'border-2 border-[#D6C3CE]'
                            }`}
                          >
                            {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#68555E] mt-1">{opt.desc}</p>
                      </label>
                    );
                  })}
                </div>
                {errors.duplicate_rule && (
                  <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">
                    {errors.duplicate_rule.message}
                  </p>
                )}
              </div>

              {/* Anonymous Toggle */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-gradient-to-r from-[#FCF8FA] to-[#FFFDFB] border border-[#EAE0E6]">
                <div className="flex items-start gap-3 pr-2">
                  <span className="w-9 h-9 rounded-xl bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8] flex items-center justify-center shrink-0 mt-0.5">
                    <UserCheck className="w-4 h-4" />
                  </span>
                  <div className="space-y-0.5">
                    <div className="text-sm font-bold text-[#24131A]">
                      Allow Anonymous Submissions
                    </div>
                    <p className="text-xs text-[#68555E] leading-relaxed">
                      When enabled, respondents will not have their usernames or accounts recorded
                      with their answers.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    {...register('allow_anonymous')}
                  />
                  <div className="relative w-12 h-7 bg-[#CFC0C8] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#762D46]/30 rounded-full peer transition-colors peer-checked:bg-[#762D46] after:content-[''] after:absolute after:top-1 after:left-1 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-sm after:transition-transform peer-checked:after:translate-x-5" />
                </label>
              </div>
            </div>
          </section>

          {/* Bottom Form Submission Actions */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <BackButton
              fallbackHref={
                lockedProjectId
                  ? `/projects/${lockedProjectId}`
                  : initialData?.id
                    ? `/surveys/${initialData.id}`
                    : '/surveys'
              }
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/90 hover:bg-white border border-[#E3D3DC] text-xs font-bold text-[#594951] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </BackButton>

            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              disabled={isSubmitting}
              className="vendor-cta-primary rounded-2xl px-6 py-3 shadow-md"
            >
              <Save className="w-4 h-4 mr-1.5" />
              <span>{mode === 'create' ? 'Create Survey & Continue' : 'Save Changes'}</span>
            </Button>
          </div>
        </div>

        {/* ==================== RIGHT COLUMN (4/12): STICKY LIVE SUMMARY & JUMP RAIL ==================== */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6 space-y-5 services-reveal-4">
          {/* Live Survey Setup Summary Card */}
          <div className="vendor-elevated-surface rounded-3xl overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]" />

            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#7D6A74]">
                  Survey Summary
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    watchedVisibility === 'public'
                      ? 'bg-[#E9F7F3] text-[#17725C] border-[#BFE6DC]'
                      : 'bg-[#F6ECFA] text-[#5B2360] border-[#DFC2EB]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      watchedVisibility === 'public' ? 'bg-[#1E8E73]' : 'bg-[#9C4287]'
                    }`}
                  />
                  <span>{watchedVisibility === 'public' ? 'Public' : 'Private'}</span>
                </span>
              </div>

              {/* Mini Live Preview */}
              <div className="rounded-2xl p-4 bg-gradient-to-br from-[#FCF7FA] via-white to-[#FFF9F2] border border-[#EFE2E8] space-y-1.5">
                <p className="text-[11px] font-bold text-[#9C4287] uppercase tracking-wider truncate">
                  {selectedProjectLabel ? `Event · ${selectedProjectLabel}` : 'Standalone Survey'}
                </p>
                <h4 className="text-base font-extrabold text-[#24131A] leading-snug break-words">
                  {watchedTitle?.trim() || 'Untitled Audience Survey'}
                </h4>
                <p className="text-xs text-[#75666D] line-clamp-2">
                  {watchedDescription?.trim() ||
                    'Your survey instructions will appear here for respondents.'}
                </p>
              </div>

              {/* Hairline Live Configuration Spec List */}
              <div className="space-y-3 text-xs pt-3 border-t border-[#F2E7EC]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D] font-medium">Access Control</span>
                  <span
                    className={`font-bold text-right ${
                      watchedVisibility === 'public' ? 'text-[#17725C]' : 'text-[#5B2360]'
                    }`}
                  >
                    {accessSummaryLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D] font-medium">Duplicate Rule</span>
                  <span className="font-bold text-[#24131A] text-right">
                    {duplicateSummaryLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D] font-medium">Anonymous Mode</span>
                  <span
                    className={`font-bold text-right ${
                      watchedAllowAnonymous ? 'text-[#762D46]' : 'text-[#68555E]'
                    }`}
                  >
                    {watchedAllowAnonymous ? 'Enabled' : 'Off'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D] font-medium">Schedule</span>
                  <span className="font-bold text-[#24131A] text-right">
                    {scheduleSummaryLabel}
                  </span>
                </div>
              </div>

              {/* Sticky Primary Submit CTA */}
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                disabled={isSubmitting}
                className="vendor-cta-primary w-full py-3.5 px-5 rounded-2xl text-white font-bold text-sm shadow-md"
              >
                <Save className="w-4 h-4 mr-1.5" />
                <span>{mode === 'create' ? 'Create Survey & Continue' : 'Save Changes'}</span>
              </Button>
            </div>
          </div>

          {/* Quick Section Jump Rail */}
          <div className="rounded-2xl p-4 bg-white/85 backdrop-blur-sm border border-[#EADCE3] space-y-1.5">
            <p className="px-2 text-[10px] font-extrabold uppercase tracking-widest text-[#8C7582]">
              Jump to Section
            </p>
            <a
              href="#survey-section-event"
              className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#FAF0F4] text-xs font-semibold text-[#30232A] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-md bg-[#F6ECFA] text-[#5B2360] text-[10px] font-extrabold flex items-center justify-center">
                  01
                </span>
                <span>Event Association</span>
              </span>
              <span
                className={`text-[10px] ${
                  selectedProjectLabel
                    ? 'font-bold text-[#5B2360]'
                    : 'font-semibold text-[#9A858F]'
                }`}
              >
                {selectedProjectLabel ? 'Linked ✓' : 'Optional'}
              </span>
            </a>
            <a
              href="#survey-section-info"
              className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#FAF0F4] text-xs font-semibold text-[#30232A] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-md bg-[#FDEEE9] text-[#C2453B] text-[10px] font-extrabold flex items-center justify-center">
                  02
                </span>
                <span>Survey Information</span>
              </span>
              <span
                className={`text-[10px] font-bold ${
                  watchedTitle?.trim() ? 'text-[#17725C]' : 'text-[#C2453B]'
                }`}
              >
                {watchedTitle?.trim() ? 'Ready ✓' : 'Required'}
              </span>
            </a>
            <a
              href="#survey-section-rules"
              className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#FAF0F4] text-xs font-semibold text-[#30232A] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-md bg-[#E9F7F3] text-[#17725C] text-[10px] font-extrabold flex items-center justify-center">
                  03
                </span>
                <span>Participation &amp; Rules</span>
              </span>
              <span className="text-[10px] font-bold text-[#17725C]">Ready</span>
            </a>
          </div>
        </aside>
      </div>

      <ConfirmActionModal
        open={Boolean(pendingPayload)}
        variant="primary"
        title={mode === 'create' ? 'Create this survey?' : 'Save survey changes?'}
        description={
          mode === 'create' ? (
            <>
              Create the survey{' '}
              <strong className="text-[#30232A]">{pendingPayload?.title}</strong> and proceed to
              add questions?
            </>
          ) : (
            <>
              Save your updated settings for{' '}
              <strong className="text-[#30232A]">{pendingPayload?.title}</strong>?
            </>
          )
        }
        confirmLabel={mode === 'create' ? 'Yes, Create Survey' : 'Yes, Save Changes'}
        isLoading={isSubmitting}
        onCancel={() => setPendingPayload(null)}
        onConfirm={() => {
          void executeFormSubmit();
        }}
      />
    </form>
  );
}
