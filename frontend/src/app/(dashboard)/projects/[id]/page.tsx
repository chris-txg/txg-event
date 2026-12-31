'use client';

import React, { useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectClientService } from '@/features/projects/services/projectClientService';
import {
  FolderKanban,
  ArrowLeft,
  Calendar,
  MapPin,
  Clock,
  Building,
  FileText,
  Download,
  AlertCircle,
  FileCheck,
  Info,
  Layers,
  Edit3,
  CheckCircle2,
  Store,
  Search,
  Trash2,
  X,
  Globe,
  Lock,
  Activity,
  ClipboardList,
} from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/BackButton';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { useToast } from '@/components/ui/Toast';
import { ProjectSurveysTab } from '@/features/surveys/components/ProjectSurveysTab';
import { ProjectVendorsTab } from '@/features/vendors/components/ProjectVendorsTab';
import { EventJourneyWorkspace } from '@/features/projects/components/EventJourneyWorkspace';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch } from '@/lib/api/bff-client';

function ProjectWorkspaceContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const id = params?.id as string;

  const initialTab = searchParams.get('tab');
  const resolvedInitialTab =
    initialTab === 'details' || initialTab === 'project-details'
      ? 'project-details'
      : initialTab === 'surveys' || initialTab === 'vendors' || initialTab === 'journey'
        ? initialTab
        : 'journey';
  const [activeTab, setActiveTab] = useState<string>(resolvedInitialTab);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingLifecycle, setPendingLifecycle] = useState<
    'close_enquiries' | 'reopen_enquiries' | 'complete' | 'cancel' | null
  >(null);

  const {
    data: project,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['project', id],
    queryFn: async () => {
      const res = await projectClientService.getProjectById(id);
      if (!res.ok) {
        throw new Error(
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to load project details'
        );
      }
      return res.data;
    },
    enabled: !!id,
  });

  const tabs = [
    { id: 'journey', label: 'Event Journey', icon: Activity },
    { id: 'project-details', label: 'Event Details', icon: FileText },
    { id: 'surveys', label: 'Surveys', icon: ClipboardList },
    { id: 'vendors', label: 'Vendors & Budget', icon: Store },
  ];

  const lifecycleMutation = useMutation({
    mutationFn: async (action: 'close_enquiries' | 'reopen_enquiries' | 'complete' | 'cancel') => {
      const res = await bffFetch<{ status: string; status_display: string }>(
        BFF_ENDPOINTS.PROJECTS.LIFECYCLE(id),
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        }
      );
      if (!res.ok || !res.data) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Could not update event status.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: (_data, action) => {
      setPendingLifecycle(null);
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['project-vendors', id] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['host-pending-reviews'] });
      const messages: Record<typeof action, string> = {
        close_enquiries: 'Marketplace enquiries closed. Confirmed bookings & chats remain active.',
        reopen_enquiries: 'Marketplace enquiries reopened.',
        complete: 'Event marked as completed. Chats are now read-only and preserved.',
        cancel: 'Event cancelled. Associated partners have been notified.',
      };
      toast.success(messages[action]);
    },
    onError: (err: Error) => {
      setPendingLifecycle(null);
      toast.error(err.message || 'Could not update event status.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const res = await projectClientService.deleteProject(id);
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to delete project';
        throw new Error(msg);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Project deleted.');
      setIsDeleteModalOpen(false);
      router.push(APP_ROUTES.PROJECTS);
    },
    onError: (err: Error) => {
      setDeleteError(err.message);
      toast.error(err.message);
    },
  });

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <Spinner size="lg" />
        <p className="text-sm font-medium text-[#75666D] mt-3">Loading project workspace...</p>
      </div>
    );
  }

  if (isError || !project) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center max-w-lg mx-auto my-12">
        <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <h3 className="text-base font-bold text-red-900">Project Not Found</h3>
        <p className="text-xs text-red-700 mt-1">
          {error instanceof Error ? error.message : 'Unable to find or view this project.'}
        </p>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            onClick={() => refetch()}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
          <BackButton
            fallbackHref="/projects"
            className="px-4 py-2 bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 rounded-lg text-xs font-semibold"
          >
            Back to Projects
          </BackButton>
        </div>
      </div>
    );
  }

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <div className="relative z-10 max-w-[1440px] mx-auto space-y-5 animate-fadeIn pb-8">
        {/* Editorial Dark Hero Header Card */}
        <section className="project-workspace-hero relative rounded-3xl px-5 py-5 sm:px-6 sm:py-5 text-white overflow-hidden">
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

          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <BackButton
                fallbackHref="/projects"
                aria-label="Go back"
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </BackButton>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-xs font-medium text-rose-100/90">
                    {project.event_segment || 'General'} &bull; {project.event_category || 'Event'}
                  </span>
                  {project.status === 'draft' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-300/20 text-amber-100 border border-amber-200/35">
                      <Clock className="w-3 h-3 text-amber-200" />
                      Draft
                    </span>
                  )}
                  {project.status === 'created' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-100 border border-emerald-300/40">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                      Open
                    </span>
                  )}
                  {project.status === 'closed' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-300/20 text-amber-100 border border-amber-200/35">
                      Enquiries Closed
                    </span>
                  )}
                  {project.status === 'completed' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-white border border-white/25">
                      Completed
                    </span>
                  )}
                  {project.status === 'cancelled' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-400/25 text-rose-100 border border-rose-300/40">
                      Cancelled
                    </span>
                  )}
                  {project.visibility === 'private' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-300/18 text-amber-100 border border-amber-200/30">
                      <Lock className="w-2.5 h-2.5" />
                      Private
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-400/20 text-sky-100 border border-sky-300/35">
                      <Globe className="w-2.5 h-2.5" />
                      Public
                    </span>
                  )}
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight truncate">
                  {project.project_name}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-xs text-rose-100/75 hidden md:inline mr-1">
                Created on {new Date(project.created_at).toLocaleDateString()}
              </span>
              {project.status === 'created' && (
                <button
                  type="button"
                  onClick={() => setPendingLifecycle('close_enquiries')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-300/18 hover:bg-amber-300/28 border border-amber-200/35 text-amber-100 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Close Enquiries</span>
                </button>
              )}
              {project.status === 'closed' && (
                <button
                  type="button"
                  onClick={() => setPendingLifecycle('reopen_enquiries')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/40 text-sky-50 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Reopen Enquiries</span>
                </button>
              )}
              {(project.status === 'created' || project.status === 'closed') && (
                <>
                  <button
                    type="button"
                    onClick={() => setPendingLifecycle('complete')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/40 text-emerald-50 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingLifecycle('cancel')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-400/15 hover:bg-rose-400/28 border border-rose-200/35 text-rose-100 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>Cancel Event</span>
                  </button>
                </>
              )}
              <Link
                href={`/projects/${project.id}/edit`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#421827] hover:bg-amber-50 text-xs font-bold shadow-sm transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#762D46]" />
                <span>{project.status === 'draft' ? 'Continue Draft' : 'Edit Event'}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setIsDeleteModalOpen(true);
                }}
                title="Delete event"
                aria-label="Delete event"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/20 hover:border-rose-300/50 text-rose-100 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </div>
          </div>
        </section>

        {/* Frosted Segmented Tab Bar */}
        <nav
          aria-label="Event workspace sections"
          className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-white/92 backdrop-blur-md border border-[#E2D0D9] shadow-sm max-w-full overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'workspace-tab-active'
                    : 'text-[#6B5A62] hover:text-[#762D46] hover:bg-[#F4E5EA]/65'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

      {/* Tab 1: Event Journey */}
      {activeTab === 'journey' && (
        <EventJourneyWorkspace
          project={project}
          onOpenDetailsTab={() => setActiveTab('project-details')}
          onOpenSurveysTab={() => setActiveTab('surveys')}
          onOpenVendorsTab={() => setActiveTab('vendors')}
        />
      )}

      {/* Legacy Overview Hub (unused) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-1">
              <p className="text-xs text-[#75666D] font-medium">Project Status</p>
              <p className="text-lg font-bold text-[#30232A] capitalize">{project.status}</p>
            </div>
            <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-1">
              <p className="text-xs text-[#75666D] font-medium">Target Attendance</p>
              <p className="text-lg font-bold text-[#30232A]">
                {project.expected_attendance ? project.expected_attendance.toLocaleString() : 'Not set'}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-1">
              <p className="text-xs text-[#75666D] font-medium">Estimated Budget</p>
              <p className="text-lg font-bold text-[#762D46]">
                {project.estimated_budget_range
                  ? `${project.currency || 'INR'} ${project.estimated_budget_range}`
                  : 'Not set'}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F8EFF2]">
              <div>
                <h3 className="text-sm font-bold text-[#30232A]">Event Lifecycle Checklist</h3>
                <p className="text-xs text-[#75666D]">
                  Track your progress from project setup through audience research and vendor hiring.
                </p>
              </div>
              {project.status === 'created' && (
                <Link
                  href={
                    project.event_city
                      ? `${APP_ROUTES.VENDORS}?projectId=${encodeURIComponent(project.id)}&city=${encodeURIComponent(project.event_city)}`
                      : `${APP_ROUTES.VENDORS}?projectId=${encodeURIComponent(project.id)}`
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Find Matching Vendors</span>
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('project-details')}
                className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-left hover:border-[#762D46]/40 cursor-pointer space-y-1"
              >
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  1. Project Created
                </span>
                <p className="text-[#75666D]">View specs &amp; {project.documents?.length || 0} docs</p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('surveys')}
                className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-left hover:border-[#762D46]/40 cursor-pointer space-y-1"
              >
                <span className="inline-flex items-center gap-1 font-bold text-[#421827]">
                  <Layers className="w-3.5 h-3.5 text-[#762D46]" />
                  2. Audience Surveys
                </span>
                <p className="text-[#75666D]">Author, publish &amp; run AI insights</p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('vendors')}
                className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-left hover:border-[#762D46]/40 cursor-pointer space-y-1"
              >
                <span className="inline-flex items-center gap-1 font-bold text-[#421827]">
                  <Store className="w-3.5 h-3.5 text-[#762D46]" />
                  3. Vendors &amp; Budget
                </span>
                <p className="text-[#75666D]">Shortlist, quote &amp; confirm vendors</p>
              </button>

              <Link
                href={APP_ROUTES.INQUIRIES}
                className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-left hover:border-[#762D46]/40 space-y-1"
              >
                <span className="inline-flex items-center gap-1 font-bold text-[#421827]">
                  <Info className="w-3.5 h-3.5 text-[#762D46]" />
                  4. Vendor Inquiries
                </span>
                <p className="text-[#75666D]">Track vendor replies &amp; quotes</p>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Event Details (Redesigned Frosted Cards — 100% Existing Fields) */}
      {activeTab === 'project-details' && (
        <div className="space-y-5">
          {/* 1. Identity & Scope */}
          <div className="workspace-card rounded-2xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-[#5B2360] to-[#9C4287]" />
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2E6EB]">
                <div className="w-8 h-8 rounded-lg bg-fuchsia-50 border border-fuchsia-100 text-[#762D46] flex items-center justify-center shrink-0">
                  <FolderKanban className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[#2E101B]">Event Scope &amp; Narrative</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                  <p className="text-[11px] text-[#75666D] font-medium">Event Name</p>
                  <p className="font-bold text-[#2E101B] mt-0.5">{project.project_name}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                  <p className="text-[11px] text-[#75666D] font-medium">Event Category</p>
                  <p className="font-bold text-[#2E101B] mt-0.5">{project.event_category || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                  <p className="text-[11px] text-[#75666D] font-medium">Format</p>
                  <p className="font-bold text-[#2E101B] mt-0.5">{project.event_format || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                  <p className="text-[11px] text-[#75666D] font-medium">Status</p>
                  <p className="font-bold text-[#2E101B] mt-0.5 capitalize">{project.status}</p>
                </div>
              </div>

              {(project.project_description || project.event_objective) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  {project.project_description && (
                    <div>
                      <p className="text-[11px] font-semibold text-[#75666D] mb-1.5">Description</p>
                      <p className="text-xs text-[#30232A] leading-relaxed bg-[#FCF8FA] p-3.5 rounded-xl border border-[#EFE2E8]">
                        {project.project_description}
                      </p>
                    </div>
                  )}
                  {project.event_objective && (
                    <div>
                      <p className="text-[11px] font-semibold text-[#75666D] mb-1.5">Event Objective</p>
                      <p className="text-xs text-[#30232A] leading-relaxed bg-[#FCF8FA] p-3.5 rounded-xl border border-[#EFE2E8]">
                        {project.event_objective}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 2 & 3. Organiser + Venue & Schedule */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 workspace-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#D95D52] to-[#E5A93C]" />
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2E6EB]">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                    <Building className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-[#2E101B]">Organiser &amp; Representation</h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Organiser Name</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.organiser_name || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Official Email</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.official_email || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Contact Number</p>
                    <p className="font-bold text-[#2E101B] mt-0.5 tabular-nums">{project.contact_number || '—'}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 workspace-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#762D46] to-[#B84752]" />
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2E6EB]">
                  <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-[#762D46] flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-[#2E101B]">Venue &amp; Schedule</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Country</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.event_country || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">City</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.event_city || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">State / Region</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.event_state || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Locality / Address</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.event_locality || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Proposed Date</p>
                    <p className="font-bold text-[#2E101B] mt-0.5 tabular-nums">{project.proposed_date || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Event End Date</p>
                    <p className="font-bold text-[#2E101B] mt-0.5 tabular-nums">{project.event_end_date || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Duration</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.duration || '—'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4 & 5. Audience/Financials + Supporting Documents */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 workspace-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#1E8E73] to-[#4DB89E]" />
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2E6EB]">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-[#2E101B]">Audience, Financials &amp; Research</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Expected Attendance</p>
                    <p className="font-bold text-[#2E101B] mt-0.5 tabular-nums">
                      {project.expected_attendance ? project.expected_attendance.toLocaleString() : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Target Audience</p>
                    <p className="font-bold text-[#2E101B] mt-0.5">{project.target_audience || '—'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Estimated Budget</p>
                    <p className="font-bold text-[#762D46] mt-0.5 tabular-nums">
                      {project.estimated_budget_range
                        ? `${project.currency || 'USD'} ${project.estimated_budget_range}`
                        : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8]">
                    <p className="text-[11px] text-[#75666D] font-medium">Associated Surveys</p>
                    <p className="font-bold text-[#2E101B] mt-0.5 tabular-nums">{project.survey_count ?? 0}</p>
                  </div>
                </div>

                {project.research_objective && (
                  <div className="pt-1">
                    <p className="text-[11px] font-semibold text-[#75666D] mb-1.5">Research Objective</p>
                    <p className="text-xs text-[#30232A] leading-relaxed bg-[#FCF8FA] p-3.5 rounded-xl border border-[#EFE2E8]">
                      {project.research_objective}
                    </p>
                  </div>
                )}

                {project.required_services && project.required_services.length > 0 && (
                  <div className="pt-1">
                    <p className="text-[11px] font-semibold text-[#75666D] mb-2">Required Services</p>
                    <div className="flex flex-wrap gap-2">
                      {project.required_services.map((svc, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 bg-[#FAF0F4] text-[#762D46] rounded-full text-xs font-semibold border border-[#E7CFD9]"
                        >
                          {svc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Supporting Documents */}
            <div className="lg:col-span-4 workspace-card rounded-2xl overflow-hidden flex flex-col">
              <div className="h-1 bg-gradient-to-r from-[#5B2360] to-[#762D46]" />
              <div className="p-6 flex-1 flex flex-col space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2E6EB]">
                  <div className="w-8 h-8 rounded-lg bg-[#F4E5EA] border border-[#E7CFD9] text-[#762D46] flex items-center justify-center shrink-0">
                    <FileCheck className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-[#2E101B]">
                    Supporting Documents ({project.documents?.length || 0})
                  </h3>
                </div>

                {project.documents && project.documents.length > 0 ? (
                  <div className="space-y-2.5">
                    {project.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 bg-[#FCF8FA] border border-[#EFE2E8] rounded-xl flex items-center justify-between text-xs hover:border-[#D4B3C2] transition-colors"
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

                        <a
                          href={doc.file}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-[#762D46] hover:bg-[#F4E5EA] rounded-lg transition-colors shrink-0"
                          title="Download or view file"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-center py-6">
                    <p className="text-xs text-[#75666D] italic">
                      No supporting documents were uploaded for this project.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Surveys Tab */}
      {activeTab === 'surveys' && (
        <ProjectSurveysTab projectId={id} projectName={project?.project_name} />
      )}

      {/* Dedicated Vendors & Budget Tab */}
      {activeTab === 'vendors' && (
        <ProjectVendorsTab
          projectId={id}
          eventCity={project?.event_city}
          eventCurrency={project?.currency ?? undefined}
          projectStatus={project?.status}
        />
      )}

      {/* Delete Project Confirmation Modal */}
      {isDeleteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-2xl border border-[#E9DDE1] max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#30232A]">Delete Event</h3>
                  <p className="text-xs text-[#75666D]">This action cannot be undone.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 p-1 rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-[#30232A]">{project.project_name}</strong>? Events
              connected to one or more vendors cannot be deleted.
            </p>

            {deleteError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setDeleteError(null);
                  deleteMutation.mutate();
                }}
                disabled={deleteMutation.isPending}
                className="!bg-red-600 hover:!bg-red-700"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Event'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingLifecycle)}
        variant={pendingLifecycle === 'cancel' ? 'danger' : 'primary'}
        title={
          pendingLifecycle === 'close_enquiries'
            ? 'Close marketplace enquiries?'
            : pendingLifecycle === 'reopen_enquiries'
              ? 'Reopen marketplace enquiries?'
              : pendingLifecycle === 'complete'
                ? 'Mark this event as completed?'
                : 'Cancel this event?'
        }
        description={
          pendingLifecycle === 'close_enquiries'
            ? 'New marketplace enquiries and quotations will be blocked, while existing bookings and chats stay active.'
            : pendingLifecycle === 'reopen_enquiries'
              ? 'This event will accept new marketplace enquiries and quotations again.'
              : pendingLifecycle === 'complete'
                ? 'All confirmed vendor assignments will be marked completed, chats will become read-only, history will be preserved, and partner ratings will unlock.'
                : 'Associated partners will be notified and all history, quotations, and messages will remain preserved in read-only mode.'
        }
        confirmLabel={
          pendingLifecycle === 'close_enquiries'
            ? 'Yes, Close Enquiries'
            : pendingLifecycle === 'reopen_enquiries'
              ? 'Yes, Reopen'
              : pendingLifecycle === 'complete'
                ? 'Yes, Mark Completed'
                : 'Yes, Cancel Event'
        }
        isLoading={lifecycleMutation.isPending}
        onCancel={() => setPendingLifecycle(null)}
        onConfirm={() => {
          if (pendingLifecycle) lifecycleMutation.mutate(pendingLifecycle);
        }}
      />
      </div>
    </div>
  );
}

export default function ProjectWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-[#75666D] mt-3">Loading project workspace...</p>
        </div>
      }
    >
      <ProjectWorkspaceContent />
    </Suspense>
  );
}
