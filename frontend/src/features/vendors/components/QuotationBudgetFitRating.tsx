'use client';

import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { BudgetFitContext } from '@/features/vendors/types/vendor.types';

export type BudgetFitTier = 'good' | 'tight' | 'over';

export interface BudgetFitEvaluation {
  tier: BudgetFitTier;
  label: string;
  detail: string;
  pctOfRemaining: number;
  remainingAfter: number;
  shortfall: number;
}

function formatBudgetAmount(value: number, currency?: string): string {
  const prefix = currency && currency.toUpperCase() !== 'INR' ? `${currency} ` : '₹';
  return `${prefix}${Math.round(value).toLocaleString('en-IN')}`;
}

/**
 * Host-only OLX-style Budget Fit evaluation:
 * - <= 60% of remaining event budget -> "Fits Budget Well" (green)
 * - 61% - 100% of remaining event budget -> "Tight Fit" (amber)
 * - > 100% of remaining event budget -> "Over Budget" (red)
 */
export function evaluateBudgetFit(
  amount: number,
  context?: BudgetFitContext | null
): BudgetFitEvaluation | null {
  if (!context || !Number.isFinite(amount) || amount <= 0) return null;
  const target = Number(context.target_budget);
  if (!Number.isFinite(target) || target <= 0) return null;

  const otherAllocated = Math.max(0, Number(context.other_allocated_budget) || 0);
  const remaining = Math.max(0, target - otherAllocated);
  const projectedTotal = otherAllocated + amount;
  const currency = context.currency;

  if (projectedTotal > target) {
    const shortfall = projectedTotal - target;
    const pct = remaining > 0 ? Math.round((amount / remaining) * 100) : 100;
    return {
      tier: 'over',
      label: 'Over Budget',
      detail: `Exceeds remaining budget by +${formatBudgetAmount(shortfall, currency)}`,
      pctOfRemaining: pct,
      remainingAfter: 0,
      shortfall,
    };
  }

  const pct = remaining > 0 ? Math.round((amount / remaining) * 100) : 100;
  const remainingAfter = Math.max(0, remaining - amount);

  if (pct <= 60) {
    return {
      tier: 'good',
      label: 'Fits Budget Well',
      detail: `Uses ${pct}% of remaining budget • ${formatBudgetAmount(remainingAfter, currency)} left after`,
      pctOfRemaining: pct,
      remainingAfter,
      shortfall: 0,
    };
  }

  return {
    tier: 'tight',
    label: 'Tight Fit',
    detail:
      remainingAfter > 0
        ? `Uses ${pct}% of remaining budget • ${formatBudgetAmount(remainingAfter, currency)} left after`
        : 'Uses 100% of your remaining event budget',
    pctOfRemaining: pct,
    remainingAfter,
    shortfall: 0,
  };
}

export interface QuotationBudgetFitMeterProps {
  amount: number;
  context?: BudgetFitContext | null;
  variant?: 'card' | 'live';
}

export function QuotationBudgetFitMeter({
  amount,
  context,
  variant = 'card',
}: QuotationBudgetFitMeterProps) {
  const result = evaluateBudgetFit(amount, context);
  if (!result) return null;

  const palette =
    result.tier === 'good'
      ? {
          container: 'bg-emerald-50/90 border-emerald-200',
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          detail: 'text-emerald-900/80',
          icon: CheckCircle2,
          iconColor: 'text-emerald-600',
          seg1: 'bg-emerald-500',
          seg2: 'bg-emerald-200/70',
          seg3: 'bg-emerald-200/70',
        }
      : result.tier === 'tight'
        ? {
            container: 'bg-amber-50/90 border-amber-200',
            badge: 'bg-amber-100 text-amber-900 border-amber-200',
            detail: 'text-amber-950/80',
            icon: AlertTriangle,
            iconColor: 'text-amber-600',
            seg1: 'bg-amber-500',
            seg2: 'bg-amber-500',
            seg3: 'bg-amber-200/70',
          }
        : {
            container: 'bg-rose-50/90 border-rose-200',
            badge: 'bg-rose-100 text-rose-800 border-rose-200',
            detail: 'text-rose-900/85',
            icon: XCircle,
            iconColor: 'text-rose-600',
            seg1: 'bg-rose-500',
            seg2: 'bg-rose-500',
            seg3: 'bg-rose-500',
          };

  const Icon = palette.icon;

  return (
    <div
      className={`rounded-xl border ${palette.container} ${
        variant === 'live' ? 'px-3 py-2 space-y-1.5' : 'px-2.5 py-2 space-y-1.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${palette.badge}`}
        >
          <Icon className={`w-3 h-3 shrink-0 ${palette.iconColor}`} />
          <span>{result.label}</span>
        </span>
        {variant === 'live' && context && (
          <span className="text-[10px] font-medium text-[#75666D]">
            Remaining: {formatBudgetAmount(context.remaining_budget, context.currency)}
          </span>
        )}
      </div>

      {/* 3-segment OLX-style meter */}
      <div className="grid grid-cols-3 gap-1" aria-hidden="true">
        <div className={`h-1.5 rounded-full transition-colors ${palette.seg1}`} />
        <div className={`h-1.5 rounded-full transition-colors ${palette.seg2}`} />
        <div className={`h-1.5 rounded-full transition-colors ${palette.seg3}`} />
      </div>

      <p className={`text-[11px] font-medium leading-snug ${palette.detail}`}>{result.detail}</p>
    </div>
  );
}
