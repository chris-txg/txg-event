'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { APP_ROUTES } from '@/config/endpoints';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { ProjectStatus } from '@/features/projects/types/project.types';
import {
  FolderKanban,
  Plus,
  Search,
  Calendar,
  MapPin,
  Clock,
  AlertCircle,
  Filter,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Lock,
} from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/authentication/context/AuthContext';

interface StatusCardTheme {
  topBar: string;
  cardBg: string;
  glow: string;
  shadow: string;
  watermark: string;
  titleHover: string;
  categoryPill: string;
  iconColor: string;
  divider: string;
  ctaText: string;
  ctaArrow: string;
}

function getStatusCardTheme(status: ProjectStatus): StatusCardTheme {
  if (status === 'completed') {
    return {
      topBar: 'bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#5CC2A8]',
      cardBg:
        'bg-gradient-to-b from-white via-white to-[#F4FBF8] border-[#CFECE4] hover:border-[#1E8E73]',
      glow: 'rgba(30, 142, 115, 0.13)',
      shadow: 'rgba(23, 114, 92, 0.20)',
      watermark: 'text-[#1E8E73]',
      titleHover: 'group-hover:text-[#156954]',
      categoryPill: 'bg-[#EEF8F5] text-[#17725C] border-[#C5E8DE]',
      iconColor: 'text-[#1E8E73]',
      divider: 'border-[#E0F2EC]',
      ctaText: 'text-[#17725C] group-hover:text-[#105343]',
      ctaArrow:
        'bg-[#E9F7F3] text-[#17725C] group-hover:bg-gradient-to-r group-hover:from-[#136954] group-hover:to-[#1E8E73] group-hover:text-white',
    };
  }
  if (status === 'draft') {
    return {
      topBar: 'bg-gradient-to-r from-[#B87324] via-[#E5A93C] to-[#F3CA7A]',
      cardBg:
        'bg-gradient-to-b from-white via-white to-[#FFFBF2] border-[#F1DEC0] hover:border-[#D99B38]',
      glow: 'rgba(229, 169, 60, 0.14)',
      shadow: 'rgba(184, 115, 36, 0.20)',
      watermark: 'text-[#C88A1E]',
      titleHover: 'group-hover:text-[#9E6520]',
      categoryPill: 'bg-[#FEF5E7] text-[#9E6520] border-[#F1D5AA]',
      iconColor: 'text-[#B87324]',
      divider: 'border-[#F4E6CE]',
      ctaText: 'text-[#9E6520] group-hover:text-[#7D4F16]',
      ctaArrow:
        'bg-[#FEF5E7] text-[#9E6520] group-hover:bg-gradient-to-r group-hover:from-[#B87324] group-hover:to-[#E5A93C] group-hover:text-white',
    };
  }
  if (status === 'closed') {
    return {
      topBar: 'bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D46FA6]',
      cardBg:
        'bg-gradient-to-b from-white via-white to-[#FCF8FD] border-[#EADAEF] hover:border-[#9C4287]',
      glow: 'rgba(156, 66, 135, 0.13)',
      shadow: 'rgba(91, 35, 96, 0.20)',
      watermark: 'text-[#9C4287]',
      titleHover: 'group-hover:text-[#5B2360]',
      categoryPill: 'bg-[#F6ECFA] text-[#73326B] border-[#E0C2E9]',
      iconColor: 'text-[#9C4287]',
      divider: 'border-[#F1E6F5]',
      ctaText: 'text-[#6F2D76] group-hover:text-[#5B2360]',
      ctaArrow:
        'bg-[#F4E6F8] text-[#6F2D76] group-hover:bg-gradient-to-r group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white',
    };
  }
  if (status === 'cancelled') {
    return {
      topBar: 'bg-gradient-to-r from-[#9F1239] via-[#E11D48] to-[#FB7185]',
      cardBg:
        'bg-gradient-to-b from-white via-white to-[#FFF5F7] border-[#F6D5DC] hover:border-[#E11D48]',
      glow: 'rgba(225, 29, 72, 0.10)',
      shadow: 'rgba(159, 18, 57, 0.16)',
      watermark: 'text-[#E11D48]',
      titleHover: 'group-hover:text-[#9F1239]',
      categoryPill: 'bg-rose-50 text-rose-700 border-rose-200',
      iconColor: 'text-rose-600',
      divider: 'border-rose-100',
      ctaText: 'text-rose-700 group-hover:text-rose-900',
      ctaArrow: 'bg-rose-50 text-rose-700 group-hover:bg-rose-600 group-hover:text-white',
    };
  }
  // created (Open)
  return {
    topBar: 'bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]',
    cardBg:
      'bg-gradient-to-b from-white via-white to-[#FFF9F6] border-[#EED9D6] hover:border-[#D95D52]',
    glow: 'rgba(217, 93, 82, 0.14)',
    shadow: 'rgba(184, 62, 53, 0.22)',
    watermark: 'text-[#D95D52]',
    titleHover: 'group-hover:text-[#762D46]',
    categoryPill: 'bg-[#FAF0F4] text-[#762D46] border-[#E8CED8]',
    iconColor: 'text-[#C2453B]',
    divider: 'border-[#F5E6E4]',
    ctaText: 'text-[#762D46] group-hover:text-[#542037]',
    ctaArrow:
      'bg-[#FAF0F4] text-[#762D46] group-hover:bg-gradient-to-r group-hover:from-[#762D46] group-hover:to-[#D95D52] group-hover:text-white',
  };
}

export default function ProjectsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();

  if (user?.user_type === 'EVENT_MANAGER') redirect(APP_ROUTES.VENDOR_PROJECTS);

  const canCreateEvent = !isAuthLoading && user?.user_type !== 'VENDOR';
  return <ProjectList canCreateEvent={canCreateEvent} />;
}

function ProjectList({ canCreateEvent }: { canCreateEvent: boolean }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const {
    data: response,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      'projects',
      { page, status: statusFilter === 'all' ? undefined : statusFilter, search: searchTerm },
    ],
    queryFn: async () => {
      const res = await projectClientService.getProjects({
        page,
        page_size: 12,
        status: statusFilter === 'all' ? undefined : statusFilter,
        search: searchTerm ? searchTerm.trim() : undefined,
      });

      if (!res.ok) {
        throw new Error(
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to fetch projects'
        );
      }
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const projects = response?.results || [];
  const totalCount = response?.count || 0;
  const totalPages = response?.total_pages || 1;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    refetch();
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const getStatusBadge = (status: ProjectStatus) => {
    if (status === 'draft') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF5E7] text-[#9E6520] border border-[#F1D5AA]">
          <Clock className="w-3 h-3 text-[#C88A1E]" />
          Draft
        </span>
      );
    }
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
          <CheckCircle2 className="w-3 h-3 text-[#1E8E73]" />
          Completed
        </span>
      );
    }
    if (status === 'closed') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F6ECFA] text-[#73326B] border border-[#E0C2E9]">
          <Lock className="w-3 h-3 text-[#9C4287]" />
          Closed
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3 text-rose-600" />
          Cancelled
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FFF2EE] text-[#B83E35] border border-[#F5C7BC]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#D95D52] animate-pulse" />
        Created
      </span>
    );
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-6 text-left">
        {/* 1. Vibrant Analogous Hero Banner */}
        <section className="services-reveal-1 projects-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 sm:py-7 text-white shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#E5A93C]/24 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#1E8E73]/30 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#D95D52]/28 blur-3xl"
          />

          {/* Decorative Spinning Champagne Gold Geometric Rings */}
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
              <circle cx="155" cy="48" r="4.5" fill="#E5A93C" fillOpacity="0.65" />
            </g>
            <g className="partner-orbit-ccw">
              <circle
                cx="100"
                cy="100"
                r="52"
                stroke="#BCE8DC"
                strokeOpacity="0.24"
                strokeWidth="1.1"
                strokeDasharray="24 10 8 10"
              />
              <circle cx="100" cy="48" r="3" fill="#BCE8DC" fillOpacity="0.65" />
            </g>
          </svg>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
                <FolderKanban className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span>Event Portfolio</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Events
              </h1>
              <p className="text-xs sm:text-sm text-[#FBE6EC] leading-relaxed">
                Manage your event initiatives, drafts, surveys, and vendor bookings.
              </p>
            </div>

            {canCreateEvent && (
              <div className="shrink-0">
                <Link
                  href="/projects/new"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#421827] hover:bg-[#FFF5EE] font-bold text-xs sm:text-sm shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5 cursor-pointer border border-white/60"
                >
                  <Plus className="w-4 h-4 text-[#762D46]" />
                  <span>Create New Event</span>
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* 2. Polished Frosted Search & Status Bar */}
        <section className="services-reveal-2 bg-white/92 backdrop-blur-md rounded-2xl border border-[#EADCE3] px-4 py-3.5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 w-full md:flex-1 md:max-w-lg"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#9A7E8B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                maxLength={100}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search projects by name, city, or category..."
                className="w-full pl-10 pr-3.5 py-2 rounded-xl text-xs sm:text-sm bg-[#FAF4F7] border border-[#E5D5DF] text-[#24131A] placeholder-[#9B8590] focus:bg-white focus:border-[#762D46] focus:outline-none focus:ring-2 focus:ring-[#762D46]/20 transition-all"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#B84752] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer shrink-0"
            >
              Search
            </button>
          </form>

          <div className="flex items-center gap-2.5 w-full md:w-auto justify-end shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#762D46]">
              <Filter className="w-3.5 h-3.5 text-[#9C4287]" />
              <span>Status:</span>
            </span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#24131A] bg-[#FAF4F7] border border-[#E5D5DF] hover:border-[#762D46] focus:outline-none focus:ring-2 focus:ring-[#762D46]/20 cursor-pointer transition-colors"
            >
              <option value="all">All Projects</option>
              <option value="created">Created (Open)</option>
              <option value="draft">Draft</option>
              <option value="closed">Closed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </section>

        {/* 3. Main Content Area */}
        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] shadow-sm">
            <Spinner size="lg" />
            <p className="text-sm font-medium text-[#68555E] mt-3">Loading projects...</p>
          </div>
        ) : isError ? (
          <div className="bg-rose-50/95 backdrop-blur-sm border border-rose-200 rounded-3xl p-8 text-center shadow-sm">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-2" />
            <h3 className="text-base font-bold text-rose-900">Failed to load projects</h3>
            <p className="text-xs text-rose-700 mt-1 max-w-md mx-auto">
              {error instanceof Error ? error.message : 'An unexpected error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-4 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
            >
              Try Again
            </button>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-white/95 backdrop-blur-sm rounded-3xl border border-[#EADCE3] p-12 text-center max-w-xl mx-auto shadow-md">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FAF0F4] to-[#EED5DF] text-[#762D46] ring-1 ring-[#E4C2CF] mx-auto flex items-center justify-center mb-4">
              <FolderKanban className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-extrabold text-[#24131A] mb-1">
              {searchTerm || statusFilter !== 'all'
                ? 'No matching projects'
                : 'No projects created yet'}
            </h3>
            <p className="text-sm text-[#68555E] mb-6">
              {searchTerm || statusFilter !== 'all'
                ? 'Try adjusting your search criteria or clear the filters to see more projects.'
                : canCreateEvent
                  ? 'Start by creating your first event.'
                  : 'Your existing events will appear here.'}
            </p>
            {searchTerm || statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                  setPage(1);
                }}
                className="px-4 py-2 text-xs font-bold bg-[#FAF0F4] hover:bg-[#F3E2EA] text-[#762D46] border border-[#E5CCD6] rounded-xl cursor-pointer transition-colors"
              >
                Clear Filters
              </button>
            ) : (
              canCreateEvent && (
                <Link
                  href="/projects/new"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#B84752] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Your First Project</span>
                </Link>
              )
            )}
          </div>
        ) : (
          <>
            <section className="services-reveal-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {projects.map((project) => {
                const t = getStatusCardTheme(project.status);
                const locationText = [project.event_city, project.event_country]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <Link
                    key={project.id}
                    href={`/projects/${project.id}`}
                    onMouseMove={handleCardMouseMove}
                    style={
                      {
                        '--glow-color': t.glow,
                        '--shadow-color': t.shadow,
                      } as React.CSSProperties
                    }
                    className={`services-active-card group rounded-3xl border shadow-sm flex flex-col justify-between ${t.cardBg}`}
                  >
                    {/* Status-Coded Top Accent Bar */}
                    <div className={`h-1.5 w-full ${t.topBar}`} />

                    {/* Subtle Corner Watermark */}
                    <Calendar
                      aria-hidden="true"
                      strokeWidth={1.3}
                      className={`services-card-watermark pointer-events-none absolute -right-5 -bottom-4 w-28 h-28 opacity-[0.055] ${t.watermark}`}
                    />

                    <div className="relative p-6 flex-1 flex flex-col justify-between">
                      <div className="space-y-4">
                        {/* Top Row: Segment & Status */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8C7582] truncate">
                            {project.event_segment || 'General Event'}
                          </span>
                          {getStatusBadge(project.status)}
                        </div>

                        {/* Event Title + Category Pill */}
                        <div>
                          <h3
                            className={`text-lg font-extrabold text-[#24131A] tracking-tight transition-colors line-clamp-1 ${t.titleHover}`}
                          >
                            {project.project_name}
                          </h3>
                          <div className="mt-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold max-w-full ${t.categoryPill}`}
                            >
                              <FolderKanban className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {project.event_category || 'Uncategorized'}
                              </span>
                            </span>
                          </div>
                        </div>

                        {/* Location & Proposed Date */}
                        <div className="space-y-2 pt-1 text-xs text-[#68555E]">
                          {locationText && (
                            <div className="flex items-center gap-2">
                              <MapPin className={`w-3.5 h-3.5 shrink-0 ${t.iconColor}`} />
                              <span className="truncate">{locationText}</span>
                            </div>
                          )}

                          {project.proposed_date && (
                            <div className="flex items-center gap-2">
                              <Calendar className={`w-3.5 h-3.5 shrink-0 ${t.iconColor}`} />
                              <span>
                                Proposed:{' '}
                                <strong className="font-semibold text-[#30232A]">
                                  {project.proposed_date}
                                </strong>
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer */}
                      <div
                        className={`mt-6 pt-4 border-t flex items-center justify-between ${t.divider}`}
                      >
                        <span className={`text-xs sm:text-sm font-bold transition-colors ${t.ctaText}`}>
                          Open Workspace
                        </span>
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${t.ctaArrow}`}
                        >
                          <ArrowRight className="w-4 h-4 transform group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </section>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="bg-white/90 backdrop-blur-sm rounded-2xl border border-[#EADCE3] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <p className="text-xs text-[#68555E]">
                  Showing page <span className="font-bold text-[#24131A]">{page}</span> of{' '}
                  <span className="font-bold text-[#24131A]">{totalPages}</span> ({totalCount}{' '}
                  total)
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-[#E5D5DF] text-[#30232A] rounded-xl disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-[#E5D5DF] text-[#30232A] rounded-xl disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
