'use client';

import React, { useMemo, useState } from 'react';
import { IndianRupee } from 'lucide-react';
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
}

export function BudgetAllocationBar({
  summary,
  assignments,
  showProjectName = false,
}: BudgetAllocationBarProps) {
  const [showTooltip, setShowTooltip] = useState(false);
  const [hoveredVendorId, setHoveredVendorId] = useState<string | null>(null);

  const targetBudget = useMemo(
    () => parseTargetBudgetAmount(summary.estimated_budget_range),
    [summary.estimated_budget_range]
  );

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
    <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-3">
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
    </div>
  );
}
