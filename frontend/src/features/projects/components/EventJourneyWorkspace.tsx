'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  MapPin,
  Users,
  Check,
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Wallet,
  Store,
  Plus,
  Eye,
  MessageSquare,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { EventProjectDetail } from '@/features/projects/types/project.types';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { useProjectSurveys } from '@/features/surveys/hooks/useSurveys';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import {
  EventVendorAssignment,
  EventVendorBudgetSummary,
  VendorInquiry,
} from '@/features/vendors/types/vendor.types';
import { APP_ROUTES } from '@/config/endpoints';

export interface EventJourneyWorkspaceProps {
  project: EventProjectDetail;
  onOpenDetailsTab: () => void;
  onOpenSurveysTab: () => void;
  onOpenVendorsTab: () => void;
}

interface JourneyChecklistItem {
  id: string;
  title: string;
  description: string;
  done: boolean;
  ownerLabel: 'Your step' | 'Shared with vendor';
}

interface JourneyStep {
  number: number;
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  handoff: string;
  items: JourneyChecklistItem[];
}

export function EventJourneyWorkspace({
  project,
  onOpenDetailsTab,
  onOpenSurveysTab,
  onOpenVendorsTab,
}: EventJourneyWorkspaceProps) {
  const { user } = useAuth();

  const {
    data: surveyData,
    refetch: refetchSurveys,
    isFetching: isFetchingSurveys,
  } = useProjectSurveys(project.id, 1, 50, {
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const surveys = surveyData?.results ?? [];

  const {
    data: assignments = [],
    refetch: refetchAssignments,
    isFetching: isFetchingAssignments,
  } = useQuery<EventVendorAssignment[]>({
    queryKey: ['project-vendors', project.id],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendors(project.id);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(project.id),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });

  const { data: budgetSummary, refetch: refetchBudget } = useQuery<EventVendorBudgetSummary | null>({
    queryKey: ['project-vendor-budget', project.id],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendorBudgetSummary(project.id);
      return res.ok && res.data ? res.data : null;
    },
    enabled: Boolean(project.id),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });

  const {
    data: allInquiries = [],
    refetch: refetchInquiries,
    isFetching: isFetchingInquiries,
  } = useQuery<VendorInquiry[]>({
    queryKey: ['vendor-inquiries', user?.id],
    queryFn: async () => {
      const res = await vendorClientService.getInquiries();
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(user?.id),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });

  const isRefreshingUpdates =
    isFetchingSurveys || isFetchingAssignments || isFetchingInquiries;

  const handleRefreshUpdates = () => {
    void Promise.all([
      refetchSurveys(),
      refetchAssignments(),
      refetchBudget(),
      refetchInquiries(),
    ]);
  };

  const projectInquiries = useMemo(
    () => allInquiries.filter((inq) => inq.project_id === project.id),
    [allInquiries, project.id]
  );

  const steps: JourneyStep[] = useMemo(() => {
    const isEventActivated = project.status === 'created';
    const hasPublishedSurvey = surveys.some(
      (s) => s.status === 'published' || s.status === 'closed'
    );
    const hasSurveyResponses = surveys.some((s) => s.response_count > 0);
    const isVirtual = project.event_format === 'Virtual / Online';
    const hasLocationDateGuests = Boolean(
      (isVirtual || project.event_city) && project.proposed_date && project.expected_attendance
    );
    const hasBudget = Boolean(project.estimated_budget_range);
    const hasRequirementsOrDocs = Boolean(
      (project.required_services && project.required_services.length > 0) ||
        (project.documents && project.documents.length > 0) ||
        project.research_objective ||
        project.project_description
    );
    const hasVendors = assignments.length > 0;
    const hasChat = projectInquiries.length > 0;
    const hasConfirmedVendor = assignments.some(
      (a) => a.status === 'CONFIRMED' || a.status === 'COMPLETED'
    );
    const hasAgreedBudget = (budgetSummary?.total_allocated_budget ?? 0) > 0;

    return [
      {
        number: 1,
        id: 'create-event',
        title: 'Create event',
        shortTitle: 'Create event',
        subtitle: 'Create the event workspace and its shared event brief.',
        handoff: 'The event brief becomes the starting point for surveys, requirements, and vendors.',
        items: [
          {
            id: 'event-created',
            title: isEventActivated
              ? 'Create event and set the event type'
              : 'Finalize draft and activate your event',
            description: isEventActivated
              ? 'Core event brief, category, and organiser contact are set.'
              : 'This event is still a Draft — complete required fields to activate it.',
            done: isEventActivated,
            ownerLabel: 'Your step',
          },
        ],
      },
      {
        number: 2,
        id: 'survey-results',
        title: 'Create survey & review results',
        shortTitle: 'Survey & results',
        subtitle: 'Ask guests what matters, then use the results to shape the event.',
        handoff: 'Survey findings inform event requirements, priorities, and vendor quotes.',
        items: [
          {
            id: 'create-survey',
            title: 'Create and publish a guest survey',
            description: 'Publish and share a survey to collect audience preferences.',
            done: hasPublishedSurvey,
            ownerLabel: 'Your step',
          },
          {
            id: 'review-results',
            title: 'Review survey results and key themes',
            description: 'Turn guest responses into event planning decisions.',
            done: hasSurveyResponses,
            ownerLabel: 'Your step',
          },
        ],
      },
      {
        number: 3,
        id: 'details-budget',
        title: 'Event details & budget',
        shortTitle: 'Details & budget',
        subtitle: 'Confirm location, date, budget, and event requirements.',
        handoff: 'A clear brief helps vendors and service partners quote accurately.',
        items: [
          {
            id: 'confirm-basics',
            title:
              project.event_format === 'Virtual / Online'
                ? 'Confirm date and guest count'
                : 'Confirm location, date and guest count',
            description: 'Keep practical event details accurate for every vendor.',
            done: hasLocationDateGuests,
            ownerLabel: 'Your step',
          },
          {
            id: 'set-budget',
            title: 'Set the estimated event budget',
            description: 'Record the target spend range for vendor planning.',
            done: hasBudget,
            ownerLabel: 'Your step',
          },
          {
            id: 'add-requirements',
            title: 'Add event requirements and documents',
            description: 'Include required services, objectives, or supporting briefs.',
            done: hasRequirementsOrDocs,
            ownerLabel: 'Your step',
          },
        ],
      },
      {
        number: 4,
        id: 'find-finalize-vendors',
        title: 'Find, chat & finalize vendors',
        shortTitle: 'Find & finalize vendors',
        subtitle: 'Browse service partners, chat, send requests, and finalize bookings.',
        handoff: 'Confirmed vendors and agreed budgets keep your event ready for execution.',
        items: [
          {
            id: 'find-vendors',
            title: 'Find and request service partners',
            description: 'Browse categories and send event join requests to matching vendors.',
            done: hasVendors,
            ownerLabel: 'Your step',
          },
          {
            id: 'chat-vendors',
            title: 'Chat with your vendors',
            description: 'Clarify availability, scope, and questions in the inbox.',
            done: hasChat,
            ownerLabel: 'Shared with vendor',
          },
          {
            id: 'confirm-vendors',
            title: 'Finalize confirmed vendors',
            description: 'Vendors accept your event request and join your confirmed team.',
            done: hasConfirmedVendor,
            ownerLabel: 'Shared with vendor',
          },
          {
            id: 'agreed-budget',
            title: 'Record agreed vendor budgets',
            description: 'Track allocated vendor spend against your event budget.',
            done: hasAgreedBudget,
            ownerLabel: 'Your step',
          },
        ],
      },
    ];
  }, [surveys, project, assignments, projectInquiries, budgetSummary]);

  const totalActions = steps.reduce((acc, s) => acc + s.items.length, 0);
  const completedActions = steps.reduce(
    (acc, s) => acc + s.items.filter((i) => i.done).length,
    0
  );
  const progressPct = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0;

  const activeStepIndex = useMemo(() => {
    const idx = steps.findIndex((s) => s.items.some((i) => !i.done));
    return idx === -1 ? steps.length - 1 : idx;
  }, [steps]);

  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'role' | 'updates'>('role');
  const currentStepIndex = selectedStepIndex ?? activeStepIndex;
  const currentStep = steps[currentStepIndex];
  const currentDoneCount = currentStep.items.filter((i) => i.done).length;
  const isCurrentCompleted = currentDoneCount === currentStep.items.length;
  const isCurrentActive = currentStepIndex === activeStepIndex && !isCurrentCompleted;

  const recentUpdates = useMemo(() => {
    const updates: {
      id: string;
      text: string;
      timestamp: string;
      href?: string;
      onClick?: () => void;
    }[] = [];

    for (const a of assignments) {
      const statusLabel =
        a.status === 'CONFIRMED'
          ? 'accepted'
          : a.status === 'COMPLETED'
            ? 'completed'
            : a.status === 'DECLINED'
              ? 'declined'
              : 'request sent';
      const budgetSuffix =
        a.agreed_budget !== null && a.agreed_budget !== undefined
          ? ` • Agreed ₹${Number(a.agreed_budget).toLocaleString('en-IN')}`
          : '';
      updates.push({
        id: `vendor-${a.id}`,
        text: `${a.vendor_name} (${statusLabel})${budgetSuffix}`,
        timestamp: a.updated_at || a.created_at,
        onClick: onOpenVendorsTab,
      });

      if (a.review) {
        updates.push({
          id: `review-${a.review.id}`,
          text: `Rated ${a.vendor_name} ${a.review.rating}★`,
          timestamp: a.review.updated_at || a.review.created_at,
          onClick: onOpenVendorsTab,
        });
      }
    }

    for (const inq of projectInquiries) {
      const chatHref = `${APP_ROUTES.INQUIRIES}?inquiry=${encodeURIComponent(inq.id)}`;
      const replies = inq.replies ?? [];
      if (replies.length > 0) {
        for (const rep of replies.slice(-3)) {
          if (rep.quotation_amount !== null && rep.quotation_amount !== undefined) {
            const amountStr = `₹${Number(rep.quotation_amount).toLocaleString('en-IN')}`;
            const qStatus =
              rep.quotation_status === 'ACCEPTED'
                ? 'Accepted'
                : rep.quotation_status === 'DECLINED'
                  ? 'Declined'
                  : 'Pending';
            updates.push({
              id: `quote-${rep.id}`,
              text: `Quotation (${qStatus}): ${rep.sender_name} offered ${amountStr}`,
              timestamp: rep.quotation_responded_at || rep.created_at,
              href: chatHref,
            });
          } else {
            const snippet = rep.body.trim();
            updates.push({
              id: `reply-${rep.id}`,
              text: `${rep.sender_name}: "${snippet.slice(0, 60)}${snippet.length > 60 ? '...' : ''}"`,
              timestamp: rep.created_at,
              href: chatHref,
            });
          }
        }
      } else {
        updates.push({
          id: `inq-${inq.id}`,
          text: `Chat started with ${inq.vendor_business_name}`,
          timestamp: inq.updated_at || inq.created_at,
          href: chatHref,
        });
      }
    }

    for (const s of surveys) {
      const respLabel = s.response_count === 1 ? '1 response' : `${s.response_count} responses`;
      updates.push({
        id: `survey-${s.id}`,
        text: `Survey "${s.title}" — ${s.status} (${respLabel})`,
        timestamp: s.updated_at || s.created_at,
        href: APP_ROUTES.SURVEY_DETAIL(s.id),
      });
    }

    return updates
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 12);
  }, [assignments, projectInquiries, surveys, onOpenVendorsTab]);

  const seenStorageKey = `txgevent:seen-updates:${user?.id || 'anon'}:${project.id}`;
  const [seenKeys, setSeenKeys] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(seenStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSeenKeys(parsed.filter((k): k is string => typeof k === 'string'));
          return;
        }
      }
      setSeenKeys([]);
    } catch {
      setSeenKeys([]);
    }
  }, [seenStorageKey]);

  const persistSeenKeys = (next: string[]) => {
    const trimmed = next.slice(-100);
    setSeenKeys(trimmed);
    try {
      window.localStorage.setItem(seenStorageKey, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors
    }
  };

  const getUpdateKey = (u: { id: string; timestamp: string }) => `${u.id}:${u.timestamp}`;
  const seenKeySet = useMemo(() => new Set(seenKeys), [seenKeys]);
  const unreadUpdatesCount = useMemo(
    () => recentUpdates.filter((u) => !seenKeySet.has(getUpdateKey(u))).length,
    [recentUpdates, seenKeySet]
  );

  const markUpdateSeen = (u: { id: string; timestamp: string }) => {
    const key = getUpdateKey(u);
    if (seenKeySet.has(key)) return;
    persistSeenKeys([...seenKeys, key]);
  };

  const markAllUpdatesSeen = () => {
    const allKeys = recentUpdates.map(getUpdateKey);
    const merged = Array.from(new Set([...seenKeys, ...allKeys]));
    persistSeenKeys(merged);
  };

  const findVendorsParams = new URLSearchParams({ projectId: project.id });
  if (project.event_city) {
    findVendorsParams.set('city', project.event_city);
  }
  const findVendorsHref = `${APP_ROUTES.VENDORS}?${findVendorsParams.toString()}`;

  const stepIcon = (num: number) => {
    switch (num) {
      case 1:
        return Calendar;
      case 2:
        return ClipboardList;
      case 3:
        return Wallet;
      default:
        return Store;
    }
  };
  const StepIcon = stepIcon(currentStep.number);

  return (
    <div className="space-y-3.5">
      {/* Compact Active Event Progress + Step Tabs Card */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold bg-[#F4E5EA] text-[#762D46]">
              <Calendar className="w-3.5 h-3.5" />
              {(project.event_category || project.event_segment || 'EVENT').toUpperCase()}
            </span>
            {project.proposed_date && (
              <span className="inline-flex items-center gap-1 text-[#75666D]">
                <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                {new Date(project.proposed_date).toLocaleDateString()}
              </span>
            )}
            {project.event_city && (
              <span className="inline-flex items-center gap-1 text-[#75666D]">
                <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                {project.event_city}
                {project.event_country ? `, ${project.event_country}` : ''}
              </span>
            )}
            {project.expected_attendance && (
              <span className="inline-flex items-center gap-1 text-[#75666D]">
                <Users className="w-3.5 h-3.5 text-[#A84A63]" />
                {project.expected_attendance.toLocaleString()} guests
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 w-full lg:w-80">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#75666D] font-medium">
                  Progress ({completedActions}/{totalActions})
                </span>
                <span className="font-bold text-[#30232A]">{progressPct}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#F4E5EA] overflow-hidden">
                <div
                  className="h-full bg-[#762D46] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FBF7F8] border border-[#E9DDE1] text-[#421827] shrink-0">
              Event host
            </span>
          </div>
        </div>

        {/* Single-Row Step Tabs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-[#F8EFF2]">
          {steps.map((step, idx) => {
            const doneCount = step.items.filter((i) => i.done).length;
            const totalCount = step.items.length;
            const allDone = doneCount === totalCount;
            const isSelected = idx === currentStepIndex;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setSelectedStepIndex(idx)}
                className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'border-[#762D46] bg-[#FAF0F4] ring-1 ring-[#762D46]/20'
                    : 'border-[#E9DDE1] bg-[#FBF7F8] hover:border-[#762D46]/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      allDone
                        ? 'bg-emerald-100 text-emerald-700'
                        : isSelected
                          ? 'bg-[#762D46] text-white'
                          : 'bg-white border border-[#E9DDE1] text-[#75666D]'
                    }`}
                  >
                    {allDone ? <Check className="w-3 h-3" /> : step.number}
                  </span>
                  <span className="text-xs font-bold text-[#30232A] truncate">
                    {step.shortTitle}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[#75666D] shrink-0">
                  {doneCount}/{totalCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Two-Column Detail & Tabbed Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Selected Step Card */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#F8EFF2]">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F4E5EA] text-[#762D46] flex items-center justify-center shrink-0">
                  <StepIcon className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#75666D]">
                    STEP 0{currentStep.number} &bull;{' '}
                    {isCurrentCompleted
                      ? 'COMPLETED'
                      : isCurrentActive
                        ? 'ACTIVE STEP'
                        : 'UP NEXT'}
                  </p>
                  <h3 className="text-base font-bold text-[#30232A]">{currentStep.title}</h3>
                  <p className="text-xs text-[#75666D]">{currentStep.subtitle}</p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F4E5EA] text-[#762D46] shrink-0">
                {currentDoneCount} / {currentStep.items.length} done
              </span>
            </div>

            {/* Checklist Items */}
            <div className="divide-y divide-[#F8EFF2]">
              {currentStep.items.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-start justify-between gap-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        item.done
                          ? 'bg-[#762D46] text-white'
                          : 'border border-stone-300 bg-white'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3" />}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#30232A]">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#75666D]">{item.description}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      item.ownerLabel === 'Shared with vendor'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-[#F4E5EA] text-[#762D46]'
                    }`}
                  >
                    {item.ownerLabel}
                  </span>
                </div>
              ))}
            </div>

            {/* Step-Specific Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {currentStep.number === 1 && (
                <Link
                  href={`/projects/${project.id}/edit?tab=basics`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{project.status === 'draft' ? 'Continue Draft' : 'Edit Event Brief'}</span>
                </Link>
              )}

              {currentStep.number === 2 && (
                <>
                  <Link
                    href={APP_ROUTES.SURVEY_NEW(project.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Survey</span>
                  </Link>
                  <button
                    type="button"
                    onClick={onOpenSurveysTab}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#762D46]" />
                    <span>Open Event Surveys</span>
                  </button>
                  <Link
                    href="/surveys?tab=analytics"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors"
                  >
                    <span>View Analytics</span>
                  </Link>
                </>
              )}

              {currentStep.number === 3 && (
                <>
                  <Link
                    href={`/projects/${project.id}/edit?tab=budget`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Add Budget &amp; Services</span>
                  </Link>
                  <Link
                    href={`/projects/${project.id}/edit?tab=location`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors"
                  >
                    <span>Edit Location &amp; Timeline</span>
                  </Link>
                  <button
                    type="button"
                    onClick={onOpenDetailsTab}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>View Full Event Details</span>
                  </button>
                </>
              )}

              {currentStep.number === 4 && (
                <>
                  <Link
                    href={findVendorsHref}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Find Vendors</span>
                  </Link>
                  <Link
                    href={APP_ROUTES.INQUIRIES}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#762D46]" />
                    <span>Chat with Vendors</span>
                  </Link>
                  <button
                    type="button"
                    onClick={onOpenVendorsTab}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-[#30232A] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>Manage Vendors &amp; Budget</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Step Footer Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-[#F8EFF2]">
            {currentStepIndex > 0 ? (
              <button
                type="button"
                onClick={() => setSelectedStepIndex(currentStepIndex - 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-xs font-semibold text-[#30232A] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous step</span>
              </button>
            ) : (
              <div />
            )}

            {currentStepIndex !== activeStepIndex ? (
              <button
                type="button"
                onClick={() => setSelectedStepIndex(activeStepIndex)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-xs font-semibold text-[#762D46] transition-colors cursor-pointer"
              >
                <span>Return to active step</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : currentStepIndex < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setSelectedStepIndex(currentStepIndex + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Continue to {steps[currentStepIndex + 1].shortTitle}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Right: Tabbed Role & Updates Card */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E9DDE1] p-4 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1]">
              <button
                type="button"
                onClick={() => setSidebarTab('role')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sidebarTab === 'role'
                    ? 'bg-[#762D46] text-white shadow-xs'
                    : 'text-[#75666D] hover:text-[#30232A]'
                }`}
              >
                Role &amp; Hand-off
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('updates')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  sidebarTab === 'updates'
                    ? 'bg-[#762D46] text-white shadow-xs'
                    : 'text-[#75666D] hover:text-[#30232A]'
                }`}
              >
                <span>Updates</span>
                {unreadUpdatesCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      sidebarTab === 'updates'
                        ? 'bg-white/20 text-white'
                        : 'bg-[#F4E5EA] text-[#762D46]'
                    }`}
                  >
                    {unreadUpdatesCount}
                  </span>
                )}
              </button>
            </div>

            {sidebarTab === 'role' ? (
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#75666D]">
                    YOUR ROLE &bull; EVENT HOST
                  </p>
                  <h4 className="text-sm font-bold text-[#30232A] mt-1">
                    Your lane &bull; Event host
                  </h4>
                  <p className="text-xs text-[#75666D] mt-1 leading-relaxed">
                    Set the event up, listen to guests via surveys, confirm details and budget,
                    then chat with and book your vendors.
                  </p>
                </div>

                <div className="pt-3 border-t border-[#F8EFF2] space-y-1">
                  <p className="text-xs font-bold text-[#30232A] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#762D46]" />
                    Next hand-off
                  </p>
                  <p className="text-xs text-[#75666D] leading-relaxed">{currentStep.handoff}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#30232A]">Recent event updates</h4>
                  <div className="flex items-center gap-1.5">
                    {unreadUpdatesCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllUpdatesSeen}
                        className="text-[11px] font-semibold text-[#762D46] hover:underline cursor-pointer px-1.5 py-0.5"
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleRefreshUpdates}
                      disabled={isRefreshingUpdates}
                      title="Refresh updates"
                      aria-label="Refresh updates"
                      className="p-1.5 rounded-lg text-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isRefreshingUpdates ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {recentUpdates.length === 0 ? (
                  <p className="text-xs text-[#75666D] leading-relaxed">
                    No updates recorded yet. Create a survey or message a vendor to see live
                    progress.
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs max-h-60 overflow-y-auto pr-1">
                    {recentUpdates.map((u) => {
                      const isUnread = !seenKeySet.has(getUpdateKey(u));
                      const itemClass = isUnread
                        ? 'bg-[#FAF0F4]/60 hover:bg-[#F4E5EA]/70 border-[#DFC0CB]'
                        : 'bg-[#FBF7F8] hover:bg-[#FAF0F4] border-[#F0E6EA]';

                      return (
                        <li key={u.id}>
                          {u.href ? (
                            <Link
                              href={u.href}
                              onClick={() => markUpdateSeen(u)}
                              className={`block p-2.5 rounded-xl border transition-colors space-y-0.5 ${itemClass}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p
                                  className={`leading-snug ${
                                    isUnread
                                      ? 'text-[#30232A] font-semibold'
                                      : 'text-[#30232A] font-medium'
                                  }`}
                                >
                                  {u.text}
                                </p>
                                {isUnread && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-[#762D46] shrink-0 mt-1"
                                    title="Unread update"
                                  />
                                )}
                              </div>
                              <p className="text-[10px] text-[#75666D]">
                                {new Date(u.timestamp).toLocaleString()}
                              </p>
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                markUpdateSeen(u);
                                u.onClick?.();
                              }}
                              className={`w-full text-left p-2.5 rounded-xl border transition-colors space-y-0.5 cursor-pointer ${itemClass}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p
                                  className={`leading-snug ${
                                    isUnread
                                      ? 'text-[#30232A] font-semibold'
                                      : 'text-[#30232A] font-medium'
                                  }`}
                                >
                                  {u.text}
                                </p>
                                {isUnread && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-[#762D46] shrink-0 mt-1"
                                    title="Unread update"
                                  />
                                )}
                              </div>
                              <p className="text-[10px] text-[#75666D]">
                                {new Date(u.timestamp).toLocaleString()}
                              </p>
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <Link
            href={APP_ROUTES.INQUIRIES}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9DDE1] hover:bg-[#F8EFF2] text-xs font-semibold text-[#30232A] transition-colors"
          >
            <span>Open Sent Inquiries</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
