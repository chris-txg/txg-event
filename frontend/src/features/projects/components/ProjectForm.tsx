'use client';

import React, { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  projectFormSchema,
  ProjectFormData,
} from '@/features/projects/schemas/project.schema';
import {
  EventProjectDetail,
  SupportingDocument,
} from '@/features/projects/types/project.types';
import {
  FolderKanban,
  ArrowLeft,
  ArrowRight,
  Upload,
  X,
  FileText,
  AlertCircle,
  Save,
  CheckCircle2,
  Calendar,
  Building,
  MapPin,
  Sparkles,
  Clock,
  Trash2,
  Download,
  Globe,
  Lock,
  Info,
  Wallet,
} from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { useSignupOptions } from '@/features/authentication/services/useSignupOptions';
import { dashboardPricingKey, useDashboardPricing } from '@/features/pricing/useDashboardPricing';
import { HostEventCreditsModal } from '@/features/pricing/HostEventCreditsModal';
import { scrollToFirstFormError, preventNonNumericInput, getTodayDateString } from '@/lib/utils/formValidation';
import { getFieldClass } from '@/lib/utils/formStyles';
import { EVENT_CATEGORIES, GLOBAL_COUNTRIES, getStatesForCountry, getCategoriesForFormat } from '@/lib/data/locations';

const eventPaymentsComingSoon = process.env.NEXT_PUBLIC_EVENT_PAYMENTS_COMING_SOON !== 'false';

export interface ProjectFormProps {
  mode: 'create' | 'edit';
  initialData?: EventProjectDetail;
  onSubmit: (formData: FormData, status: 'draft' | 'created') => Promise<void>;
  isSubmitting: boolean;
  submitError: string | null;
  existingDocuments?: SupportingDocument[];
  onDeleteDocument?: (documentId: string) => Promise<void>;
}

export function ProjectForm({
  mode,
  initialData,
  onSubmit,
  isSubmitting,
  submitError,
  existingDocuments = [],
  onDeleteDocument,
}: ProjectFormProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const submissionInProgress = useRef(false);
  const [checkout, setCheckout] = useState<{ formData: FormData; price: string } | null>(null);
  const isDraftMode = mode === 'edit' && initialData?.status === 'draft';
  const isCreatedMode = mode === 'edit' && initialData?.status === 'created';
  const showHostPricing = !isCreatedMode && user?.user_type === 'CUSTOMER';
  const pricingQuery = useDashboardPricing(showHostPricing);
  const pricing = pricingQuery.data?.kind === 'host' ? pricingQuery.data : undefined;
  const locationError = pricing?.event_creation_location_error;
  const locationNoticeId = useId();
  const requiredEventPrice = pricing?.remaining_credits === 0 && Number(pricing.pricing.event_price) > 0
    ? pricing.pricing.event_price
    : null;
  const paymentUnavailable = showHostPricing && eventPaymentsComingSoon && Boolean(requiredEventPrice);
  const creditNoticeId = useId();
  const submitNoticeId = locationError ? locationNoticeId : paymentUnavailable ? creditNoticeId : undefined;
  const canSubmitCreated = isCreatedMode || (
    user?.user_type !== 'VENDOR' && (!showHostPricing || Boolean(pricing && !locationError && !paymentUnavailable))
  );
  const submitLabel = isCreatedMode ? 'Save Changes' : paymentUnavailable && !locationError ? 'Coming Soon' : 'Create Event';

  const [minDate, setMinDate] = useState<string | undefined>(undefined);

  React.useEffect(() => {
    setMinDate(getTodayDateString());
  }, []);

  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [localSubmitError, setLocalSubmitError] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [pendingDocDelete, setPendingDocDelete] = useState<{ id: string; filename: string } | null>(null);
  const [pendingSubmitAction, setPendingSubmitAction] = useState<{
    status: 'draft' | 'created';
    formData: FormData;
    projectName: string;
  } | null>(null);

  type FormTabId = 'basics' | 'location' | 'budget' | 'research';
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const resolveTab = (param: string | null): FormTabId =>
    param === 'location' || param === 'budget' || param === 'research' ? param : 'basics';
  const [activeFormTab, setActiveFormTab] = useState<FormTabId>(() => resolveTab(initialTabParam));

  React.useEffect(() => {
    setActiveFormTab(resolveTab(initialTabParam));
  }, [initialTabParam]);
  const formTabs: { id: FormTabId; label: string; fields: (keyof ProjectFormData)[] }[] = [
    {
      id: 'basics',
      label: '1. Event & Contact',
      fields: [
        'project_name',
        'event_format',
        'event_category',
        'project_description',
        'event_objective',
        'organiser_name',
        'official_email',
        'contact_number',
      ],
    },
    {
      id: 'location',
      label: '2. Location & Timeline',
      fields: [
        'event_country',
        'event_state',
        'event_city',
        'event_locality',
        'proposed_date',
        'event_end_date',
        'duration',
        'expected_attendance',
        'target_audience',
      ],
    },
    {
      id: 'budget',
      label: '3. Budget & Services',
      fields: ['currency', 'estimated_budget_range', 'required_services'],
    },
    {
      id: 'research',
      label: '4. Research & Docs',
      fields: ['research_objective'],
    },
  ];

  const initialServices =
    initialData?.required_services && initialData.required_services.length > 0
      ? initialData.required_services
      : [];

  const [selectedServices, setSelectedServices] = useState<string[]>(initialServices);
  const [pendingVisibility, setPendingVisibility] = useState<'public' | 'private' | null>(null);

  // Parse initial budget range if present (e.g. "50000 - 100000" or single exact "75000")
  const initialBudgetRaw = (initialData?.estimated_budget_range || '').trim();
  let parsedMin = '';
  let parsedMax = '';
  let parsedIsExact = false;

  if (initialBudgetRaw) {
    if (initialBudgetRaw.includes('-')) {
      const parts = initialBudgetRaw.split('-').map((s) => s.replace(/[^0-9.]/g, '').trim());
      parsedMin = parts[0] || '';
      parsedMax = parts[1] || '';
      parsedIsExact = false;
    } else {
      parsedMin = initialBudgetRaw.replace(/[^0-9.]/g, '').trim();
      parsedMax = '';
      parsedIsExact = true;
    }
  }

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    watch,
    formState: { errors },
  } = useForm<ProjectFormData>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      status: initialData?.status === 'draft' ? 'draft' : 'created',
      visibility: initialData?.visibility ?? 'public',
      project_name: initialData?.project_name ?? '',
      event_category: initialData?.event_category ?? '',
      project_description: initialData?.project_description ?? '',
      event_objective: initialData?.event_objective ?? '',
      organiser_name: initialData?.organiser_name ?? '',
      official_email: initialData?.official_email ?? '',
      contact_number: initialData?.contact_number ?? '',
      event_country: initialData?.event_country || 'India',
      event_state: initialData?.event_state ?? '',
      event_city: initialData?.event_city ?? '',
      event_locality: initialData?.event_locality ?? '',
      event_format: initialData?.event_format ?? '',
      proposed_date: initialData?.proposed_date ?? '',
      event_end_date: initialData?.event_end_date ?? '',
      duration: initialData?.duration ?? '',
      expected_attendance:
        initialData?.expected_attendance !== undefined && initialData?.expected_attendance !== null
          ? String(initialData.expected_attendance)
          : '',
      target_audience: initialData?.target_audience ?? '',
      estimated_budget_range: initialData?.estimated_budget_range ?? '',
      is_exact_budget: parsedIsExact,
      budget_min: parsedMin,
      budget_max: parsedMax,
      currency: initialData?.currency ?? 'INR',
      required_services: initialServices,
      research_objective: initialData?.research_objective ?? '',
    },
  });

  const isExactBudget = watch('is_exact_budget');
  const watchedVisibility = watch('visibility') ?? 'public';
  const watchedEventCountry = watch('event_country');
  const watchedEventFormat = watch('event_format');
  const eventStates = getStatesForCountry(watchedEventCountry);
  const formatCategories = getCategoriesForFormat(watchedEventFormat);
  const categoryOptions =
    initialData?.event_category &&
    !formatCategories.includes(initialData.event_category) &&
    !watchedEventFormat
      ? [initialData.event_category, ...formatCategories]
      : formatCategories;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    if (!e.target.files) return;

    const newFiles = Array.from(e.target.files);
    const validFiles: File[] = [];

    for (const f of newFiles) {
      if (f.size > 10 * 1024 * 1024) {
        setFileError(`File "${f.name}" exceeds the 10 MB maximum upload limit.`);
        return;
      }
      validFiles.push(f);
    }

    setFiles((prev) => [...prev, ...validFiles]);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const signupOptionsQuery = useSignupOptions();
  const masterServiceNames = React.useMemo(() => {
    const names = new Set<string>();
    const spCats = signupOptionsQuery.data?.partners?.service_providers?.categories ?? [];
    const emCats = signupOptionsQuery.data?.partners?.event_managers?.categories ?? [];
    for (const cat of [...spCats, ...emCats]) {
      const trimmed = cat.name?.trim();
      if (trimmed) names.add(trimmed);
    }
    // Preserve any previously saved selections even if removed/deactivated in Admin Portal.
    for (const saved of selectedServices) {
      const trimmed = saved?.trim();
      if (trimmed) names.add(trimmed);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [signupOptionsQuery.data, selectedServices]);

  const handleServiceToggle = (service: string) => {
    const updated = selectedServices.includes(service)
      ? selectedServices.filter((s) => s !== service)
      : [...selectedServices, service];
    setSelectedServices(updated);
    setValue('required_services', updated);
  };

  const buildFormData = (data: ProjectFormData, status: 'draft' | 'created'): FormData => {
    const fd = new FormData();
    fd.append('status', status);
    fd.append('visibility', data.visibility || 'public');
    fd.append('project_name', data.project_name.trim());

    if (data.event_category) fd.append('event_category', data.event_category.trim());
    if (data.project_description) fd.append('project_description', data.project_description.trim());
    if (data.event_objective) fd.append('event_objective', data.event_objective.trim());
    if (data.organiser_name) fd.append('organiser_name', data.organiser_name.trim());
    if (data.official_email) fd.append('official_email', data.official_email.trim());
    if (data.contact_number) fd.append('contact_number', data.contact_number.trim());
    if (data.event_country) fd.append('event_country', data.event_country.trim());
    if (data.event_state) fd.append('event_state', data.event_state.trim());
    if (data.event_city) fd.append('event_city', data.event_city.trim());
    if (data.event_locality) fd.append('event_locality', data.event_locality.trim());
    if (data.event_format) fd.append('event_format', data.event_format.trim());
    if (data.proposed_date) fd.append('proposed_date', data.proposed_date);
    if (data.event_end_date) fd.append('event_end_date', data.event_end_date);
    if (data.duration) fd.append('duration', data.duration.trim());
    if (data.expected_attendance !== undefined && data.expected_attendance !== null && data.expected_attendance !== '') {
      fd.append('expected_attendance', String(data.expected_attendance));
    }
    if (data.target_audience) fd.append('target_audience', data.target_audience.trim());

    // Format estimated_budget_range based on is_exact_budget and min/max inputs
    const minVal = data.budget_min !== undefined && data.budget_min !== null ? String(data.budget_min).trim() : '';
    const maxVal = data.budget_max !== undefined && data.budget_max !== null ? String(data.budget_max).trim() : '';
    if (data.is_exact_budget) {
      if (minVal) {
        fd.append('estimated_budget_range', minVal);
      }
    } else {
      if (minVal && maxVal) {
        fd.append('estimated_budget_range', `${minVal} - ${maxVal}`);
      } else if (minVal) {
        fd.append('estimated_budget_range', minVal);
      }
    }

    if (data.currency) fd.append('currency', data.currency);

    const services = selectedServices.length > 0 ? selectedServices : [];
    fd.append('required_services', JSON.stringify(services));

    if (data.research_objective) fd.append('research_objective', data.research_objective.trim());

    files.forEach((f) => fd.append('supporting_documents', f));

    return fd;
  };

  const onSaveDraft = async () => {
    if (submissionInProgress.current) return;
    setLocalSubmitError(null);
    const data = getValues();
    if (!data.project_name || data.project_name.trim() === '') {
      setLocalSubmitError('Event Name is required to save a draft.');
      const nameInput = document.querySelector<HTMLElement>('input[name="project_name"]');
      nameInput?.focus();
      return;
    }
    const formData = buildFormData(data, 'draft');
    setPendingSubmitAction({
      status: 'draft',
      formData,
      projectName: data.project_name.trim(),
    });
  };

  const executeSaveDraft = async (formData: FormData) => {
    if (submissionInProgress.current) return;
    submissionInProgress.current = true;
    try {
      await onSubmit(formData, 'draft');
    } finally {
      submissionInProgress.current = false;
    }
  };

  const submitCreated = async (formData: FormData) => {
    if (submissionInProgress.current || paymentUnavailable) return;
    submissionInProgress.current = true;
    try {
      await onSubmit(formData, 'created');
      if (showHostPricing) await queryClient.invalidateQueries({ queryKey: dashboardPricingKey(user) });
    } finally {
      submissionInProgress.current = false;
    }
  };

  const onSubmitCreated = async (data: ProjectFormData) => {
    if (!canSubmitCreated || submissionInProgress.current || Boolean(checkout)) return;
    setLocalSubmitError(null);
    const formData = buildFormData(data, 'created');
    if (requiredEventPrice) {
      setCheckout({ formData, price: requiredEventPrice });
      return;
    }
    setPendingSubmitAction({
      status: 'created',
      formData,
      projectName: data.project_name.trim(),
    });
  };

  const handleCreditsPurchased = async () => {
    if (!checkout) return;
    const pendingFormData = checkout.formData;
    setCheckout(null);
    if (showHostPricing) {
      await queryClient.invalidateQueries({ queryKey: dashboardPricingKey(user) });
    }
    await submitCreated(pendingFormData);
  };

  const handleDeleteExistingDoc = async (docId: string) => {
    if (!onDeleteDocument) return;
    try {
      setDeletingDocId(docId);
      await onDeleteDocument(docId);
    } finally {
      setDeletingDocId(null);
    }
  };

  const activeError = submitError || localSubmitError;

  const handleInvalidSubmit = (errs: Record<string, unknown>) => {
    const firstErrorTab = formTabs.find((tab) =>
      tab.fields.some((f) => Boolean(errs[f as string]))
    );
    if (firstErrorTab) {
      setActiveFormTab(firstErrorTab.id);
    }
    scrollToFirstFormError(errs as Parameters<typeof scrollToFirstFormError>[0]);
  };

  const tabHasError = (tabId: FormTabId) => {
    const tab = formTabs.find((t) => t.id === tabId);
    if (!tab) return false;
    return tab.fields.some((f) => Boolean(errors[f]));
  };

  const activeTabIdx = formTabs.findIndex((t) => t.id === activeFormTab);

  return (
    <div className="space-y-5 animate-fadeIn w-full pb-8">
      {/* Editorial Dark Hero Header */}
      <section className="project-workspace-hero relative rounded-3xl px-5 py-5 sm:px-6 text-white overflow-hidden">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 opacity-25"
          viewBox="0 0 240 240"
          fill="none"
        >
          <g className="partner-orbit-cw" style={{ transformOrigin: '120px 120px' }}>
            <circle
              cx="120"
              cy="120"
              r="96"
              stroke="#FCE3B4"
              strokeWidth="1.1"
              strokeDasharray="4 6"
            />
            <circle cx="216" cy="120" r="3.5" fill="#FCE3B4" />
          </g>
          <g className="partner-orbit-ccw" style={{ transformOrigin: '120px 120px' }}>
            <circle
              cx="120"
              cy="120"
              r="68"
              stroke="#F8D2DB"
              strokeWidth="1"
              strokeDasharray="28 12 8 12"
            />
            <circle cx="120" cy="52" r="3" fill="#F8D2DB" />
          </g>
          <circle cx="120" cy="120" r="36" fill="#E5A93C" fillOpacity="0.22" />
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <BackButton
              fallbackHref={mode === 'edit' && initialData?.id ? `/projects/${initialData.id}` : '/projects'}
              aria-label="Go back"
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </BackButton>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/12 border border-white/20 text-amber-100 mb-1">
                {mode === 'create' && (
                  <>
                    <Sparkles className="w-3 h-3 text-amber-200" />
                    <span>New Initiative</span>
                  </>
                )}
                {isDraftMode && (
                  <>
                    <Clock className="w-3 h-3 text-amber-200" />
                    <span>Draft Initiative</span>
                  </>
                )}
                {isCreatedMode && (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                    <span className="text-emerald-100">Active Event</span>
                  </>
                )}
              </div>
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight truncate">
                {mode === 'create' && 'Create New Event'}
                {isDraftMode && `Edit Draft: ${initialData?.project_name || 'Event'}`}
                {isCreatedMode && `Edit Event: ${initialData?.project_name || 'Event'}`}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isCreatedMode && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onSaveDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save as Draft</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSubmitting || !canSubmitCreated}
              aria-describedby={submitNoticeId}
              onClick={handleSubmit(onSubmitCreated, handleInvalidSubmit)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#421827] hover:bg-amber-50 text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <Spinner size="sm" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#762D46]" />
              )}
              <span>{submitLabel}</span>
            </button>
          </div>
        </div>
      </section>

      {locationError && (
        <div
          id={locationNoticeId}
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 border-l-4 border-l-amber-600 bg-amber-50 px-4 py-4 text-amber-950 shadow-sm sm:gap-4 sm:px-6 sm:py-5"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100">
            <MapPin className="size-5 text-amber-800" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-bold leading-snug sm:text-xl">{locationError}</p>
            <p className="mt-1 text-sm leading-relaxed text-amber-900">You can still save your event as a draft.</p>
          </div>
        </div>
      )}
      {showHostPricing && pricing && !locationError && (
        <div id={creditNoticeId} role="note" className="workspace-card rounded-2xl overflow-hidden">
          <div className="flex items-start gap-3 px-5 py-3.5 bg-[#FDF5F7]/85 border-l-4 border-l-[#762D46]">
            <div className="w-7 h-7 rounded-lg bg-[#F4E5EA] text-[#762D46] flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-bold text-[#2E101B]">Event credits</p>
              <p className="text-[#6B5A62] mt-0.5 tabular-nums">
                {pricing.remaining_credits} free {pricing.remaining_credits === 1 ? 'credit' : 'credits'} remaining.
                {requiredEventPrice && !paymentUnavailable && ' Add event credits via Razorpay to create your next event.'}
              </p>
              {paymentUnavailable && (
                <p className="mt-1 text-sm font-bold text-[#421827]">
                  Payment options are coming soon. You can still save a draft.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      {showHostPricing && pricingQuery.isError && (
        <Alert variant="warning" title="Unable to refresh event pricing">
          <button
            type="button"
            className="underline cursor-pointer"
            onClick={() => {
              void pricingQuery.refetch();
            }}
          >
            Try again
          </button>
        </Alert>
      )}

      {/* 4-Step Frosted Segmented Stepper */}
      <div className="workspace-card rounded-2xl p-1.5 grid grid-cols-2 lg:grid-cols-4 gap-1.5">
        {formTabs.map((tab, idx) => {
          const isActive = activeFormTab === tab.id;
          const hasErr = tabHasError(tab.id);
          const cleanLabel = tab.label.replace(/^\d+\.\s*/, '');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFormTab(tab.id)}
              className={`py-2.5 px-3 sm:px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                isActive
                  ? 'workspace-tab-active'
                  : hasErr
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'text-[#6B5A62] hover:bg-[#F4E5EA]/65 hover:text-[#762D46]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : hasErr
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-[#F4E5EA] text-[#762D46]'
                }`}
              >
                {idx + 1}
              </span>
              <span className="truncate">{cleanLabel}</span>
              {hasErr && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isActive ? 'bg-amber-300' : 'bg-rose-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {activeError && (
        <div className="bg-red-50/95 backdrop-blur-sm border border-red-200 text-red-800 rounded-2xl p-4 flex items-start gap-3 shadow-sm">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <span className="font-bold block mb-0.5">Validation / Submission Error</span>
            {activeError}
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmitCreated, handleInvalidSubmit)}
        autoComplete={mode === 'create' ? 'off' : undefined}
        className="space-y-5"
        noValidate
      >
        <div className={activeFormTab === 'basics' ? 'space-y-5' : 'hidden'}>
        {/* Section 1: Event Identity & Scope */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#5B2360] to-[#9C4287]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-fuchsia-50 border border-fuchsia-100 text-[#762D46] flex items-center justify-center shrink-0">
                <FolderKanban className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">1. Event Identity &amp; Scope</h2>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A] flex items-center justify-between">
                <span>
                  Event Name <span className="text-rose-600 font-bold ml-0.5">*</span>
                </span>
              </label>
              <input
                type="text"
                placeholder="e.g. Asia-Pacific Tech Expo 2026"
                aria-invalid={Boolean(errors.project_name)}
                {...register('project_name')}
                className={getFieldClass(Boolean(errors.project_name), 'text-xs sm:text-sm')}
              />
              {errors.project_name && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.project_name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event Format {!isDraftMode && <span className="text-rose-600 font-bold ml-0.5">*</span>}
              </label>
              <select
                aria-invalid={Boolean(errors.event_format)}
                {...register('event_format', {
                  onChange: (e) => {
                    const nextFormat = e.target.value;
                    const allowed = getCategoriesForFormat(nextFormat);
                    const currentCategory = watch('event_category');
                    if (currentCategory && !allowed.includes(currentCategory)) {
                      setValue('event_category', '');
                    }
                  },
                })}
                className={getFieldClass(Boolean(errors.event_format), 'text-xs sm:text-sm cursor-pointer')}
              >
                <option value="">Select event format</option>
                <option value="Physical / In-Person">Physical / In-Person</option>
                <option value="Virtual / Online">Virtual / Online</option>
                <option value="Hybrid">Hybrid</option>
              </select>
              {errors.event_format && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_format.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event Category {!isDraftMode && <span className="text-rose-600 font-bold ml-0.5">*</span>}
              </label>
              <select
                aria-invalid={Boolean(errors.event_category)}
                {...register('event_category')}
                className={getFieldClass(Boolean(errors.event_category), 'text-xs sm:text-sm cursor-pointer')}
              >
                <option value="">-- Select Event Category --</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {errors.event_category && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_category.message}</p>
              )}
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event Description <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <textarea
                rows={3}
                placeholder="Provide a comprehensive summary of this event project..."
                aria-invalid={Boolean(errors.project_description)}
                {...register('project_description')}
                className={getFieldClass(Boolean(errors.project_description), 'text-xs sm:text-sm resize-y')}
              />
              {errors.project_description && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.project_description.message}</p>
              )}
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event Objective <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                placeholder="What primary goal or milestone should this event achieve?"
                aria-invalid={Boolean(errors.event_objective)}
                {...register('event_objective')}
                className={getFieldClass(Boolean(errors.event_objective), 'text-xs sm:text-sm resize-y')}
              />
              {errors.event_objective && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_objective.message}</p>
              )}
            </div>

            {/* Event Marketplace Visibility Toggle (Public / Private) */}
            <div className="md:col-span-2 rounded-2xl border border-[#E8D8DF] bg-[#FCF8FA] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    watchedVisibility === 'public'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {watchedVisibility === 'public' ? (
                    <Globe className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                </span>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs sm:text-sm font-bold text-[#2E101B]">
                      Event Visibility
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                        watchedVisibility === 'public'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {watchedVisibility === 'public' ? 'Public' : 'Private'}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B5A62] leading-relaxed">
                    {watchedVisibility === 'public'
                      ? 'Visible in the Event Marketplace so Service Providers and Event Managers can discover and send enquiries.'
                      : 'Hidden from the Event Marketplace. Only vendors and partners you directly invite can view this event.'}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl border border-[#E2D0D9] bg-white p-1 shadow-xs shrink-0 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    if (watchedVisibility !== 'public') {
                      setPendingVisibility('public');
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    watchedVisibility === 'public'
                      ? 'bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white shadow-xs'
                      : 'text-[#6B5A62] hover:bg-[#FAF0F4] hover:text-[#762D46]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Public</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (watchedVisibility !== 'private') {
                      setPendingVisibility('private');
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    watchedVisibility === 'private'
                      ? 'bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white shadow-xs'
                      : 'text-[#6B5A62] hover:bg-[#FAF0F4] hover:text-[#762D46]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Private</span>
                </button>
              </div>
            </div>
          </div>
          </div>
        </div>

        {/* Section 2: Organiser & Point of Contact */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#D95D52] to-[#E5A93C]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                <Building className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">2. Organiser &amp; Point of Contact</h2>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Organiser Name / Entity {!isDraftMode && <span className="text-rose-600 font-bold ml-0.5">*</span>}
              </label>
              <input
                type="text"
                placeholder="Company / Organization Name"
                aria-invalid={Boolean(errors.organiser_name)}
                {...register('organiser_name')}
                className={getFieldClass(Boolean(errors.organiser_name), 'text-xs sm:text-sm')}
              />
              {errors.organiser_name && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.organiser_name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Official Email {!isDraftMode && <span className="text-rose-600 font-bold ml-0.5">*</span>}
              </label>
              <input
                type="email"
                placeholder="contact@organisation.com"
                aria-invalid={Boolean(errors.official_email)}
                {...register('official_email')}
                className={getFieldClass(Boolean(errors.official_email), 'text-xs sm:text-sm')}
              />
              {errors.official_email && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.official_email.message}</p>
              )}
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Controller
                name="contact_number"
                control={control}
                render={({ field }) => (
                  <PhoneInput
                    label="Contact Number (Optional)"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    error={errors.contact_number?.message}
                  />
                )}
              />
            </div>
          </div>
          </div>
        </div>
        </div>

        <div className={activeFormTab === 'location' ? 'space-y-5' : 'hidden'}>
        {/* Section 3: Event Location */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#762D46] to-[#B84752]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-[#762D46] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">3. Event Location</h2>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event Country{' '}
                <span className="text-[#8E7D84] font-normal">
                  {watchedEventFormat === 'Virtual / Online' ? '(Optional)' : '(Optional at creation)'}
                </span>
              </label>
              <select
                aria-invalid={Boolean(errors.event_country)}
                {...register('event_country', {
                  onChange: () => setValue('event_state', ''),
                })}
                className={getFieldClass(Boolean(errors.event_country), 'text-xs sm:text-sm cursor-pointer')}
              >
                <option value="">-- Select Country --</option>
                {GLOBAL_COUNTRIES.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
              {errors.event_country && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_country.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event City{' '}
                <span className="text-[#8E7D84] font-normal">
                  {watchedEventFormat === 'Virtual / Online' ? '(Optional)' : '(Optional at creation)'}
                </span>
              </label>
              <input
                type="text"
                placeholder="e.g. Singapore"
                aria-invalid={Boolean(errors.event_city)}
                {...register('event_city')}
                className={getFieldClass(Boolean(errors.event_city), 'text-xs sm:text-sm')}
              />
              {errors.event_city && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_city.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event State / Province <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              {eventStates.length > 0 ? (
                <select
                  {...register('event_state')}
                  className={getFieldClass(false, 'text-xs sm:text-sm cursor-pointer')}
                >
                  <option value="">-- Select State / Province --</option>
                  {eventStates.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Enter state or province"
                  {...register('event_state')}
                  className={getFieldClass(false, 'text-xs sm:text-sm')}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Locality / Specific Venue Area <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Marina Bay Sands Expo Hall 3"
                {...register('event_locality')}
                className={getFieldClass(false, 'text-xs sm:text-sm')}
              />
            </div>
          </div>
          </div>
        </div>

        {/* Section 4: Event Timeline & Scope */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#5B2360] to-[#762D46]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-[#F4E5EA] border border-[#E7CFD9] text-[#762D46] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">4. Event Timeline &amp; Scope</h2>
            </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Proposed Event Date <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <input
                type="date"
                min={mode === 'create' ? minDate : undefined}
                aria-invalid={Boolean(errors.proposed_date)}
                {...register('proposed_date')}
                className={getFieldClass(Boolean(errors.proposed_date), 'text-xs sm:text-sm tabular-nums')}
              />
              {errors.proposed_date && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.proposed_date.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Event End Date <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <input
                type="date"
                min={watch('proposed_date') || (mode === 'create' ? minDate : undefined)}
                aria-invalid={Boolean(errors.event_end_date)}
                {...register('event_end_date')}
                className={getFieldClass(Boolean(errors.event_end_date), 'text-xs sm:text-sm tabular-nums')}
              />
              {errors.event_end_date && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.event_end_date.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Duration <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. 3 Days"
                {...register('duration')}
                className={getFieldClass(false, 'text-xs sm:text-sm')}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Expected Attendance <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 1500"
                aria-invalid={Boolean(errors.expected_attendance)}
                onKeyDown={(e) => preventNonNumericInput(e, false)}
                {...register('expected_attendance')}
                className={getFieldClass(Boolean(errors.expected_attendance), 'text-xs sm:text-sm tabular-nums')}
              />
              {errors.expected_attendance && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.expected_attendance.message}</p>
              )}
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Target Audience <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                placeholder="Describe key demographic, industry profiles, or attendee criteria..."
                {...register('target_audience')}
                className={getFieldClass(false, 'text-xs sm:text-sm resize-y')}
              />
            </div>
          </div>
          </div>
        </div>
        </div>

        <div className={activeFormTab === 'budget' ? 'space-y-5' : 'hidden'}>
        {/* Section 5: Budget & Required Services */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#1E8E73] via-[#762D46] to-[#E5A93C]" />
          <div className="p-5 sm:p-6 space-y-6">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">5. Budget &amp; Required Services</h2>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">Currency</label>
              <select
                {...register('currency')}
                className={getFieldClass(false, 'text-xs sm:text-sm font-semibold cursor-pointer')}
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="SGD">SGD (S$)</option>
                <option value="AUD">AUD (A$)</option>
                <option value="INR">INR (₹)</option>
                <option value="AED">AED (AED)</option>
              </select>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#30232A]">
                  {isExactBudget ? 'Exact Budget' : 'Estimated Budget Range'}{' '}
                  <span className="text-[#8E7D84] font-normal">(Optional)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-[#762D46] font-medium hover:underline select-none">
                  <input
                    type="checkbox"
                    {...register('is_exact_budget')}
                    className="w-3.5 h-3.5 rounded border-stone-300 text-[#762D46] focus:ring-[#762D46]/20 cursor-pointer"
                  />
                  <span>Exact budget (no range)</span>
                </label>
              </div>

              {isExactBudget ? (
                <div className="space-y-1.5">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 50000"
                    aria-invalid={Boolean(errors.budget_min)}
                    onKeyDown={(e) => preventNonNumericInput(e, false)}
                    {...register('budget_min')}
                    className={getFieldClass(Boolean(errors.budget_min), 'text-xs sm:text-sm tabular-nums')}
                  />
                  {errors.budget_min && (
                    <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.budget_min.message}</p>
                  )}
                  <p className="text-[11px] text-[#75666D]">Fixed target budget for this project</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Min (e.g. 25000)"
                        aria-invalid={Boolean(errors.budget_min)}
                        onKeyDown={(e) => preventNonNumericInput(e, false)}
                        {...register('budget_min')}
                        className={getFieldClass(Boolean(errors.budget_min), 'text-xs sm:text-sm tabular-nums')}
                      />
                    </div>
                    <div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Max (e.g. 75000)"
                        aria-invalid={Boolean(errors.budget_max)}
                        onKeyDown={(e) => preventNonNumericInput(e, false)}
                        {...register('budget_max')}
                        className={getFieldClass(Boolean(errors.budget_max), 'text-xs sm:text-sm tabular-nums')}
                      />
                    </div>
                  </div>
                  {errors.budget_min && (
                    <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.budget_min.message}</p>
                  )}
                  {errors.budget_max && (
                    <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.budget_max.message}</p>
                  )}
                  <p className="text-[11px] text-[#75666D]">Enter both minimum and maximum boundaries for range</p>
                </div>
              )}
            </div>

            <div className="md:col-span-2 space-y-2.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Required Services / Workstreams
              </label>
              {signupOptionsQuery.isPending && masterServiceNames.length === 0 ? (
                <div className="flex items-center gap-2 py-2 text-xs text-[#75666D]">
                  <Spinner size="sm" />
                  <span>Loading services from master catalog...</span>
                </div>
              ) : signupOptionsQuery.isError && masterServiceNames.length === 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span>Unable to load services list.</span>
                  <button
                    type="button"
                    onClick={() => {
                      void signupOptionsQuery.refetch();
                    }}
                    className="font-semibold underline cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              ) : masterServiceNames.length === 0 ? (
                <p className="text-xs text-[#75666D]">
                  No active services configured in the admin portal yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {masterServiceNames.map((svc) => {
                    const isSelected = selectedServices.includes(svc);
                    return (
                      <button
                        key={svc}
                        type="button"
                        onClick={() => handleServiceToggle(svc)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                          isSelected
                            ? 'workspace-tab-active border-transparent'
                            : 'bg-[#FCF8FA] text-[#4E3B44] border-[#E2D0D9] hover:border-[#762D46] hover:text-[#762D46]'
                        }`}
                      >
                        {svc}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
        </div>

        <div className={activeFormTab === 'research' ? 'space-y-5' : 'hidden'}>
        {/* Section 6: Research & Audience Intelligence */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#5B2360] to-[#9C4287]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-fuchsia-50 border border-fuchsia-100 text-[#762D46] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">6. Research &amp; Audience Intelligence</h2>
            </div>

          <div className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30232A]">
                Research Objective <span className="text-[#8E7D84] font-normal">(Optional)</span>
              </label>
              <textarea
                rows={3}
                placeholder="Specify the market research, attendee preferences, or survey goals for this initiative..."
                aria-invalid={Boolean(errors.research_objective)}
                {...register('research_objective')}
                className={getFieldClass(Boolean(errors.research_objective), 'text-xs sm:text-sm resize-y')}
              />
              {errors.research_objective && (
                <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{errors.research_objective.message}</p>
              )}
            </div>
          </div>
          </div>
        </div>

        {/* Section 7: Supporting Documents */}
        <div className="workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#762D46] to-[#E5A93C]" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-[#F2E6EB]">
              <div className="w-8 h-8 rounded-lg bg-[#F4E5EA] border border-[#E7CFD9] text-[#762D46] flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">7. Supporting Documents</h2>
            </div>

          <div className="space-y-4">
            {/* Existing Documents List (Edit Mode) */}
            {mode === 'edit' && existingDocuments.length > 0 && (
              <div className="space-y-2 pb-4 border-b border-[#F2E6EB]">
                <p className="text-xs font-semibold text-[#30232A]">
                  Existing Uploaded Documents ({existingDocuments.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {existingDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3 bg-[#FCF8FA] border border-[#E8D8DF] rounded-xl flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5 truncate mr-2">
                        <FileText className="w-4 h-4 text-[#762D46] shrink-0" />
                        <div className="truncate">
                          <p className="font-semibold text-[#2E101B] truncate">
                            {doc.original_filename}
                          </p>
                          <p className="text-[10px] text-[#75666D] tabular-nums">
                            {(doc.file_size / 1024).toFixed(0)} KB &bull;{' '}
                            {new Date(doc.uploaded_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {doc.file && (
                          <a
                            href={doc.file}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-stone-600 hover:text-[#762D46] hover:bg-[#F4E5EA] rounded-lg transition-colors"
                            title="Download / View document"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {onDeleteDocument && (
                          <button
                            type="button"
                            disabled={deletingDocId === doc.id}
                            onClick={() =>
                              setPendingDocDelete({
                                id: doc.id,
                                filename: doc.original_filename,
                              })
                            }
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            title="Delete this document"
                          >
                            {deletingDocId === doc.id ? (
                              <Spinner size="sm" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upload Zone for New Documents */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#30232A]">
                {mode === 'edit' && existingDocuments.length > 0
                  ? 'Add New Supporting Files'
                  : 'Supporting Document Files'}{' '}
                <span className="text-[#8E7D84] font-normal">
                  (Max 10 MB per file, PDF, Word, Excel, Images)
                </span>
              </label>

              <div className="border-2 border-dashed border-[#DFC7D2] hover:border-[#762D46] rounded-2xl py-9 px-6 text-center bg-[#FCF8FA] hover:bg-[#FAF0F4]/70 transition-all cursor-pointer relative">
                <input
                  type="file"
                  multiple
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <div className="flex flex-col items-center justify-center pointer-events-none">
                  <div className="w-11 h-11 rounded-2xl bg-[#F4E5EA] flex items-center justify-center text-[#762D46] mb-3 shadow-xs">
                    <Upload className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-[#2E101B]">
                    Click to browse or drag &amp; drop files here
                  </p>
                  <p className="text-[11px] text-[#75666D] mt-1">
                    Supporting concept notes, budgets, venue specs, or questionnaire models
                  </p>
                </div>
              </div>

              {fileError && <p className="text-xs text-rose-600 font-medium mt-1 leading-tight">{fileError}</p>}
            </div>

            {/* List of Newly Selected Files */}
            {files.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold text-[#30232A]">
                  Files Ready to Upload ({files.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {files.map((file, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 bg-[#FCF8FA] border border-[#E8D8DF] rounded-xl flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 truncate mr-2">
                        <FileText className="w-4 h-4 text-[#762D46] shrink-0" />
                        <span className="truncate text-[#2E101B] font-medium">{file.name}</span>
                        <span className="text-[10px] text-[#75666D] tabular-nums shrink-0">
                          ({(file.size / 1024).toFixed(0)} KB)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="text-stone-400 hover:text-red-600 p-1 rounded-lg transition-colors cursor-pointer"
                        title="Remove file"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
        </div>

        {/* Frosted Bottom Actions & Tab Navigation */}
        <div className="workspace-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {activeTabIdx > 0 && (
              <button
                type="button"
                onClick={() => setActiveFormTab(formTabs[activeTabIdx - 1].id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E2D0D9] text-[#30232A] hover:bg-[#FAF0F4] text-xs font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
            )}
            {activeTabIdx < formTabs.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveFormTab(formTabs[activeTabIdx + 1].id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF0F4] hover:bg-[#F3E0E8] border border-[#E2C5D2] text-[#762D46] text-xs font-bold transition-colors cursor-pointer"
              >
                <span>Next: {formTabs[activeTabIdx + 1].label.replace(/^\d+\.\s*/, '')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <BackButton
              fallbackHref={mode === 'edit' && initialData?.id ? `/projects/${initialData.id}` : '/projects'}
              className="px-4 py-2 rounded-xl bg-white border border-[#E2D0D9] text-[#5F4F56] hover:bg-stone-50 text-xs font-semibold transition-colors"
            >
              Cancel
            </BackButton>
            {!isCreatedMode && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onSaveDraft}
                className="px-4 py-2 rounded-xl bg-white border border-[#E2D0D9] text-[#30232A] hover:bg-[#FAF0F4] hover:text-[#762D46] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Save as Draft
              </button>
            )}
            <button
              type="button"
              disabled={isSubmitting || !canSubmitCreated}
              aria-describedby={submitNoticeId}
              onClick={handleSubmit(onSubmitCreated, handleInvalidSubmit)}
              className="workspace-cta-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <Spinner size="sm" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{submitLabel}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Visibility Toggle Confirmation Modal */}
      {pendingVisibility && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="visibility-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    pendingVisibility === 'private'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  {pendingVisibility === 'private' ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                </span>
                <h3
                  id="visibility-confirm-title"
                  className="text-base font-bold text-[#30232A]"
                >
                  {pendingVisibility === 'private'
                    ? 'Make this event Private?'
                    : 'Make this event Public?'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingVisibility(null)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#594951] leading-relaxed">
              {pendingVisibility === 'private'
                ? 'Private events are hidden from the Event Marketplace. Vendors and Event Managers will not be able to discover or send marketplace enquiries for this event — only partners you invite directly can see it.'
                : 'Public events are listed in the Event Marketplace so Service Providers and Event Managers can discover your event and send enquiries.'}
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPendingVisibility(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setValue('visibility', pendingVisibility, { shouldDirty: true });
                  setPendingVisibility(null);
                }}
              >
                {pendingVisibility === 'private' ? 'Yes, Make Private' : 'Yes, Make Public'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Supporting Document Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(pendingDocDelete)}
        variant="danger"
        title="Delete document?"
        description={
          <>
            Are you sure you want to permanently delete{' '}
            <strong className="text-[#30232A]">{pendingDocDelete?.filename}</strong>? This action
            cannot be undone.
          </>
        }
        confirmLabel="Yes, Delete Document"
        isLoading={Boolean(pendingDocDelete && deletingDocId === pendingDocDelete.id)}
        onCancel={() => setPendingDocDelete(null)}
        onConfirm={async () => {
          if (!pendingDocDelete) return;
          const docId = pendingDocDelete.id;
          await handleDeleteExistingDoc(docId);
          setPendingDocDelete(null);
        }}
      />

      {/* Save / Create Event Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(pendingSubmitAction)}
        variant="primary"
        title={
          pendingSubmitAction?.status === 'draft'
            ? 'Save event as draft?'
            : isCreatedMode
              ? 'Save event changes?'
              : 'Create this event?'
        }
        description={
          pendingSubmitAction?.status === 'draft' ? (
            <>
              Save <strong className="text-[#30232A]">{pendingSubmitAction.projectName}</strong> as
              a draft? You can continue editing and publish it later.
            </>
          ) : isCreatedMode ? (
            <>
              Save your changes to{' '}
              <strong className="text-[#30232A]">{pendingSubmitAction?.projectName}</strong>?
            </>
          ) : (
            <>
              Create the event{' '}
              <strong className="text-[#30232A]">{pendingSubmitAction?.projectName}</strong> with
              visibility set to{' '}
              <strong className="text-[#30232A]">
                {watchedVisibility === 'private' ? 'Private' : 'Public'}
              </strong>
              ?
            </>
          )
        }
        confirmLabel={
          pendingSubmitAction?.status === 'draft'
            ? 'Yes, Save Draft'
            : isCreatedMode
              ? 'Yes, Save Changes'
              : 'Yes, Create Event'
        }
        isLoading={isSubmitting}
        onCancel={() => setPendingSubmitAction(null)}
        onConfirm={async () => {
          if (!pendingSubmitAction) return;
          const action = pendingSubmitAction;
          setPendingSubmitAction(null);
          if (action.status === 'draft') {
            await executeSaveDraft(action.formData);
          } else {
            await submitCreated(action.formData);
          }
        }}
      />

      <HostEventCreditsModal
        open={!eventPaymentsComingSoon && Boolean(checkout)}
        unitPrice={checkout?.price ?? '0'}
        onClose={() => setCheckout(null)}
        onSuccess={async () => {
          await handleCreditsPurchased();
        }}
      />
    </div>
  );
}
