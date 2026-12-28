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

  const watchedAllowAnonymous = watch('allow_anonymous');
  const watchedVisibility = watch('visibility');
  const watchedPrivateMode = watch('private_access_mode') ?? 'registered_users';
  const [pendingPayload, setPendingPayload] = useState<SurveyFormSubmitPayload | null>(null);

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
      className="space-y-8 text-left max-w-4xl"
      autoComplete="off"
      noValidate
    >
      {activeError && (
        <Alert variant="error" className="animate-shake">
          {activeError}
        </Alert>
      )}

      {/* Section 1: Project Association */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-[#F8EFF2]">
          <div className="w-10 h-10 rounded-xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center">
            <FolderKanban className="w-5 h-5 text-[#A84A63]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#30232A]">Event Association</h3>
            <p className="text-xs text-[#75666D]">
              Optionally link this survey to an Event, or keep it standalone and link it later.
            </p>
          </div>
        </div>

        {lockedProjectId ? (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80">
              Assigned Project
            </label>
            <div className="flex items-center justify-between p-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-[#421827]">
              <div className="flex items-center gap-2.5">
                <FolderKanban className="w-4 h-4 text-[#762D46]" />
                <span className="font-semibold">
                  {lockedProjectName || initialData?.project_name || 'Current Event Project'}
                </span>
                <span className="text-xs text-stone-500 font-mono">
                  ({lockedProjectId || initialData?.project})
                </span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-200 text-stone-700">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            </div>
            <input type="hidden" {...register('project')} />
          </div>
        ) : (
          <div className="space-y-1.5">
            <label
              htmlFor="survey-project-select"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80"
            >
              Link Event <span className="text-stone-400 font-normal normal-case">(Optional)</span>
            </label>

            {isLoadingProjects ? (
              <div className="flex items-center gap-2 p-3 text-xs text-stone-500 bg-stone-50 rounded-xl border border-stone-200">
                <Spinner size="sm" />
                <span>Loading your events...</span>
              </div>
            ) : (
              <div className="space-y-2">
                <select
                  id="survey-project-select"
                  aria-invalid={Boolean(errors.project)}
                  {...register('project')}
                  className={getFieldClass(Boolean(errors.project), 'cursor-pointer')}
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
                  <p className="text-xs text-stone-500">
                    You can create this survey as a standalone survey.
                    {canCreateEvent && <> You can also{' '}
                      <Link href="/projects/new" className="text-[#762D46] font-semibold hover:underline">create an event</Link>{' '}
                      and link it later.
                    </>}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section 2: Survey Metadata */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-[#F8EFF2]">
          <div className="w-10 h-10 rounded-xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center">
            <ClipboardList className="w-5 h-5 text-[#A84A63]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#30232A]">Survey Information</h3>
            <p className="text-xs text-[#75666D]">
              Define public title, respondent instructions, and scheduling.
            </p>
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
            className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80"
          >
            Description / Instructions
          </label>
          <textarea
            id="survey-description"
            rows={4}
            placeholder="Explain the purpose of this survey, expected completion time, or guidelines for respondents..."
            aria-invalid={Boolean(errors.description)}
            className={getFieldClass(Boolean(errors.description), 'resize-y')}
            {...register('description')}
          />
          {errors.description && (
            <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.description.message}</p>
          )}
        </div>

        {/* Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="space-y-1.5">
            <label
              htmlFor="survey-start-date"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80 flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-[#762D46]" />
              Start Date & Time (Optional)
            </label>
            <input
              id="survey-start-date"
              type="datetime-local"
              min={mode === 'create' ? minDateTime : undefined}
              aria-invalid={Boolean(errors.start_date)}
              className={getFieldClass(Boolean(errors.start_date))}
              {...register('start_date')}
            />
            {errors.start_date && (
              <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.start_date.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="survey-end-date"
              className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80 flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-[#762D46]" />
              End Date & Time (Optional)
            </label>
            <input
              id="survey-end-date"
              type="datetime-local"
              min={watch('start_date') || (mode === 'create' ? minDateTime : undefined)}
              aria-invalid={Boolean(errors.end_date)}
              className={getFieldClass(Boolean(errors.end_date))}
              {...register('end_date')}
            />
            {errors.end_date && (
              <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.end_date.message}</p>
            )}
          </div>
        </div>
      </div>

      {/* Section 3: Participation & Compliance Policies */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-[#F8EFF2]">
          <div className="w-10 h-10 rounded-xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#A84A63]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#30232A]">Participation Rules & Visibility</h3>
            <p className="text-xs text-[#75666D]">
              Configure respondent eligibility, privacy policies, and duplicate submission controls.
            </p>
          </div>
        </div>

        {/* Visibility */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80">
            Survey Visibility <span className="text-rose-500 font-bold ml-1">*</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/30 ${
                errors.visibility ? 'border-rose-400 bg-rose-50/10' : 'border-stone-200 hover:border-[#762D46]/40'
              }`}
            >
              <input
                type="radio"
                value="public"
                {...register('visibility')}
                className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
              />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#30232A]">
                  <Globe className="w-4 h-4 text-emerald-600" />
                  <span>Public Survey</span>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Discoverable by audience members; anyone with link can take it when published.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/30 ${
                errors.visibility ? 'border-rose-400 bg-rose-50/10' : 'border-stone-200 hover:border-[#762D46]/40'
              }`}
            >
              <input
                type="radio"
                value="private"
                {...register('visibility')}
                className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
              />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#30232A]">
                  <Lock className="w-4 h-4 text-purple-600" />
                  <span>Private Survey</span>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Restricted access — protect with a passcode, verified guest email/domain OTP, or registered accounts.
                </p>
              </div>
            </label>
          </div>
          {errors.visibility && (
            <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.visibility.message}</p>
          )}
        </div>

        {/* Hybrid Private Access Lock Method (shown only when Private is selected) */}
        {watchedVisibility === 'private' && (
          <div className="p-4 sm:p-5 rounded-2xl border border-purple-200/80 bg-purple-50/30 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/90">
                Private Access Method <span className="text-rose-500 font-bold ml-1">*</span>
              </label>
              <p className="text-xs text-stone-600 mt-0.5">
                Pick one lock type for this survey. Respondents only need to verify with the option you select below.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-stone-200 hover:border-[#762D46]/50 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/40">
                <input
                  type="radio"
                  value="passcode"
                  {...register('private_access_mode')}
                  className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30232A]">
                    <KeyRound className="w-3.5 h-3.5 text-[#762D46]" />
                    <span>Passcode</span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1 leading-snug">
                    Anyone with the link + code can open &amp; submit. No account needed.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-stone-200 hover:border-[#762D46]/50 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/40">
                <input
                  type="radio"
                  value="email_list"
                  {...register('private_access_mode')}
                  className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30232A]">
                    <MailCheck className="w-3.5 h-3.5 text-[#762D46]" />
                    <span>Guest Email / Domain</span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1 leading-snug">
                    Only listed emails or @company domains. Verified via 6-digit email OTP.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-stone-200 hover:border-[#762D46]/50 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/40">
                <input
                  type="radio"
                  value="registered_users"
                  {...register('private_access_mode')}
                  className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30232A]">
                    <Lock className="w-3.5 h-3.5 text-purple-600" />
                    <span>Registered Users Only</span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1 leading-snug">
                    Respondents must sign in to an Event Manager account.
                  </p>
                </div>
              </label>
            </div>

            {watchedPrivateMode === 'passcode' && (
              <div className="pt-2 border-t border-purple-200/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="survey-access-passcode"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/85"
                  >
                    Access Passcode <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGeneratePasscode}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#762D46] hover:text-[#5C2337] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Generate Code
                  </button>
                </div>
                <input
                  id="survey-access-passcode"
                  type="text"
                  maxLength={32}
                  placeholder="e.g. SUMMIT2026"
                  aria-invalid={Boolean(errors.access_passcode)}
                  className={getFieldClass(Boolean(errors.access_passcode), 'font-mono tracking-wider bg-white')}
                  {...register('access_passcode')}
                />
                {errors.access_passcode ? (
                  <p className="text-xs text-rose-600 font-medium leading-tight">
                    {errors.access_passcode.message}
                  </p>
                ) : (
                  <p className="text-[11px] text-stone-500">
                    4 to 32 characters. Share this code alongside your survey link (or show it on stage/QR slide).
                  </p>
                )}
              </div>
            )}

            {watchedPrivateMode === 'email_list' && (
              <div className="pt-2 border-t border-purple-200/60 space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="survey-allowed-domains"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/85"
                  >
                    Allowed Email Domains
                  </label>
                  <input
                    id="survey-allowed-domains"
                    type="text"
                    placeholder="e.g. acme.com, partner.org"
                    aria-invalid={Boolean(errors.allowed_email_domains_input)}
                    className={getFieldClass(Boolean(errors.allowed_email_domains_input), 'bg-white')}
                    {...register('allowed_email_domains_input')}
                  />
                  {errors.allowed_email_domains_input ? (
                    <p className="text-xs text-rose-600 font-medium leading-tight">
                      {errors.allowed_email_domains_input.message}
                    </p>
                  ) : (
                    <p className="text-[11px] text-stone-500">
                      Separate multiple domains with commas. Any guest with a matching work email can request a 6-digit OTP.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="survey-allowed-emails"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/85"
                  >
                    Invited Guest Emails <span className="text-stone-400 font-normal normal-case">(Optional if domains set)</span>
                  </label>
                  <textarea
                    id="survey-allowed-emails"
                    rows={3}
                    placeholder={'alice@gmail.com\nbob@outlook.com'}
                    aria-invalid={Boolean(errors.allowed_emails_input)}
                    className={getFieldClass(Boolean(errors.allowed_emails_input), 'bg-white resize-y font-mono text-xs')}
                    {...register('allowed_emails_input')}
                  />
                  {errors.allowed_emails_input ? (
                    <p className="text-xs text-rose-600 font-medium leading-tight">
                      {errors.allowed_emails_input.message}
                    </p>
                  ) : (
                    <p className="text-[11px] text-stone-500">
                      Enter one email per line or comma-separated. Guests verify their inbox with a 6-digit code before opening the survey.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Duplicate Rules */}
        <div className="space-y-2 pt-2 border-t border-stone-100">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80">
            Duplicate Response Prevention
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 hover:border-[#762D46]/40 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/30">
              <input
                type="radio"
                value="one_per_user"
                {...register('duplicate_rule')}
                className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
              />
              <div>
                <div className="text-xs font-semibold text-[#30232A]">One per User Account</div>
                <p className="text-[11px] text-stone-500 mt-0.5">Requires respondent sign-in</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 hover:border-[#762D46]/40 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/30">
              <input
                type="radio"
                value="one_per_ip"
                {...register('duplicate_rule')}
                className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
              />
              <div>
                <div className="text-xs font-semibold text-[#30232A]">One per IP Address</div>
                <p className="text-[11px] text-stone-500 mt-0.5">Device & network tracking</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 hover:border-[#762D46]/40 cursor-pointer bg-white transition-all has-checked:border-[#762D46] has-checked:bg-[#F4E5EA]/30">
              <input
                type="radio"
                value="allow_multiple"
                {...register('duplicate_rule')}
                className="mt-0.5 text-[#762D46] focus:ring-[#762D46]"
              />
              <div>
                <div className="text-xs font-semibold text-[#30232A]">Allow Multiple</div>
                <p className="text-[11px] text-stone-500 mt-0.5">Unrestricted submissions</p>
              </div>
            </label>
          </div>
          {errors.duplicate_rule && (
            <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.duplicate_rule.message}</p>
          )}
        </div>

        {/* Anonymous Toggle */}
        <div className="flex items-center justify-between p-4 rounded-xl border border-stone-200 bg-stone-50/50">
          <div className="space-y-0.5 pr-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#30232A]">
              <UserCheck className="w-4 h-4 text-[#762D46]" />
              <span>Allow Anonymous Submissions</span>
            </div>
            <p className="text-xs text-stone-500 leading-relaxed">
              When enabled, respondents will not have their usernames or accounts recorded with their answers.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              className="sr-only peer"
              {...register('allow_anonymous')}
            />
            <div className="w-11 h-6 bg-stone-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#762D46]/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#762D46]"></div>
          </label>
        </div>
      </div>

      {/* Form Submission Actions */}
      <div className="flex items-center justify-between pt-4 border-t border-stone-200">
        <BackButton
          fallbackHref={
            lockedProjectId
              ? `/projects/${lockedProjectId}`
              : initialData?.id
              ? `/surveys/${initialData.id}`
              : '/surveys'
          }
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Cancel</span>
        </BackButton>

        <Button
          type="submit"
          variant="primary"
          isLoading={isSubmitting}
          disabled={isSubmitting}
        >
          <Save className="w-4 h-4 mr-1.5" />
          <span>{mode === 'create' ? 'Create Survey & Continue' : 'Save Changes'}</span>
        </Button>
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
