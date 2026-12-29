'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, MessageSquareQuote, CheckCircle2 } from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

export interface VendorReviewsSectionProps {
  vendorId: string;
}

const REVIEWER_AVATAR_GRADIENTS = [
  'from-[#5B2360] to-[#9C4287]',
  'from-[#762D46] to-[#D95D52]',
  'from-[#136954] to-[#1E8E73]',
  'from-[#B83E52] to-[#E5A93C]',
  'from-[#5B2360] to-[#762D46]',
];

const HIGHLIGHT_TAG_STYLES: Record<string, string> = {
  'Flexible & Helpful': 'bg-[#F6ECFA] text-[#6E2C66] border-[#E2C5EB]',
  'Great Communication': 'bg-[#FDEEE9] text-[#B83E35] border-[#F5CBBF]',
  'On Time': 'bg-[#E9F7F3] text-[#17725C] border-[#BFE6DC]',
  'Quality Work': 'bg-[#FEF5E7] text-[#9E6520] border-[#F1D5AA]',
  'Professional Team': 'bg-[#FAF0F4] text-[#762D46] border-[#E7CED8]',
  'Great Value': 'bg-[#FEF6E6] text-[#8F5910] border-[#F2D59B]',
};

function getReviewerInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'VH';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getReviewerGradient(seed?: string | null): string {
  const str = seed || '';
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % REVIEWER_AVATAR_GRADIENTS.length;
  }
  return REVIEWER_AVATAR_GRADIENTS[Math.abs(hash) % REVIEWER_AVATAR_GRADIENTS.length];
}

export function VendorReviewsSection({ vendorId }: VendorReviewsSectionProps) {
  const [page, setPage] = useState(1);
  const [activeHighlight, setActiveHighlight] = useState<string>('ALL');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['vendor-reviews', vendorId, page],
    queryFn: async () => {
      const res = await vendorClientService.getVendorReviews(vendorId, page, 10);
      if (!res.ok || !res.data) throw new Error('Unable to load reviews');
      return res.data;
    },
    enabled: Boolean(vendorId),
  });

  if (isLoading) {
    return (
      <div className="vendor-elevated-surface rounded-3xl p-8 flex items-center justify-center gap-2 text-xs text-[#75666D]">
        <Spinner size="sm" />
        <span>Loading verified reviews...</span>
      </div>
    );
  }

  if (isError || !data) {
    return null;
  }

  const hasReviews = data.rating_count > 0 && data.average_rating !== null;
  const filteredReviews =
    activeHighlight === 'ALL'
      ? data.results
      : data.results.filter((rev) => rev.tags.includes(activeHighlight));

  return (
    <section
      aria-labelledby="vendor-reviews-heading"
      className="services-reveal-2 vendor-elevated-surface rounded-3xl overflow-hidden text-left"
    >
      {/* Header */}
      <div className="px-6 sm:px-8 py-6 border-b border-[#F2E7EC] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="vendor-reviews-heading"
            className="text-lg font-extrabold text-[#24131A] tracking-tight"
          >
            Verified Host Reviews
          </h2>
          <p className="text-xs text-[#7D6A74] mt-0.5">
            Ratings from event hosts who completed confirmed bookings
          </p>
        </div>
        {hasReviews && (
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8]">
            {data.rating_count} verified {data.rating_count === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      {!hasReviews ? (
        <div className="px-6 sm:px-8 py-10 text-center space-y-2 bg-[#FDFBFC]">
          <div className="w-11 h-11 rounded-2xl bg-[#FAF0F4] border border-[#E7CED8] text-[#9C4287] flex items-center justify-center mx-auto">
            <MessageSquareQuote className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-[#24131A]">No reviews yet</p>
          <p className="text-xs text-[#75666D] max-w-sm mx-auto">
            Reviews appear here after event hosts complete an engagement with this partner.
          </p>
        </div>
      ) : (
        <>
          {/* Open Airy Rating Breakdown (No nested box-inside-box clutter) */}
          <div className="px-6 sm:px-8 py-6 border-b border-[#F2E7EC] grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-gradient-to-r from-[#FFFDFB] via-white to-[#FCF8FA]">
            {/* Big Hero Score */}
            <div className="md:col-span-4 flex items-center gap-4 md:border-r md:border-[#EFE3EA] md:pr-6">
              <div className="text-5xl font-extrabold tracking-tighter text-[#24131A] tabular-nums leading-none">
                {data.average_rating!.toFixed(1)}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-4 h-4 ${
                        star <= Math.round(data.average_rating!)
                          ? 'fill-[#E5A93C] text-[#E5A93C]'
                          : 'text-[#DFD0D7]'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs font-semibold text-[#594951]">Out of 5.0</p>
                <p className="text-[11px] text-[#8C7882]">
                  Based on {data.rating_count} verified{' '}
                  {data.rating_count === 1 ? 'event' : 'events'}
                </p>
              </div>
            </div>

            {/* Sleek Animated Gradient Distribution Bars */}
            <div className="md:col-span-8 space-y-2 text-xs">
              {(['5', '4', '3', '2', '1'] as const).map((starKey, idx) => {
                const count = data.distribution[starKey] ?? 0;
                const pct =
                  data.rating_count > 0 ? Math.round((count / data.rating_count) * 100) : 0;
                const isActiveRow = count > 0;
                return (
                  <div key={starKey} className="flex items-center gap-3">
                    <span
                      className={`w-8 flex items-center gap-0.5 shrink-0 ${
                        isActiveRow ? 'font-bold text-[#30232A]' : 'font-medium text-[#9A858F]'
                      }`}
                    >
                      {starKey}
                      <Star
                        className={`w-3 h-3 ${
                          isActiveRow
                            ? 'fill-[#E5A93C] text-[#E5A93C]'
                            : 'fill-[#E5A93C]/35 text-[#E5A93C]/35'
                        }`}
                      />
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-[#F3E9EE] overflow-hidden">
                      {pct > 0 && (
                        <div
                          className="vendor-bar-fill h-full rounded-full bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]"
                          style={{
                            width: `${pct}%`,
                            animationDelay: `${idx * 65}ms`,
                          }}
                        />
                      )}
                    </div>
                    <span
                      className={`w-14 text-right text-[11px] tabular-nums shrink-0 ${
                        isActiveRow ? 'font-bold text-[#594951]' : 'text-[#A8969F]'
                      }`}
                    >
                      {isActiveRow ? `${pct}% · ${count}` : '0'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Clickable Highlight Filter Bar */}
          {data.top_tags.length > 0 && (
            <div className="px-6 sm:px-8 py-4 border-b border-[#F2E7EC] bg-[#FCF8FA] flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8C7582] mr-1">
                Filter by highlight:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveHighlight('ALL')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                    activeHighlight === 'ALL'
                      ? 'bg-[#762D46] text-white border-[#762D46] shadow-xs'
                      : 'bg-white text-[#594951] border-[#E4D5DD] hover:border-[#762D46] hover:text-[#762D46]'
                  }`}
                >
                  All Reviews{' '}
                  <span
                    className={
                      activeHighlight === 'ALL' ? 'text-[#F8D2DF]' : 'text-[#9A858F]'
                    }
                  >
                    ({data.rating_count})
                  </span>
                </button>
                {data.top_tags.map((item) => {
                  const isSelected = activeHighlight === item.tag;
                  return (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() =>
                        setActiveHighlight((prev) => (prev === item.tag ? 'ALL' : item.tag))
                      }
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#762D46] text-white border-[#762D46] shadow-xs'
                          : 'bg-white text-[#594951] border-[#E4D5DD] hover:border-[#762D46] hover:text-[#762D46]'
                      }`}
                    >
                      {item.tag}{' '}
                      <span className={isSelected ? 'text-[#F8D2DF]' : 'text-[#9A858F]'}>
                        ({item.count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clean Divided Editorial Reviews Feed */}
          {filteredReviews.length === 0 ? (
            <div className="px-6 sm:px-8 py-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#24131A]">
                No reviews on this page mention &ldquo;{activeHighlight}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setActiveHighlight('ALL')}
                className="text-xs font-bold text-[#762D46] hover:underline cursor-pointer"
              >
                Show all reviews
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F2E7EC]">
              {filteredReviews.map((rev) => (
                <article
                  key={rev.id}
                  className="vendor-review-item px-6 sm:px-8 py-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <span
                        className={`w-10 h-10 rounded-xl bg-gradient-to-br ${getReviewerGradient(
                          rev.id || rev.reviewer_name
                        )} text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs mt-0.5`}
                      >
                        {getReviewerInitials(rev.reviewer_name)}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-[#24131A]">
                            {rev.reviewer_name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
                            <CheckCircle2 className="w-3 h-3" />
                            Verified Host
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#7D6A74]">
                          <span className="inline-flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= rev.rating
                                    ? 'fill-[#E5A93C] text-[#E5A93C]'
                                    : 'text-[#DFD0D7]'
                                }`}
                              />
                            ))}
                          </span>
                          {rev.service_type && (
                            <>
                              <span className="text-[#D2C1CA]">•</span>
                              <span>{rev.service_type}</span>
                            </>
                          )}
                          {rev.event_category && (
                            <>
                              <span className="text-[#D2C1CA]">•</span>
                              <span className="font-medium text-[#594951]">
                                {rev.event_category}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#8C7882]">
                      {new Date(rev.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>

                  {(rev.tags.length > 0 || rev.comment) && (
                    <div className="pl-0 sm:pl-14 space-y-2.5">
                      {rev.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {rev.tags.map((tag) => (
                            <span
                              key={tag}
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                HIGHLIGHT_TAG_STYLES[tag] ||
                                'bg-[#FAF0F4] text-[#762D46] border-[#E7CED8]'
                              }`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {rev.comment && (
                        <blockquote className="text-sm text-[#30232A] leading-relaxed pl-3.5 border-l-2 border-[#C44E4B] py-0.5 whitespace-pre-line">
                          &ldquo;{rev.comment}&rdquo;
                        </blockquote>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {data.total_pages > 1 && (
            <div className="px-6 sm:px-8 py-4 border-t border-[#F2E7EC] bg-[#FCF8FA] flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setActiveHighlight('ALL');
                  setPage((p) => Math.max(1, p - 1));
                }}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-[#75666D]">
                Page {data.current_page} of {data.total_pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= data.total_pages}
                onClick={() => {
                  setActiveHighlight('ALL');
                  setPage((p) => Math.min(data.total_pages, p + 1));
                }}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
