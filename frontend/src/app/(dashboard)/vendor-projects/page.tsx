'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FolderKanban,
  MapPin,
  Calendar,
  IndianRupee,
  Mail,
  User,
  Check,
  X,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { VendorProjectAssignment } from '@/features/vendors/types/vendor.types';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export default function VendorAssignedProjectsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: assignments = [], isLoading, isError, error, refetch } = useQuery<VendorProjectAssignment[]>({
    queryKey: ['vendor-assignments'],
    queryFn: async () => {
      const res = await vendorClientService.getVendorAssignments();
      if (!res.ok || !res.data) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : `Failed to load project assignments (${res.status})`;
        throw new Error(msg);
      }
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
  });

  const respondMutation = useMutation({
    mutationFn: async (vars: { id: string; status: 'CONFIRMED' | 'DECLINED' }) => {
      const res = await vendorClientService.respondToAssignment(vars.id, vars.status);
      if (!res.ok) throw new Error('Failed to respond to project request');
      return res.data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['vendor-assignments'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-assignments-pending-count'] });
      toast.success(
        vars.status === 'CONFIRMED'
          ? 'Project request accepted.'
          : 'Project request declined.'
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not update project request.');
    },
  });

  const pendingRequests = assignments.filter(
    (a) => a.status === 'INQUIRY_SENT' || a.status === 'SHORTLISTED' || a.status === 'QUOTED'
  );
  const acceptedProjects = assignments.filter(
    (a) => a.status === 'CONFIRMED' || a.status === 'COMPLETED'
  );

  return (
    <div className="space-y-8 animate-fadeIn text-left">
      <div className="pb-4 border-b border-[#E9DDE1]">
        <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
          <FolderKanban className="w-6 h-6 text-[#762D46]" />
          <span>My Events</span>
        </h1>
        <p className="text-xs sm:text-sm text-[#75666D] mt-1">
          Track your enquiries, respond to event requests, and view the events you are working on.
        </p>
      </div>

      {isLoading ? (
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : isError ? (
        <div className="bg-red-50 rounded-2xl border border-red-200 p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <h3 className="text-sm font-bold text-red-900">Unable to load vendor projects</h3>
          <p className="text-xs text-red-700">
            {error instanceof Error ? error.message : 'Please check that the backend server is running.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {pendingRequests.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#421827] uppercase tracking-wider">
                Pending Project Requests ({pendingRequests.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingRequests.map((item) => (
                  <div
                    key={item.id}
                    className="bg-amber-50/40 rounded-2xl border border-amber-200 p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)}
                          className="text-base font-bold text-[#30232A] hover:text-[#762D46] hover:underline"
                        >
                          {item.project_name}
                        </Link>
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-[#762D46] border border-[#E9DDE1] mt-1">
                            {item.service_type}
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                        {item.marketplace_submitted_at ? 'Awaiting host' : 'Request'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                      {(item.event_city || item.event_country) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                          {[item.event_city, item.event_country].filter(Boolean).join(', ')}
                        </span>
                      )}
                      {item.proposed_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                          {item.proposed_date}
                        </span>
                      )}
                      {item.organiser_name && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-[#A84A63]" />
                          {item.organiser_name}
                        </span>
                      )}
                    </div>

                    {item.notes && (
                      <p className="text-xs text-[#30232A] bg-white p-2.5 rounded-xl border border-[#E9DDE1]">
                        {item.notes}
                      </p>
                    )}

                    {item.marketplace_submitted_at && (
                      <p className="text-xs font-medium text-[#75666D]">
                        {item.status === 'QUOTED' ? 'Quotation sent' : 'Enquiry sent'}. Awaiting host confirmation.
                      </p>
                    )}
                    {!item.marketplace_submitted_at && (
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={respondMutation.isPending}
                          onClick={() =>
                            respondMutation.mutate({ id: item.id, status: 'CONFIRMED' })
                          }
                        >
                          <Check className="w-3.5 h-3.5 mr-1" />
                          <span>Accept Project</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={respondMutation.isPending}
                          onClick={() =>
                            respondMutation.mutate({ id: item.id, status: 'DECLINED' })
                          }
                        >
                          <X className="w-3.5 h-3.5 mr-1" />
                          <span>Decline</span>
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[#30232A] uppercase tracking-wider">
              Accepted Projects ({acceptedProjects.length})
            </h2>

            {acceptedProjects.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center space-y-2">
                <FolderKanban className="w-8 h-8 text-stone-400 mx-auto" />
                <h3 className="text-sm font-bold text-[#30232A]">No accepted projects yet</h3>
                <p className="text-xs text-[#75666D]">
                  When you accept a project request from an organiser, it will appear in this list.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {acceptedProjects.map((item) => (
                  <Link
                    key={item.id}
                    href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)}
                    className="block bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs hover:border-[#762D46]/40 hover:shadow-md transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-[#30232A] flex items-center gap-1.5">
                          <span>{item.project_name}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#762D46]" />
                        </h3>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1] mt-1">
                          {item.service_type}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                        Active
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                      {(item.event_city || item.event_country) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                          {[item.event_city, item.event_country].filter(Boolean).join(', ')}
                        </span>
                      )}
                      {item.proposed_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                          {item.proposed_date}
                        </span>
                      )}
                      {item.agreed_budget !== null && item.agreed_budget !== undefined && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#421827]">
                          <IndianRupee className="w-3.5 h-3.5 text-[#762D46]" />
                          ₹{Number(item.agreed_budget).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {(item.organiser_name || item.official_email) && (
                      <div className="pt-2 border-t border-[#F8EFF2] flex flex-wrap gap-3 text-xs text-[#75666D]">
                        {item.organiser_name && (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5" />
                            {item.organiser_name}
                          </span>
                        )}
                        {item.official_email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5" />
                            {item.official_email}
                          </span>
                        )}
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
