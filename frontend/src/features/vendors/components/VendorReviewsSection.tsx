'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, MessageSquareQuote, Tag, CheckCircle2 } from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

export interface VendorReviewsSectionProps {
  vendorId: string;
}

export function VendorReviewsSection({ vendorId }: VendorReviewsSectionProps) {
  const [page, setPage] = useState(1);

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
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 flex items-center justify-center gap-2 text-xs text-[#75666D]">
        <Spinner size="sm" />
        <span>Loading verified reviews...</span>
      </div>
    );
  }

  if (isError || !data) {
    return null;
  }

  const hasReviews = data.rating_count > 0 && data.average_rating !== null;

  return (
    <section
      aria-labelledby="vendor-reviews-heading"
      className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#F8EFF2]">
        <div className="flex items-center gap-2">
          <Star className="w-5 h-5 fill-amber-400 text-amber-500" />
          <h2 id="vendor-reviews-heading" className="text-base font-bold text-[#30232A]">
            Verified Host Reviews
          </h2>
        </div>
        {hasReviews && (
          <span className="text-xs font-semibold text-[#75666D]">
            {data.rating_count} verified {data.rating_count === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      {!hasReviews ? (
        <div className="rounded-xl border border-dashed border-[#E9DDE1] bg-[#FBF7F8] p-6 text-center space-y-1.5">
          <MessageSquareQuote className="w-7 h-7 text-stone-400 mx-auto" />
          <p className="text-sm font-semibold text-[#30232A]">No reviews yet</p>
          <p className="text-xs text-[#75666D]">
            Reviews appear here after event hosts complete an engagement with this partner.
          </p>
        </div>
      ) : (
        <>
          {/* Summary + Star Breakdown + Top Tags */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Big Average Score */}
            <div className="p-4 rounded-xl bg-[#FDF9FA] border border-[#E9DDE1] flex flex-col justify-center items-center text-center space-y-1.5">
              <div className="text-4xl font-extrabold text-[#30232A]">
                {data.average_rating!.toFixed(1)}
              </div>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      star <= Math.round(data.average_rating!)
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-stone-200'
                    }`}
                  />
                ))}
              </div>
              <p className="text-xs text-[#75666D]">
                Based on {data.rating_count} verified {data.rating_count === 1 ? 'event' : 'events'}
              </p>
            </div>

            {/* 5 -> 1 Distribution Bars */}
            <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1.5">
              {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                const count = data.distribution[starKey] ?? 0;
                const pct = data.rating_count > 0 ? Math.round((count / data.rating_count) * 100) : 0;
                return (
                  <div key={starKey} className="flex items-center gap-2 text-xs">
                    <span className="w-7 font-semibold text-[#30232A] flex items-center gap-0.5 shrink-0">
                      {starKey}
                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-stone-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-[11px] text-[#75666D] shrink-0">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Most Mentioned Highlights */}
            <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-2">
              <p className="text-xs font-bold text-[#421827] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#762D46]" />
                <span>Top Highlights</span>
              </p>
              {data.top_tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {data.top_tags.map((item) => (
                    <span
                      key={item.tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white text-[#421827] border border-[#E9DDE1]"
                    >
                      <span>{item.tag}</span>
                      <span className="text-[#762D46]">({item.count})</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#75666D]">No quick highlights added yet.</p>
              )}
            </div>
          </div>

          {/* Individual Verified Reviews */}
          <div className="space-y-3">
            {data.results.map((rev) => (
              <article
                key={rev.id}
                className="p-4 rounded-xl border border-[#E9DDE1] bg-[#FDFBFC] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-3.5 h-3.5 ${
                            star <= rev.rating
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-stone-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-bold text-[#30232A]">{rev.reviewer_name}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified Host
                    </span>
                  </div>
                  <span className="text-[11px] text-[#75666D]">
                    {new Date(rev.created_at).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <p className="text-[11px] text-[#75666D]">
                  {rev.service_type}
                  {rev.event_category ? ` • ${rev.event_category}` : ''}
                </p>

                {rev.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {rev.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {rev.comment && (
                  <p className="text-xs sm:text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
                    {rev.comment}
                  </p>
                )}
              </article>
            ))}
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-[#75666D]">
                Page {data.current_page} of {data.total_pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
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
