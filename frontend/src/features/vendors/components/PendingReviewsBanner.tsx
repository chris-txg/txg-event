'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Star, ArrowRight, X } from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';

export function PendingReviewsBanner() {
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  const isHost = Boolean(user && !isPartnerAccount(user));

  const { data } = useQuery({
    queryKey: ['host-pending-reviews', user?.id],
    queryFn: async () => {
      const res = await vendorClientService.getPendingReviews();
      return res.ok && res.data ? res.data : null;
    },
    enabled: isHost && !dismissed,
    staleTime: 60 * 1000,
  });

  if (dismissed || !data || data.total_pending_count === 0 || data.events.length === 0) {
    return null;
  }

  const firstEvent = data.events[0];
  const partnerLabel =
    firstEvent.pending_count === 1 ? '1 partner' : `${firstEvent.pending_count} partners`;

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left">
      <div className="flex items-start gap-3">
        <span className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
          <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
        </span>
        <div className="space-y-0.5">
          <p className="text-xs sm:text-sm font-bold text-amber-950">
            Have a quick moment? Rate {partnerLabel} from &ldquo;{firstEvent.project_name}&rdquo;
          </p>
          <p className="text-xs text-amber-900/80">
            Your verified star rating helps future hosts pick reliable vendors and event managers.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Link
          href={`/projects/${firstEvent.project_id}?tab=vendors&rate=1`}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#762D46] hover:bg-[#5C2337] text-white text-xs font-semibold transition-colors"
        >
          <span>Rate Now</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss rating reminder"
          className="p-1.5 rounded-lg text-amber-800/70 hover:text-amber-950 hover:bg-amber-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
