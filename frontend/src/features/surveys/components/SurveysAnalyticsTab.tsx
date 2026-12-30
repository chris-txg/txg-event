'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  BarChart3,
  Eye,
  ArrowLeft,
  ArrowRight,
  FolderKanban,
  Calendar,
  Globe,
  Lock,
  Search,
  Filter,
} from 'lucide-react';
import { useSurveys, useSurvey } from '@/features/surveys/hooks/useSurveys';
import { SurveyStatus, SurveyVisibility } from '@/features/surveys/types/survey.types';
import { SurveyAnalyticsSection } from '@/features/surveys/components/SurveyAnalyticsSection';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { APP_ROUTES } from '@/config/endpoints';

function AnalyticsDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlSurveyId = searchParams.get('surveyId');

  const [selectedSurveyId, setSelectedSurveyId] = useState<string | null>(urlSurveyId);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Keep state synced with URL parameter
  useEffect(() => {
    setSelectedSurveyId(urlSurveyId);
  }, [urlSurveyId]);

  // Construct query filters: only published and closed surveys are eligible for analytics
  const queryFilters = useMemo(
    () => ({
      status: statusFilter === 'all' ? 'published,closed' : statusFilter,
      from_date: fromDate || undefined,
      to_date: toDate || undefined,
      search: searchTerm.trim() || undefined,
      page: currentPage,
      page_size: pageSize,
    }),
    [statusFilter, fromDate, toDate, searchTerm, currentPage, pageSize]
  );

  // 1. Fetch user surveys with 30s TanStack client cache
  const {
    data: surveysData,
    isLoading: isLoadingSurveys,
    isError: isSurveysError,
    error: surveysError,
  } = useSurveys(queryFilters, {
    staleTime: 30 * 1000, // 30s cache retention for instant back-navigation between page sizes
  });

  const surveysList = surveysData?.results ?? [];
  const totalCount = surveysData?.count ?? 0;
  const totalPages = surveysData?.total_pages ?? 1;

  // 2. Fetch full detail of the selected survey (only when one is selected)
  const {
    data: selectedSurveyDetail,
    isLoading: isLoadingSurveyDetail,
    isError: isSurveyDetailError,
    error: surveyDetailError,
  } = useSurvey(selectedSurveyId || '');

  const hasActiveFilters = Boolean(searchTerm || statusFilter !== 'all' || fromDate || toDate);

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
    setCurrentPage(1);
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
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF5E7] text-[#9E6520] border border-[#F1D5AA]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
            {status}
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
    if (!start && !end) return 'No schedule window';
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

  const handleSelectSurvey = (surveyId: string) => {
    setSelectedSurveyId(surveyId);
    router.push(`/surveys?tab=analytics&surveyId=${surveyId}`);
  };

  const handleBackToList = () => {
    setSelectedSurveyId(null);
    router.push('/surveys?tab=analytics');
  };

  // -----------------------------------------------------------------
  // VIEW 1: Survey Analytics Detail View (Drill-down)
  // -----------------------------------------------------------------
  if (selectedSurveyId) {
    return (
      <div className="space-y-6 animate-fadeIn text-left">
        {/* Top Actions Bar */}
        <div className="flex items-center justify-start text-xs text-[#68555E]">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 border border-[#EADCE3] text-xs font-bold text-[#762D46] hover:border-[#762D46] hover:bg-[#FAF0F4] transition-colors shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Survey List</span>
          </button>
        </div>

        {/* Survey Analytics Content */}
        {isLoadingSurveyDetail ? (
          <div className="py-24 flex flex-col items-center justify-center space-y-3 bg-white/90 rounded-3xl border border-[#EADCE3]">
            <Spinner size="lg" />
            <p className="text-xs font-medium text-[#68555E]">
              Loading live survey responses and analytics...
            </p>
          </div>
        ) : isSurveyDetailError || !selectedSurveyDetail ? (
          <div className="space-y-4 max-w-xl mx-auto py-12">
            <Alert variant="error" title="Failed to Load Survey Analytics">
              <p>
                {surveyDetailError instanceof Error
                  ? surveyDetailError.message
                  : 'Unable to retrieve this survey.'}
              </p>
            </Alert>
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] text-white text-xs font-semibold hover:bg-[#5C2337] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Analytics List</span>
            </button>
          </div>
        ) : (
          <SurveyAnalyticsSection survey={selectedSurveyDetail} />
        )}
      </div>
    );
  }

  // -----------------------------------------------------------------
  // VIEW 2: Primary Analytics Surveys Table List
  // -----------------------------------------------------------------
  return (
    <div className="space-y-6 text-left">
      {/* 1. Vibrant Analogous Analytics Hero Banner */}
      <section className="services-reveal-1 analytics-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 sm:py-7 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#1E8E73]/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#9C4287]/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#E5A93C]/22 blur-3xl"
        />

        {/* Subtle Spinning Geometric Analytics Ring Motif */}
        <svg
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute right-56 top-1/2 -translate-y-1/2 w-36 h-36"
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
            <circle cx="182" cy="100" r="4" fill="#E5A93C" fillOpacity="0.65" />
          </g>
          <g className="partner-orbit-ccw">
            <circle
              cx="100"
              cy="100"
              r="52"
              stroke="#BCE8DC"
              strokeOpacity="0.26"
              strokeWidth="1.1"
              strokeDasharray="24 10 8 10"
            />
            <circle cx="100" cy="48" r="3" fill="#BCE8DC" fillOpacity="0.65" />
          </g>
          <rect x="76" y="102" width="10" height="24" rx="3" fill="#BCE8DC" fillOpacity="0.32" />
          <rect x="95" y="84" width="10" height="42" rx="3" fill="#E5A93C" fillOpacity="0.38" />
          <rect x="114" y="92" width="10" height="34" rx="3" fill="#F8D2DB" fillOpacity="0.32" />
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
              <BarChart3 className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Audience Analytics Dashboard</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Research &amp; Survey Analytics
            </h1>
            <p className="text-xs sm:text-sm text-[#FBE6EC] leading-relaxed">
              Inspect participant feedback, analyze question response distributions, track response
              timelines, and export submission records across all published and closed surveys.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href={APP_ROUTES.SURVEYS}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#421827] hover:bg-[#FFF5EE] font-bold text-xs sm:text-sm shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5 cursor-pointer border border-white/60"
            >
              <span>Manage Surveys</span>
              <ArrowRight className="w-4 h-4 text-[#762D46]" />
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Elevated Analytics Table Card */}
      <section className="services-reveal-2 bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] shadow-md overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#1E8E73]" />

        {/* Table Controls Bar */}
        <div className="px-6 py-4 bg-[#FCF8FA] border-b border-[#EFE3EA] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-[#24131A] tracking-tight">
              Surveys with Active Analytics
            </h2>
            <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F8EFF5] text-[#5B2360] border border-[#E6D1E8]">
              Showing <strong className="font-extrabold">{surveysList.length}</strong> of{' '}
              <strong className="font-extrabold">{totalCount}</strong>
            </span>
          </div>

          {/* Single Horizontal Filter Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#9A7E8B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search survey title or project..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-white border border-[#E5D5DF] text-[#24131A] placeholder-[#9B8590] focus:border-[#9C4287] focus:outline-none focus:ring-2 focus:ring-[#9C4287]/20 transition-all"
              />
            </div>

            {/* Status Filter */}
            <div className="inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#9C4287]" />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#30232A] bg-white border border-[#E5D5DF] hover:border-[#9C4287] focus:outline-none focus:ring-2 focus:ring-[#9C4287]/20 cursor-pointer transition-colors"
              >
                <option value="all">All Statuses ({totalCount})</option>
                <option value="published">Published Only</option>
                <option value="closed">Closed Only</option>
              </select>
            </div>

            {/* From Date Filter */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs text-[#68555E] transition-colors ${
                fromDate && toDate && toDate < fromDate
                  ? 'border-rose-400 bg-rose-50/40'
                  : 'border-[#E5D5DF] bg-white'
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
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs text-[#30232A] focus:outline-none cursor-pointer"
              />
            </div>

            {/* To Date Filter */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs text-[#68555E] transition-colors ${
                fromDate && toDate && toDate < fromDate
                  ? 'border-rose-400 bg-rose-50/40'
                  : 'border-[#E5D5DF] bg-white'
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
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs text-[#30232A] focus:outline-none cursor-pointer"
              />
            </div>

            {/* Reset Filters */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Loading State */}
        {isLoadingSurveys ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <Spinner size="lg" />
            <p className="text-xs font-medium text-[#68555E]">Loading active surveys...</p>
          </div>
        ) : isSurveysError ? (
          <div className="p-6">
            <Alert variant="error" title="Failed to Load Surveys">
              <p>{surveysError?.message || 'Could not fetch surveys from server.'}</p>
            </Alert>
          </div>
        ) : totalCount === 0 ? (
          /* Empty Filter / Search Result */
          <div className="py-16 text-center space-y-2 p-6">
            <p className="text-sm font-bold text-[#24131A]">
              No published or closed surveys found.
            </p>
            <p className="text-xs text-[#7D6A74]">
              {hasActiveFilters
                ? 'Try adjusting or clearing your filters to see more results.'
                : 'Response analytics require surveys in Published or Closed status.'}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#FAF0F4] text-[#762D46] border border-[#E5CCD6] hover:bg-[#F3E2EA] transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <div className="pt-2">
                <Link
                  href={APP_ROUTES.SURVEYS}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white text-xs font-bold hover:opacity-95 transition-all"
                >
                  <span>Go to Surveys to Publish</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#FAF2F7] via-[#FCF6F8] to-[#F2FBF8] border-b border-[#ECE0E7] text-[10px] font-bold uppercase tracking-widest text-[#7E6575]">
                    <th className="py-3.5 pl-6 pr-4">Survey</th>
                    <th className="py-3.5 px-4">Project</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Visibility</th>
                    <th className="py-3.5 px-4 text-center">Responses</th>
                    <th className="py-3.5 px-4">Schedule</th>
                    <th className="py-3.5 pl-4 pr-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E9EF]">
                  {surveysList.map((survey) => (
                    <tr
                      key={survey.id}
                      className="surveys-table-row surveys-analytics-row group cursor-pointer"
                      onClick={() => handleSelectSurvey(survey.id)}
                    >
                      {/* Survey Title & Description */}
                      <td className="py-4 pl-6 pr-4 max-w-xs">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectSurvey(survey.id);
                            }}
                            className="font-bold text-sm text-[#24131A] group-hover:text-[#5B2360] transition-colors text-left truncate max-w-xs block cursor-pointer"
                          >
                            {survey.title}
                          </button>
                          {survey.description && (
                            <p className="text-[#7D6A74] line-clamp-1 text-xs">
                              {survey.description}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Associated Project */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {survey.project_name ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF0F4] text-[#762D46] border border-[#E8D2DC] text-xs font-semibold">
                            <FolderKanban className="w-3.5 h-3.5 text-[#A84A63]" />
                            <span className="truncate max-w-[160px]">{survey.project_name}</span>
                          </span>
                        ) : (
                          <span className="text-[#9C8894] italic text-xs">Standalone</span>
                        )}
                      </td>

                      {/* Status Badge */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderStatusBadge(survey.status)}
                      </td>

                      {/* Visibility Badge */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderVisibilityBadge(survey.visibility)}
                      </td>

                      {/* Recorded Responses Count */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {(survey.response_count ?? 0) > 0 ? (
                          <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9] text-xs font-extrabold tabular-nums">
                            {survey.response_count}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-[#A4939C] tabular-nums">
                            0
                          </span>
                        )}
                      </td>

                      {/* Schedule Dates */}
                      <td className="py-4 px-4 whitespace-nowrap text-xs text-[#68555E]">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#A87594]" />
                          <span>{formatDateRange(survey.start_date, survey.end_date)}</span>
                        </div>
                      </td>

                      {/* Action Column: View Icon */}
                      <td className="py-4 pl-4 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectSurvey(survey.id);
                            }}
                            className="w-8 h-8 rounded-xl text-[#5B2360] bg-[#F6ECFA] hover:bg-gradient-to-r hover:from-[#5B2360] hover:to-[#1E8E73] hover:text-white border border-[#E2C5EB] inline-flex items-center justify-center transition-all cursor-pointer"
                            title="View Analytics"
                          >
                            <Eye className="w-4 h-4" />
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
                currentPage={currentPage}
                totalPages={totalPages}
                totalCount={totalCount}
                pageSize={pageSize}
                pageSizeOptions={[5, 10, 20, 50]}
                onPageChange={(p) => setCurrentPage(p)}
                onPageSizeChange={(s) => {
                  setPageSize(s);
                  setCurrentPage(1);
                }}
                isLoading={isLoadingSurveys}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export function SurveysAnalyticsTab() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Spinner size="lg" />
          <p className="text-xs font-medium text-stone-500">Loading analytics dashboard...</p>
        </div>
      }
    >
      <AnalyticsDashboardContent />
    </Suspense>
  );
}
