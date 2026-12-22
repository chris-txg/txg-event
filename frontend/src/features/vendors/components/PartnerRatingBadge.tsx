'use client';

import React from 'react';
import { Star } from 'lucide-react';

export interface PartnerRatingBadgeProps {
  averageRating?: number | string | null;
  ratingCount?: number | null;
  size?: 'sm' | 'md';
  showNewBadge?: boolean;
}

export function PartnerRatingBadge({
  averageRating,
  ratingCount,
  size = 'sm',
  showNewBadge = true,
}: PartnerRatingBadgeProps) {
  const count = Number(ratingCount ?? 0);
  const avg = averageRating !== null && averageRating !== undefined ? Number(averageRating) : null;

  if (!count || avg === null || Number.isNaN(avg)) {
    if (!showNewBadge) return null;
    return (
      <span
        className={`inline-flex items-center rounded-full bg-stone-100 text-stone-600 border border-stone-200 font-semibold ${
          size === 'md' ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        New
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-semibold ${
        size === 'md' ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[11px]'
      }`}
      title={`Rated ${avg.toFixed(1)} out of 5 from ${count} verified ${count === 1 ? 'review' : 'reviews'}`}
    >
      <Star
        className={`${size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3'} fill-amber-400 text-amber-500 shrink-0`}
        aria-hidden="true"
      />
      <span>{avg.toFixed(1)}</span>
      <span className="text-amber-700/80 font-medium">({count})</span>
    </span>
  );
}
