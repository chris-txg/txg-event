'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  FileText,
  ArrowLeft,
  FolderKanban,
  Search,
  Filter,
  BarChart3,
} from 'lucide-react';
import { useSurveys, useSurvey } from '@/features/surveys/hooks/useSurveys';
import { SurveyStatus } from '@/features/surveys/types/survey.types';
import { SurveyExecutiveReport } from '@/features/surveys/components/SurveyExecutiveReport';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

function ReportsPageContent() {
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

  useEffect(() => {
    setSelectedSurveyId(urlSurveyId);
  }, [urlSurveyId]);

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

  const {
    data: surveysData,
    isLoading: isLoadingSurveys,
    isError: isSurveysError,
    error: surveysError,
  } = useSurveys(queryFilters, {
    staleTime: 30 * 1000,
  });

  const surveysList = surveysData?.results ?? [];
  const totalCount = surveysData?.count ?? 0;
  const totalPages = surveysData?.total_pages ?? 1;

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

  const handleSelectReport = (surveyId: string) => {
    setSelectedSurveyId(surveyId);
    router.push(`/surveys?tab=reports&surveyId=${surveyId}`);
  };

  const handleBackToList = () => {
    setSelectedSurveyId(null);
    router.push('/surveys?tab=reports');
  };

  // -----------------------------------------------------------------
  // VIEW 1: Survey Executive Report Detail View
  // -----------------------------------------------------------------
  if (selectedSurveyId) {
    return (
      <div className="space-y-6 animate-fadeIn text-left">
        {/* Top Actions Bar (Hidden in Print) */}
        <div className="no-print flex items-center justify-between text-xs text-[#68555E]">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 border border-[#EADCE3] text-xs font-bold text-[#762D46] hover:border-[#762D46] hover:bg-[#FAF0F4] transition-colors shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Reports</span>
          </button>

          <Link
            href={`/analytics?surveyId=${selectedSurveyId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 border border-[#EADCE3] text-xs font-semibold text-[#594951] hover:text-[#5B2360] hover:border-[#9C4287] hover:bg-[#FAF0F9] transition-colors shadow-xs"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#762D46]" />
            <span>Open in Analytics</span>
          </Link>
        </div>

        {/* Executive Report Content */}
        {isLoadingSurveyDetail ? (
          <div className="py-24 flex flex-col items-center justify-center space-y-3 bg-white/90 rounded-3xl border border-[#EADCE3]">
            <Spinner size="lg" />
            <p className="text-xs font-medium text-[#68555E]">
              Generating survey executive report...
            </p>
          </div>
        ) : isSurveyDetailError || !selectedSurveyDetail ? (
          <div className="space-y-4 max-w-xl mx-auto py-12">
            <Alert variant="error" title="Failed to Load Survey Report">
              <p>
                {surveyDetailError instanceof Error
                  ? surveyDetailError.message
                  : 'Unable to retrieve survey report.'}
              </p>
            </Alert>
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#762D46] text-white text-xs font-semibold hover:bg-[#5C2337] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Reports</span>
            </button>
          </div>
        ) : (
          <SurveyExecutiveReport survey={selectedSurveyDetail} />
        )}
      </div>
    );
  }

  // -----------------------------------------------------------------
  // VIEW 2: Primary Reports Hub List
  // -----------------------------------------------------------------
  return (
    <div className="space-y-6 text-left">
      {/* 1. Vibrant Analogous Reports Hero Banner */}
      <section className="services-reveal-1 reports-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 sm:py-7 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#E5A93C]/28 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#9C4287]/32 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#D95D52]/30 blur-3xl"
        />

        {/* Subtle Spinning Geometric Ring Motif */}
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
              strokeOpacity="0.28"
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
              <FileText className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Survey Intelligence Hub</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Executive Survey Reports
            </h1>
            <p className="text-xs sm:text-sm text-[#FBE6EC] leading-relaxed">
              Generate presentation-ready visual reports for stakeholders. Each executive report
              includes all KPIs, visual charts, distribution percentages, daily trends, and
              qualitative audience feedback without exposing raw submission records.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/analytics"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#421827] hover:bg-[#FFF5EE] font-bold text-xs sm:text-sm shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5 cursor-pointer border border-white/60"
            >
              <BarChart3 className="w-4 h-4 text-[#762D46]" />
              <span>Live Analytics</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Elevated Reports Table Card */}
      <section className="services-reveal-2 bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] shadow-md overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]" />

        {/* Table Controls Bar */}
        <div className="px-6 py-4 bg-[#FCF8FA] border-b border-[#EFE3EA] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-[#24131A] tracking-tight">
              Available Survey Reports <span className="text-[#9C4287]">({totalCount})</span>
            </h2>
            <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#FEF5E7] text-[#9E6520] border border-[#F1D5AA]">
              Showing <strong className="font-extrabold">{surveysList.length}</strong> of{' '}
              <strong className="font-extrabold">{totalCount}</strong>
            </span>
          </div>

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
                className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-white border border-[#E5D5DF] text-[#24131A] placeholder-[#9B8590] focus:border-[#D95D52] focus:outline-none focus:ring-2 focus:ring-[#D95D52]/20 transition-all"
              />
            </div>

            {/* Status Filter */}
            <div className="inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#D95D52]" />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#30232A] bg-white border border-[#E5D5DF] hover:border-[#D95D52] focus:outline-none focus:ring-2 focus:ring-[#D95D52]/20 cursor-pointer transition-colors"
              >
                <option value="all">All Statuses ({totalCount})</option>
                <option value="published">Published Only</option>
                <option value="closed">Closed Only</option>
              </select>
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

        {/* Loading / Error / Empty States */}
        {isLoadingSurveys ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <Spinner size="lg" />
            <p className="text-xs font-medium text-[#68555E]">Loading available survey reports...</p>
          </div>
        ) : isSurveysError ? (
          <div className="p-6">
            <Alert variant="error" title="Failed to Load Reports">
              <p>{surveysError?.message || 'Could not fetch surveys from server.'}</p>
            </Alert>
          </div>
        ) : totalCount === 0 ? (
          <div className="py-16 text-center space-y-2 p-6">
            <p className="text-sm font-bold text-[#24131A]">No survey reports available.</p>
            <p className="text-xs text-[#7D6A74]">
              {hasActiveFilters
                ? 'Try adjusting or clearing your filters to see more results.'
                : 'Executive reports are available for surveys in Published or Closed status.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#FAF0F4] text-[#762D46] border border-[#E5CCD6] hover:bg-[#F3E2EA] transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#FAF2F7] via-[#FCF6F8] to-[#FFF8EE] border-b border-[#ECE0E7] text-[10px] font-bold uppercase tracking-widest text-[#7E6575]">
                    <th className="py-3.5 pl-6 pr-4">Survey Name</th>
                    <th className="py-3.5 px-4">Project</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-center">Submissions</th>
                    <th className="py-3.5 pl-4 pr-6 text-right">Executive Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E9EF]">
                  {surveysList.map((survey) => (
                    <tr
                      key={survey.id}
                      className="surveys-table-row surveys-reports-row group cursor-pointer"
                      onClick={() => handleSelectReport(survey.id)}
                    >
                      <td className="py-4 pl-6 pr-4 max-w-xs">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectReport(survey.id);
                            }}
                            className="font-bold text-sm text-[#24131A] group-hover:text-[#762D46] transition-colors text-left truncate max-w-xs block cursor-pointer"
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

                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderStatusBadge(survey.status)}
                      </td>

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

                      <td className="py-4 pl-4 pr-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectReport(survey.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#C24A50] hover:opacity-95 rounded-xl shadow-sm hover:shadow-md transition-all cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>View Report</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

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

export function SurveysReportsTab() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Spinner size="lg" />
          <p className="text-xs font-medium text-stone-500">Loading reports hub...</p>
        </div>
      }
    >
      <ReportsPageContent />
    </Suspense>
  );
}
