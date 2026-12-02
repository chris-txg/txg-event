'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Store,
  IndianRupee,
  BadgeCheck,
  Trash2,
  Save,
  Search,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import {
  EventVendorAssignment,
  EventVendorBudgetSummary,
  EventVendorStatus,
} from '@/features/vendors/types/vendor.types';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

const STATUS_OPTIONS: EventVendorStatus[] = [
  'SHORTLISTED',
  'INQUIRY_SENT',
  'QUOTED',
  'CONFIRMED',
  'COMPLETED',
  'DECLINED',
];

export interface ProjectVendorsTabProps {
  projectId: string;
  eventCity?: string;
}

export function ProjectVendorsTab({ projectId, eventCity }: ProjectVendorsTabProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [draftBudgets, setDraftBudgets] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const { data: assignments = [], isLoading } = useQuery<EventVendorAssignment[]>({
    queryKey: ['project-vendors', projectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendors(projectId);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(projectId),
  });

  const { data: summary } = useQuery<EventVendorBudgetSummary | null>({
    queryKey: ['project-vendor-budget', projectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendorBudgetSummary(projectId);
      return res.ok && res.data ? res.data : null;
    },
    enabled: Boolean(projectId),
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: {
      assignmentId: string;
      status?: EventVendorStatus;
      agreed_budget?: number | null;
      notes?: string;
    }) => {
      const res = await vendorClientService.updateProjectVendor(projectId, vars.assignmentId, {
        status: vars.status,
        agreed_budget: vars.agreed_budget,
        notes: vars.notes,
      });
      if (!res.ok) throw new Error('Failed to update vendor assignment');
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (assignmentId: string) => {
      const res = await vendorClientService.removeProjectVendor(projectId, assignmentId);
      if (!res.ok) throw new Error('Failed to remove vendor');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
    },
  });

  const filtered =
    statusFilter === 'ALL'
      ? assignments
      : assignments.filter((a) => a.status === statusFilter);

  const findVendorsHref = eventCity
    ? `${APP_ROUTES.VENDORS}?city=${encodeURIComponent(eventCity)}`
    : APP_ROUTES.VENDORS;

  const estimatedBudgetNum = summary?.estimated_budget_range
    ? Number(String(summary.estimated_budget_range).replace(/[^0-9.]/g, '')) || 0
    : 0;
  const allocated = summary?.total_allocated_budget ?? 0;
  const progressPct =
    estimatedBudgetNum > 0 ? Math.min(100, Math.round((allocated / estimatedBudgetNum) * 100)) : 0;

  return (
    <div className="space-y-6 text-left">
      {/* Budget Summary Bar */}
      {summary && (
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#30232A] flex items-center gap-1.5">
                <IndianRupee className="w-4 h-4 text-[#762D46]" />
                <span>Vendor Budget Allocation</span>
              </h3>
              <p className="text-xs text-[#75666D]">
                {summary.confirmed_vendors_count} confirmed of {summary.total_vendors_count} assigned vendors
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-extrabold text-[#421827]">
                ₹{allocated.toLocaleString('en-IN')}
              </p>
              {summary.estimated_budget_range && (
                <p className="text-[11px] text-[#75666D]">
                  Target Budget: {summary.estimated_budget_range}
                </p>
              )}
            </div>
          </div>

          {estimatedBudgetNum > 0 && (
            <div className="w-full h-2.5 rounded-full bg-stone-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  allocated > estimatedBudgetNum ? 'bg-rose-600' : 'bg-[#762D46]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Pipeline Filter & Add Vendor CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...STATUS_OPTIONS].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#762D46] text-white border-[#762D46]'
                  : 'bg-white text-stone-600 border-[#E9DDE1] hover:bg-[#FAF0F4]'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <Link href={findVendorsHref}>
          <Button variant="primary" size="sm">
            <Search className="w-3.5 h-3.5 mr-1.5" />
            <span>Find Matching Vendors</span>
          </Button>
        </Link>
      </div>

      {/* Vendors List */}
      {isLoading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="md" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-10 text-center space-y-3">
          <Store className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-sm font-bold text-[#30232A]">No vendors in this stage</h3>
          <p className="text-xs text-[#75666D]">
            Browse the Vendor Marketplace to shortlist and hire vendors for this project.
          </p>
          <Link href={findVendorsHref}>
            <Button variant="outline" size="sm">
              Browse Vendor Marketplace
            </Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-[#E9DDE1] p-4 sm:p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={APP_ROUTES.VENDOR_DETAIL(item.vendor_id)}
                      className="text-sm font-bold text-[#30232A] hover:text-[#762D46]"
                    >
                      {item.vendor_name}
                    </Link>
                    {item.is_verified_vendor && (
                      <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                      {item.service_type}
                    </span>
                  </div>
                  <p className="text-xs text-[#75666D] mt-0.5">
                    {item.vendor_city}
                    {item.vendor_email ? ` • ${item.vendor_email}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={item.status}
                    onChange={(e) =>
                      updateMutation.mutate({
                        assignmentId: item.id,
                        status: e.target.value as EventVendorStatus,
                      })
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st.replace('_', ' ')}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(item.id)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                    title="Remove vendor from project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#F8EFF2]">
                <input
                  type="number"
                  placeholder="Agreed budget (INR)"
                  value={
                    draftBudgets[item.id] ??
                    (item.agreed_budget !== null && item.agreed_budget !== undefined
                      ? String(item.agreed_budget)
                      : '')
                  }
                  onChange={(e) =>
                    setDraftBudgets((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  className="px-3 py-1.5 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                />
                <input
                  type="text"
                  placeholder="Booking notes..."
                  value={draftNotes[item.id] ?? item.notes ?? ''}
                  onChange={(e) =>
                    setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  className="px-3 py-1.5 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const bVal =
                      draftBudgets[item.id] ??
                      (item.agreed_budget !== null && item.agreed_budget !== undefined
                        ? String(item.agreed_budget)
                        : '');
                    updateMutation.mutate({
                      assignmentId: item.id,
                      agreed_budget: bVal ? Number(bVal) : null,
                      notes: draftNotes[item.id] ?? item.notes ?? '',
                    });
                  }}
                >
                  <Save className="w-3.5 h-3.5 mr-1.5" />
                  <span>Save Budget & Notes</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
