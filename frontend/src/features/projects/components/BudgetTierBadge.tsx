'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { parseTargetBudgetAmount } from '@/features/vendors/components/BudgetAllocationBar';

export type BudgetTierKey = 'COMPACT' | 'STANDARD' | 'GRAND';

export interface BudgetTierInfo {
  key: BudgetTierKey;
  label: string;
  rangeLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const BUDGET_TIERS: BudgetTierInfo[] = [
  {
    key: 'COMPACT',
    label: 'Compact',
    rangeLabel: '0 – 1 Lakhs',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-500',
  },
  {
    key: 'STANDARD',
    label: 'Standard',
    rangeLabel: '2 – 5 Lakhs',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  {
    key: 'GRAND',
    label: 'Grand',
    rangeLabel: '5 Lakhs & above',
    badgeClass: 'bg-[#FAF0F4] text-[#762D46] border-[#DFC0CB]',
    dotClass: 'bg-[#762D46]',
  },
];

export function getBudgetTier(budgetRange?: string | null): BudgetTierInfo | null {
  const amount = parseTargetBudgetAmount(budgetRange);
  if (amount <= 0) return null;
  if (amount <= 100_000) return BUDGET_TIERS[0];
  if (amount <= 500_000) return BUDGET_TIERS[1];
  return BUDGET_TIERS[2];
}

export function BudgetTierBadge({
  budgetRange,
  fallback = 'To be confirmed',
}: {
  budgetRange?: string | null;
  fallback?: string;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    placeAbove: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tier = getBudgetTier(budgetRange);

  const updateCoords = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tooltipWidth = 224;
    const placeAbove = rect.top > 180;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - tooltipWidth - 12));
    setCoords({
      left,
      top: placeAbove ? rect.top - 8 : rect.bottom + 8,
      placeAbove,
    });
  };

  const handleOpen = () => {
    updateCoords();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleReposition = () => updateCoords();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open]);

  if (!tier) {
    return <span>{fallback}</span>;
  }

  return (
    <span
      ref={triggerRef}
      className="relative inline-flex items-center"
      onMouseEnter={handleOpen}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onFocus={handleOpen}
        onBlur={() => setOpen(false)}
        aria-label={`${tier.label} budget tier (${tier.rangeLabel})`}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border cursor-help transition-colors ${tier.badgeClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${tier.dotClass}`} />
        <span>{tier.label}</span>
        <Info className="w-3 h-3 opacity-70" aria-hidden="true" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              transform: coords.placeAbove ? 'translateY(-100%)' : 'none',
            }}
            className="pointer-events-none z-[60] w-56 rounded-xl bg-white border border-[#E9DDE1] shadow-2xl p-3 space-y-2 text-left animate-fadeIn"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#75666D] border-b border-stone-100 pb-1.5">
              Budget Tiers (INR)
            </p>
            <div className="space-y-1">
              {BUDGET_TIERS.map((item) => {
                const isCurrent = item.key === tier.key;
                return (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-xs ${
                      isCurrent
                        ? 'bg-[#FAF0F4] font-bold text-[#30232A]'
                        : 'text-[#75666D]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
                      <span>{item.label}</span>
                    </span>
                    <span className="whitespace-nowrap text-[11px]">{item.rangeLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </span>
  );
}
