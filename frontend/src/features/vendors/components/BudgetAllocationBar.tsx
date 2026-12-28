'use client';

import React, { useMemo, useState } from 'react';
import {
  IndianRupee,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  History,
} from 'lucide-react';
import {
  EventVendorAssignment,
  EventVendorBudgetSummary,
} from '@/features/vendors/types/vendor.types';

export function parseTargetBudgetAmount(range?: string | null): number {
  if (!range) return 0;
  const matches = String(range).match(/\d[\d,]*(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return 0;
  const nums = matches
    .map((m) => Number(m.replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return 0;
  // Use the upper bound of a range (e.g. "500000 - 1000000" -> 1000000)
  return Math.max(...nums);
}

const SEGMENT_GREENS = [
  'bg-emerald-500',
  'bg-emerald-600',
  'bg-green-500',
  'bg-teal-500',
  'bg-emerald-700',
];

const DOT_GREENS = [
  'bg-emerald-500',
  'bg-emerald-600',
  'bg-green-500',
  'bg-teal-500',
  'bg-emerald-700',
];

export interface BudgetAllocationBarProps {
  summary: EventVendorBudgetSummary;
  assignments: EventVendorAssignment[];
  showProjectName?: boolean;
  projectStatus?: string;
}

export function BudgetAllocationBar({
  summary,
  assignments,
  showProjectName = false,
  projectStatus,
}: BudgetAllocationBarProps) {
  const [showTooltip, setShowTooltip] = useState(false);
  const [hoveredVendorId, setHoveredVendorId] = useState<string | null>(null);

  const effectiveStatus = projectStatus || summary.project_status;
  const isCompletedEvent = effectiveStatus === 'completed';
  const currencyPrefix =
    summary.currency && summary.currency.toUpperCase() !== 'INR'
      ? `${summary.currency} `
      : '₹';
  const fmt = (val: number) =>
    `${currencyPrefix}${Math.round(val).toLocaleString('en-IN')}`;

  const targetBudget = useMemo(
    () => parseTargetBudgetAmount(summary.estimated_budget_range),
    [summary.estimated_budget_range]
  );

  const initialBudgetRange = summary.initial_budget_range || summary.estimated_budget_range;
  const initialBudget = useMemo(
    () => parseTargetBudgetAmount(initialBudgetRange),
    [initialBudgetRange]
  );
  const budgetChanges = summary.budget_change_history ?? [];
  const hasBudgetChanges =
    budgetChanges.length > 0 ||
    (initialBudget > 0 && targetBudget > 0 && initialBudget !== targetBudget);
  const netBudgetDelta =
    initialBudget > 0 && targetBudget > 0 ? targetBudget - initialBudget : 0;

  const allocatedItems = useMemo(() => {
    return assignments
      .map((item) => {
        const amount =
          item.agreed_budget !== null && item.agreed_budget !== undefined
            ? Number(item.agreed_budget)
            : 0;
        return {
          id: item.id,
          vendorName: item.vendor_name,
          serviceType: item.service_type || item.vendor_category || 'General Service',
          amount: Number.isFinite(amount) ? amount : 0,
        };
      })
      .filter((item) => item.amount > 0);
  }, [assignments]);

  const assignedCount = useMemo(
    () =>
      assignments.filter((item) => {
        const amt =
          item.agreed_budget !== null && item.agreed_budget !== undefined
            ? Number(item.agreed_budget)
            : 0;
        return (
          (item.status === 'CONFIRMED' || item.status === 'COMPLETED') &&
          Number.isFinite(amt) &&
          amt > 0
        );
      }).length,
    [assignments]
  );

  const negotiatingCount = useMemo(
    () =>
      assignments.filter((item) => {
        const amt =
          item.agreed_budget !== null && item.agreed_budget !== undefined
            ? Number(item.agreed_budget)
            : 0;
        return item.status === 'CONFIRMED' && !(Number.isFinite(amt) && amt > 0);
      }).length,
    [assignments]
  );

  const allocated = summary.total_allocated_budget ?? 0;
  const baselineBudget = initialBudget > 0 ? initialBudget : targetBudget;
  const varianceVsOriginal = baselineBudget > 0 ? baselineBudget - allocated : 0;
  const spentExtraVsOriginal = baselineBudget > 0 && allocated > baselineBudget;
  const pctOfOriginal =
    baselineBudget > 0 ? Math.round((allocated / baselineBudget) * 100) : 0;
  const isOverBudget = targetBudget > 0 && allocated > targetBudget;
  const rawPct =
    targetBudget > 0
      ? (allocated / targetBudget) * 100
      : allocated > 0
      ? 100
      : 0;
  const progressPct = Math.min(100, Math.max(0, Number(rawPct.toFixed(1))));
  const displayPct = Math.round(rawPct);
  const remaining = targetBudget > 0 ? Math.max(0, targetBudget - allocated) : 0;

  return (
    <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-4">
      {isCompletedEvent ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#F8EFF2]">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#30232A] flex items-center gap-2 flex-wrap">
                <IndianRupee className="w-4 h-4 text-emerald-600" />
                <span>Final Event Budget Summary</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  Completed
                </span>
                {showProjectName && summary.project_name && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                    {summary.project_name}
                  </span>
                )}
              </h3>
              <p className="text-xs text-[#75666D]">
                Final spend across {assignedCount} completed/assigned vendor
                {assignedCount === 1 ? '' : 's'}
                {summary.completed_at
                  ? ` • Completed on ${new Date(summary.completed_at).toLocaleDateString()}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Original Budget */}
            <div className="rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold text-[#75666D]">Original Budget</p>
              <p className="text-lg font-extrabold text-[#30232A] tabular-nums">
                {baselineBudget > 0 ? fmt(baselineBudget) : 'Not set'}
              </p>
              <p className="text-[11px] text-[#75666D]">
                {hasBudgetChanges && targetBudget > 0
                  ? `Final Budget: ${fmt(targetBudget)}`
                  : initialBudgetRange
                    ? `Range: ${initialBudgetRange}`
                    : 'No target set'}
              </p>
            </div>

            {/* 2. Total Spent */}
            <div className="rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold text-[#75666D]">Total Spent</p>
              <p className="text-lg font-extrabold text-[#30232A] tabular-nums">
                {fmt(allocated)}
              </p>
              <p className="text-[11px] text-[#75666D]">
                {baselineBudget > 0
                  ? `${pctOfOriginal}% of original budget`
                  : `${assignedCount} vendor${assignedCount === 1 ? '' : 's'} billed`}
              </p>
            </div>

            {/* 3. Saved / Spent Extra */}
            <div
              className={`rounded-xl border p-3.5 space-y-1 ${
                baselineBudget <= 0
                  ? 'bg-[#FBF7F8] border-[#E9DDE1]'
                  : spentExtraVsOriginal
                    ? 'bg-rose-50/80 border-rose-200'
                    : 'bg-emerald-50/80 border-emerald-200'
              }`}
            >
              <p className="text-[11px] font-semibold text-[#75666D] flex items-center gap-1">
                {baselineBudget > 0 &&
                  (spentExtraVsOriginal ? (
                    <TrendingUp className="w-3.5 h-3.5 text-rose-600" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />
                  ))}
                <span>
                  {baselineBudget <= 0
                    ? 'Variance'
                    : spentExtraVsOriginal
                      ? 'Spent Extra'
                      : varianceVsOriginal === 0
                        ? 'Budget Result'
                        : 'Total Saved'}
                </span>
              </p>
              <p
                className={`text-lg font-extrabold tabular-nums ${
                  baselineBudget <= 0
                    ? 'text-[#30232A]'
                    : spentExtraVsOriginal
                      ? 'text-rose-700'
                      : 'text-emerald-700'
                }`}
              >
                {baselineBudget <= 0
                  ? '—'
                  : spentExtraVsOriginal
                    ? `+${fmt(allocated - baselineBudget)}`
                    : varianceVsOriginal === 0
                      ? 'On Budget'
                      : fmt(varianceVsOriginal)}
              </p>
              <p className="text-[11px] text-[#75666D]">
                {baselineBudget <= 0
                  ? 'No budget target configured'
                  : spentExtraVsOriginal
                    ? `${Math.round(((allocated - baselineBudget) / baselineBudget) * 100)}% over original budget`
                    : varianceVsOriginal === 0
                      ? 'Matched original budget exactly'
                      : `${Math.round((varianceVsOriginal / baselineBudget) * 100)}% under original budget`}
              </p>
            </div>

            {/* 4. Budget Changes */}
            <div
              className={`rounded-xl border p-3.5 space-y-1 ${
                hasBudgetChanges
                  ? 'bg-amber-50/75 border-amber-200'
                  : 'bg-[#FBF7F8] border-[#E9DDE1]'
              }`}
            >
              <p className="text-[11px] font-semibold text-[#75666D] flex items-center gap-1">
                <History className="w-3.5 h-3.5 text-[#762D46]" />
                <span>Budget Changes</span>
              </p>
              <p
                className={`text-lg font-extrabold tabular-nums ${
                  hasBudgetChanges ? 'text-amber-900' : 'text-[#30232A]'
                }`}
              >
                {budgetChanges.length > 0
                  ? `${budgetChanges.length} Change${budgetChanges.length === 1 ? '' : 's'}`
                  : hasBudgetChanges
                    ? 'Modified'
                    : 'No Changes'}
              </p>
              <p className="text-[11px] text-[#75666D]">
                {hasBudgetChanges && netBudgetDelta !== 0
                  ? `${netBudgetDelta > 0 ? 'Increased' : 'Reduced'} by ${netBudgetDelta > 0 ? '+' : '-'}${fmt(Math.abs(netBudgetDelta))}`
                  : 'Stayed on original budget'}
              </p>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#30232A] flex items-center gap-1.5 flex-wrap">
              <IndianRupee className="w-4 h-4 text-emerald-600" />
              <span>Vendor Budget Allocation</span>
              {showProjectName && summary.project_name && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                  {summary.project_name}
                </span>
              )}
            </h3>
            <p className="text-xs text-[#75666D]">
              {assignments.length > 0 ? (
                <>
                  {assignedCount} assigned
                  {negotiatingCount > 0 ? ` • ${negotiatingCount} in negotiation` : ''} of{' '}
                  {summary.total_vendors_count} vendors
                </>
              ) : (
                <>
                  {summary.confirmed_vendors_count} accepted of {summary.total_vendors_count}{' '}
                  requested vendors
                </>
              )}
              {targetBudget > 0 && (
                <span className="ml-1.5 font-semibold text-emerald-700">
                  &bull; {displayPct}% allocated
                </span>
              )}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-lg font-extrabold text-[#30232A]">
              ₹{allocated.toLocaleString('en-IN')}
            </p>
            {summary.estimated_budget_range && (
              <p className="text-[11px] text-[#75666D]">
                Target Budget: {summary.estimated_budget_range}
                {targetBudget > 0 && !isOverBudget && (
                  <span className="ml-1.5 text-emerald-700 font-medium">
                    (₹{remaining.toLocaleString('en-IN')} left)
                  </span>
                )}
                {isOverBudget && (
                  <span className="ml-1.5 text-rose-600 font-semibold">
                    (Over by ₹{(allocated - targetBudget).toLocaleString('en-IN')})
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Interactive Green Progress Bar + Hover Breakdown Tooltip */}
      <div
        className="relative pt-1"
        onMouseLeave={() => {
          setShowTooltip(false);
          setHoveredVendorId(null);
        }}
      >
        <div className="w-full h-3.5 rounded-full bg-stone-100 border border-stone-200/70 overflow-hidden flex">
          {allocated > 0 && progressPct > 0 ? (
            <div
              className="h-full flex rounded-full overflow-hidden transition-all duration-300 cursor-pointer"
              style={{ width: `${progressPct}%` }}
              onMouseEnter={() => setShowTooltip(true)}
            >
              {allocatedItems.length > 0 ? (
                allocatedItems.map((item, idx) => {
                  const shareOfFill = allocated > 0 ? (item.amount / allocated) * 100 : 100;
                  const segColor = isOverBudget
                    ? idx % 2 === 0
                      ? 'bg-emerald-600'
                      : 'bg-emerald-500'
                    : SEGMENT_GREENS[idx % SEGMENT_GREENS.length];
                  return (
                    <div
                      key={item.id}
                      style={{ width: `${shareOfFill}%` }}
                      onMouseEnter={() => {
                        setShowTooltip(true);
                        setHoveredVendorId(item.id);
                      }}
                      className={`h-full ${segColor} ${
                        idx > 0 ? 'border-l border-white/60' : ''
                      } transition-opacity ${
                        hoveredVendorId && hoveredVendorId !== item.id
                          ? 'opacity-70'
                          : 'opacity-100'
                      }`}
                    />
                  );
                })
              ) : (
                <div className="h-full w-full bg-emerald-500" />
              )}
            </div>
          ) : null}
        </div>

        {/* Neat Hover Breakdown Card */}
        {showTooltip && allocated > 0 && (
          <div
            role="tooltip"
            onMouseEnter={() => setShowTooltip(true)}
            className="absolute left-0 top-full mt-2 z-30 w-full max-w-md bg-white rounded-xl border border-emerald-200 shadow-lg p-3.5 space-y-2.5 animate-fadeIn"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                Budget Allocation Breakdown
              </span>
              <span className="text-xs font-extrabold text-emerald-700">
                ₹{allocated.toLocaleString('en-IN')}
                {targetBudget > 0 ? ` (${displayPct}%)` : ''}
              </span>
            </div>

            {allocatedItems.length > 0 ? (
              <div className="space-y-1.5">
                {allocatedItems.map((item, idx) => {
                  const isActive = hoveredVendorId === item.id;
                  const itemPct =
                    targetBudget > 0 ? Math.round((item.amount / targetBudget) * 100) : null;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                        isActive ? 'bg-emerald-50 border border-emerald-200/80' : 'bg-[#FBF7F8]'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                            DOT_GREENS[idx % DOT_GREENS.length]
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#30232A] truncate">{item.vendorName}</p>
                          <p className="text-[11px] text-[#75666D] truncate">{item.serviceType}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-extrabold text-emerald-800">
                          ₹{item.amount.toLocaleString('en-IN')}
                        </p>
                        {itemPct !== null && (
                          <p className="text-[10px] text-[#75666D]">{itemPct}% of target</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#75666D]">
                ₹{allocated.toLocaleString('en-IN')} allocated across vendors.
              </p>
            )}

            {targetBudget > 0 && (
              <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-[11px] text-[#75666D]">
                <span>Target Ceiling: ₹{targetBudget.toLocaleString('en-IN')}</span>
                <span className={isOverBudget ? 'text-rose-600 font-bold' : 'text-emerald-700 font-semibold'}>
                  {isOverBudget
                    ? `Over by ₹${(allocated - targetBudget).toLocaleString('en-IN')}`
                    : `Remaining: ₹${remaining.toLocaleString('en-IN')}`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {allocated > 0 && (
        <p className="text-[11px] text-[#75666D]">
          Hover over the green bar to see who received each allocation and for which service.
        </p>
      )}

      {isCompletedEvent && budgetChanges.length > 0 && (
        <div className="pt-3 border-t border-[#F8EFF2] space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#762D46] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            <span>Budget Change History ({budgetChanges.length})</span>
          </p>
          <div className="space-y-1.5">
            {budgetChanges.map((entry, idx) => {
              const isIncrease = entry.delta > 0;
              return (
                <div
                  key={`${entry.changed_at}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] px-3 py-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#30232A]">
                      {entry.old_budget || 'Unset'} &rarr; {entry.new_budget}
                    </p>
                    <p className="text-[11px] text-[#75666D]">
                      {entry.reason}
                      {entry.changed_at
                        ? ` • ${new Date(entry.changed_at).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                  {entry.delta !== 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                        isIncrease
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {isIncrease ? `+${fmt(entry.delta)}` : `-${fmt(Math.abs(entry.delta))}`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
