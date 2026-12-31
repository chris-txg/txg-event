'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ClipboardList,
  BarChart3,
  FileText,
  Plus,
  Filter,
  Eye,
  Trash2,
  Calendar,
  Globe,
  Lock,
  FileSpreadsheet,
  FolderKanban,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSurveys } from '@/features/surveys/hooks/useSurveys';
import {
  SurveyListItem,
  SurveyStatus,
  SurveyVisibility,
} from '@/features/surveys/types/survey.types';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { DeleteSurveyModal } from '@/features/surveys/components/DeleteSurveyModal';
import { SurveysAnalyticsTab } from '@/features/surveys/components/SurveysAnalyticsTab';
import { SurveysReportsTab } from '@/features/surveys/components/SurveysReportsTab';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

function SurveysListTab() {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [surveyToDelete, setSurveyToDelete] = useState<SurveyListItem | null>(null);

  // Fetch organiser projects for filter dropdown
  const { data: projects } = useQuery({
    queryKey: ['projects', 'selector'],
    queryFn: async () => {
      const res = await projectClientService.getProjects({ page_size: 100 });
      if (!res.ok || !res.data) return [];
      return res.data.results;
    },
    staleTime: 5 * 60 * 1000,
  });

  const queryFilters = {
    status: statusFilter === 'all' ? undefined : (statusFilter as SurveyStatus),
    visibility: visibilityFilter === 'all' ? undefined : (visibilityFilter as SurveyVisibility),
    project: projectFilter === 'all' ? undefined : projectFilter,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
    page,
    page_size: pageSize,
  };

  const {
    data: paginatedData,
    isLoading,
    isError,
    error,
    refetch,
  } = useSurveys(queryFilters, {
    staleTime: 30 * 1000, // 30s cache retention for instant back-navigation between page sizes
  });

  const surveys = paginatedData?.results || [];
  const totalCount = paginatedData?.count || 0;
  const totalPages = paginatedData?.total_pages || 1;

  // Compute summary stats from current view
  const publishedCount = surveys.filter((s) => s.status === 'published').length;
  const totalResponses = surveys.reduce((acc, s) => acc + (s.response_count || 0), 0);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    visibilityFilter !== 'all' ||
    projectFilter !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const resetAllFilters = () => {
    setStatusFilter('all');
    setVisibilityFilter('all');
    setProjectFilter('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const renderStatusBadge = (status: SurveyStatus) => {
    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E73] animate-pulse" />
            Published
          </span>
        );
      case 'closed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F5F0F2] text-[#75656D] border border-[#E5DBE0]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#9D8B94]" />
            Closed
          </span>
        );
      case 'draft':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF5E7] text-[#9E6520] border border-[#F1D5AA]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
            Draft
          </span>
        );
    }
  };

  const renderVisibilityBadge = (visibility: SurveyVisibility) => {
    if (visibility === 'public') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FDF4EA] text-[#A8621E] border border-[#F1D5B2]">
          <Globe className="w-3 h-3 text-[#C27829]" />
          Public
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F6ECFA] text-[#73326B] border border-[#E0C2E9]">
        <Lock className="w-3 h-3 text-[#9C4287]" />
        Private
      </span>
    );
  };

  const formatDateRange = (start?: string | null, end?: string | null) => {
    if (!start && !end) return 'No schedule';
    const format = (str: string) => {
      const d = new Date(str);
      return isNaN(d.getTime())
        ? str
        : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    };
    if (start && end) return `${format(start)} – ${format(end)}`;
    if (start) return `Starts ${format(start)}`;
    return `Ends ${format(end!)}`;
  };

  return (
    <div className="space-y-6 text-left">
      {/* Vibrant Analogous Header Banner */}
      <section className="services-reveal-1 surveys-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 sm:py-7 text-white shadow-xl">
        {/* Warm Ambient Orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-16 w-72 h-72 rounded-full bg-[#E5A93C]/24 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#9C4287]/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#D95D52]/28 blur-3xl"
        />

        {/* Subtle Spinning Geometric Ring Accent */}
        <svg
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute right-52 top-1/2 -translate-y-1/2 w-36 h-36"
          viewBox="0 0 200 200"
          fill="none"
        >
          <g className="partner-orbit-cw">
            <circle
              cx="100"
              cy="100"
              r="82"
              stroke="#E5A93C"
              strokeOpacity="0.26"
              strokeWidth="1.3"
              strokeDasharray="5 7"
            />
            <circle cx="155" cy="48" r="4.5" fill="#E5A93C" fillOpacity="0.65" />
          </g>
          <g className="partner-orbit-ccw">
            <circle
              cx="100"
              cy="100"
              r="52"
              stroke="#F8D2DB"
              strokeOpacity="0.24"
              strokeWidth="1.1"
              strokeDasharray="24 10 8 10"
            />
            <circle cx="100" cy="48" r="3" fill="#F8D2DB" fillOpacity="0.65" />
          </g>
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
              <ClipboardList className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Survey Management &amp; Intelligence</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Surveys &amp; Audience Research
            </h1>
            <p className="text-xs sm:text-sm text-[#FBE6EC] leading-relaxed">
              Create, configure, and monitor participant questionnaires across all your Event
              Projects.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/surveys/new"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#421827] hover:bg-[#FFF5EE] font-bold text-xs sm:text-sm shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5 cursor-pointer border border-white/60"
            >
              <Plus className="w-4 h-4 text-[#762D46]" />
              <span>Create Survey</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 3 Harmonized KPI Summary Cards */}
      <section className="services-reveal-2 grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Total Surveys — Royal Plum & Orchid */}
        <div className="surveys-kpi-card bg-gradient-to-b from-white via-white to-[#FCF7FD] rounded-2xl border border-[#EADAEF] hover:border-[#9C4287] shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D46FA6]" />
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#68555E]">Total Surveys</p>
              <p className="text-3xl font-extrabold text-[#24131A] mt-1 tabular-nums">
                {totalCount}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#F4E6F8] to-[#E6CCF0] text-[#5B2360] ring-1 ring-[#DEC0E9] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Published Active — Jewel Emerald */}
        <div className="surveys-kpi-card bg-gradient-to-b from-white via-white to-[#F3FBF8] rounded-2xl border border-[#CBEBE2] hover:border-[#1E8E73] shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#49B89D]" />
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#5E7872]">Published Active</p>
              <p className="text-3xl font-extrabold text-[#17725C] mt-1 tabular-nums">
                {publishedCount}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#E7F7F2] to-[#CBEBE2] text-[#17725C] ring-1 ring-[#B3E0D4] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Recorded Responses (Page) — Sunset Coral & Champagne Gold */}
        <div className="surveys-kpi-card bg-gradient-to-b from-white via-white to-[#FFF8F4] rounded-2xl border border-[#F3DDD6] hover:border-[#D95D52] shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#B83E52] via-[#D95D52] to-[#E5A93C]" />
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#68555E]">Recorded Responses (Page)</p>
              <p className="text-3xl font-extrabold text-[#B8403A] mt-1 tabular-nums">
                {totalResponses}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDEEE9] to-[#FAD8CD] text-[#C2453B] ring-1 ring-[#F4C4B6] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
        </div>
      </section>

      {/* Frosted Filter Toolbar */}
      <section className="services-reveal-3 bg-white/92 backdrop-blur-md rounded-2xl border border-[#EADCE3] px-4 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#762D46] pr-1">
            <Filter className="w-3.5 h-3.5 text-[#9C4287]" />
            <span>Filters</span>
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#30232A] bg-[#FAF4F7] border border-[#E5D5DF] hover:border-[#9C4287] focus:outline-none focus:ring-2 focus:ring-[#9C4287]/25 cursor-pointer transition-colors"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="closed">Closed</option>
          </select>

          {/* Visibility Filter */}
          <select
            value={visibilityFilter}
            onChange={(e) => {
              setVisibilityFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#30232A] bg-[#FAF4F7] border border-[#E5D5DF] hover:border-[#9C4287] focus:outline-none focus:ring-2 focus:ring-[#9C4287]/25 cursor-pointer transition-colors"
          >
            <option value="all">All Visibility</option>
            <option value="public">Public</option>
            <option value="private">Private</option>
          </select>

          {/* Project Filter */}
          {projects && projects.length > 0 && (
            <select
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#30232A] bg-[#FAF4F7] border border-[#E5D5DF] hover:border-[#9C4287] focus:outline-none focus:ring-2 focus:ring-[#9C4287]/25 cursor-pointer max-w-xs truncate transition-colors"
            >
              <option value="all">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_name}
                </option>
              ))}
            </select>
          )}

          {/* From Date Filter */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs text-[#68555E] transition-colors ${
              fromDate && toDate && toDate < fromDate
                ? 'border-rose-400 bg-rose-50/40'
                : 'border-[#E5D5DF] bg-[#FAF4F7]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-[#9C4287]" />
            <span className="text-[11px] font-semibold text-[#8C7582]">From:</span>
            <input
              type="date"
              max={toDate || undefined}
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="bg-transparent text-xs text-[#30232A] focus:outline-none cursor-pointer"
            />
          </div>

          {/* To Date Filter */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs text-[#68555E] transition-colors ${
              fromDate && toDate && toDate < fromDate
                ? 'border-rose-400 bg-rose-50/40'
                : 'border-[#E5D5DF] bg-[#FAF4F7]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-[#9C4287]" />
            <span className="text-[11px] font-semibold text-[#8C7582]">To:</span>
            <input
              type="date"
              min={fromDate || undefined}
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="bg-transparent text-xs text-[#30232A] focus:outline-none cursor-pointer"
            />
          </div>

          {/* Reset Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F8EFF5] text-[#5B2360] border border-[#E6D1E8]">
          Showing <strong className="font-extrabold">{surveys.length}</strong> of{' '}
          <strong className="font-extrabold">{totalCount}</strong> surveys
        </span>
      </section>

      {/* Loading State */}
      {isLoading && (
        <div className="py-24 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] shadow-sm">
          <Spinner size="lg" />
          <p className="text-sm font-medium text-[#68555E] mt-3">Loading your surveys...</p>
        </div>
      )}

      {/* Error State */}
      {isError && (
        <Alert variant="error" title="Failed to load surveys">
          <div className="flex items-center justify-between gap-4">
            <span>{error instanceof Error ? error.message : 'Could not fetch your surveys.'}</span>
            <button
              type="button"
              onClick={() => refetch()}
              className="text-xs font-semibold text-rose-800 underline hover:no-underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        </Alert>
      )}

      {/* Empty State */}
      {!isLoading && !isError && surveys.length === 0 && (
        <div className="bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] p-12 text-center max-w-md mx-auto shadow-md my-6">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F4E6F8] to-[#E6CCF0] text-[#5B2360] ring-1 ring-[#DEC0E9] mx-auto flex items-center justify-center mb-4">
            <FileSpreadsheet className="w-8 h-8" />
          </div>
          <h3 className="text-base font-extrabold text-[#24131A] mb-1">No Surveys Found</h3>
          <p className="text-xs sm:text-sm text-[#68555E] leading-relaxed mb-6">
            {hasActiveFilters
              ? 'No surveys match the selected filters. Try clearing some filters to view your surveys.'
              : 'You haven’t created any surveys yet. Create a survey to start assessing audience demand and collecting participant feedback.'}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-[#FAF0F4] hover:bg-[#F3E2EA] text-[#762D46] border border-[#E5CCD6] transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <Link
                href="/surveys/new"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#5B2360] to-[#762D46] hover:opacity-95 text-white font-bold text-xs shadow-sm transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Create Your First Survey</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Elevated Surveys List & Table */}
      {!isLoading && !isError && surveys.length > 0 && (
        <section className="services-reveal-4 bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] shadow-md overflow-hidden">
          {/* Mobile Card Presentation (< md) */}
          <div className="md:hidden divide-y divide-[#F3E9EF]">
            {surveys.map((survey) => (
              <div
                key={survey.id}
                className="p-4 space-y-3 hover:bg-[#FAF2F8]/60 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/surveys/${survey.id}`}
                      className="font-bold text-[#24131A] hover:text-[#5B2360] hover:underline text-sm leading-snug line-clamp-2"
                    >
                      {survey.title}
                    </Link>
                    {survey.description && (
                      <p className="text-xs text-[#7D6A74] line-clamp-2 mt-1">
                        {survey.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 flex items-center gap-1">
                    <Link
                      href={`/surveys/${survey.id}`}
                      className="w-8 h-8 rounded-xl text-[#6F2D76] hover:bg-[#F4E6F8] inline-flex items-center justify-center transition-colors"
                      title="View Survey"
                    >
                      <Eye className="w-4 h-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSurveyToDelete(survey)}
                      className="w-8 h-8 rounded-xl text-[#A85A67] hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center transition-colors cursor-pointer"
                      title="Delete Survey"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  {renderStatusBadge(survey.status)}
                  {renderVisibilityBadge(survey.visibility)}
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9] font-bold text-[11px] tabular-nums">
                    {survey.response_count} responses
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-[#7D6A74] pt-2 border-t border-[#F3E9EF]">
                  <span className="truncate max-w-[200px] font-medium">
                    {survey.project_name ||
                      (survey.project ? `Project #${survey.project.slice(0, 8)}` : 'Standalone')}
                  </span>
                  <span>{formatDateRange(survey.start_date, survey.end_date)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table Presentation (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#FAF2F7] via-[#FCF6F8] to-[#FDF8F4] border-b border-[#ECE0E7] text-[10px] font-bold uppercase tracking-widest text-[#7E6575]">
                  <th className="py-3.5 pl-6 pr-4">Survey</th>
                  <th className="py-3.5 px-4">Associated Project</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Visibility</th>
                  <th className="py-3.5 px-4 text-center">Responses</th>
                  <th className="py-3.5 px-4">Schedule</th>
                  <th className="py-3.5 pl-4 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EF]">
                {surveys.map((survey) => (
                  <tr key={survey.id} className="surveys-table-row group">
                    <td className="py-4 pl-6 pr-4">
                      <div className="font-bold text-[#24131A] group-hover:text-[#5B2360] transition-colors">
                        <Link href={`/surveys/${survey.id}`} className="hover:underline">
                          {survey.title}
                        </Link>
                      </div>
                      {survey.description && (
                        <p className="text-xs text-[#7D6A74] line-clamp-1 max-w-md mt-0.5">
                          {survey.description}
                        </p>
                      )}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      {survey.project_name && survey.project ? (
                        <Link
                          href={`/projects/${survey.project}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF0F4] text-[#762D46] border border-[#E8D2DC] hover:border-[#762D46] text-xs font-semibold transition-colors"
                        >
                          <FolderKanban className="w-3.5 h-3.5 text-[#A84A63]" />
                          <span>{survey.project_name}</span>
                        </Link>
                      ) : survey.project ? (
                        <span className="text-xs text-[#8C7882]">
                          Project #{survey.project.slice(0, 8)}
                        </span>
                      ) : (
                        <span className="text-xs text-[#9C8894] italic">Standalone</span>
                      )}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      {renderStatusBadge(survey.status)}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      {renderVisibilityBadge(survey.visibility)}
                    </td>
                    <td className="py-4 px-4 text-center whitespace-nowrap">
                      {(survey.response_count || 0) > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9] text-xs font-extrabold tabular-nums">
                          {survey.response_count}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#A4939C] tabular-nums">0</span>
                      )}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap text-xs text-[#68555E]">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#A87594]" />
                        <span>{formatDateRange(survey.start_date, survey.end_date)}</span>
                      </div>
                    </td>
                    <td className="py-4 pl-4 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Link
                          href={`/surveys/${survey.id}`}
                          className="w-8 h-8 rounded-xl text-[#6F2D76] hover:bg-[#F4E6F8] border border-transparent hover:border-[#DEC0E9] inline-flex items-center justify-center transition-colors"
                          title="View Survey"
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setSurveyToDelete(survey)}
                          className="w-8 h-8 rounded-xl text-[#A85A67] hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                          title="Delete Survey"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Centralized Pagination */}
          <div className="bg-[#FCF8FA] border-t border-[#EFE3EA]">
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={pageSize}
              pageSizeOptions={[5, 10, 20, 50]}
              onPageChange={(newPage) => setPage(newPage)}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPage(1);
              }}
              isLoading={isLoading}
            />
          </div>
        </section>
      )}

      {/* Delete Survey Confirmation Modal */}
      <DeleteSurveyModal
        isOpen={Boolean(surveyToDelete)}
        onClose={() => setSurveyToDelete(null)}
        survey={surveyToDelete}
      />
    </div>
  );
}

type ResearchTab = 'surveys' | 'analytics' | 'reports';

function GlobalSurveysWorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: ResearchTab =
    tabParam === 'analytics' || tabParam === 'reports' ? tabParam : 'surveys';

  const tabs: {
    id: ResearchTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'surveys', label: 'Surveys', icon: ClipboardList },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'reports', label: 'Reports', icon: FileText },
  ];

  const handleTabChange = (tabId: ResearchTab) => {
    const target = tabId === 'surveys' ? '/surveys' : `/surveys?tab=${tabId}`;
    router.push(target);
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-6">
        {/* Top Segmented 3-Tab Pill Bar: Surveys | Analytics | Reports */}
        <div className="no-print services-reveal-1 flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white/90 backdrop-blur-md border border-[#EADAEF] shadow-sm overflow-x-auto scrollbar-none">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'font-bold bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white shadow-sm'
                      : 'font-semibold text-[#68555E] hover:text-[#5B2360] hover:bg-[#FAF0F9]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === 'surveys' && <SurveysListTab />}
        {activeTab === 'analytics' && <SurveysAnalyticsTab />}
        {activeTab === 'reports' && <SurveysReportsTab />}
      </div>
    </div>
  );
}

export default function GlobalSurveysPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Spinner size="lg" />
          <p className="text-xs font-medium text-stone-500">Loading Research &amp; Surveys...</p>
        </div>
      }
    >
      <GlobalSurveysWorkspaceContent />
    </Suspense>
  );
}
