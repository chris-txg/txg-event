'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { ProjectForm } from '@/features/projects/components/ProjectForm';
import { PendingReviewsBanner } from '@/features/vendors/components/PendingReviewsBanner';

export default function NewEventPageClient() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const queryClient = useQueryClient();
  const [formVersion, setFormVersion] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreateProject = async (formData: FormData) => {
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const res = await projectClientService.createProject(formData);

      if (!res.ok) {
        let msg = 'Failed to create project.';
        if (typeof res.error === 'object' && res.error !== null) {
          const errObj = res.error as Record<string, unknown>;
          if (errObj.detail && typeof errObj.detail === 'string') {
            msg = errObj.detail;
          } else {
            msg = Object.entries(errObj)
              .map(([f, m]) => `${f}: ${Array.isArray(m) ? m.join(', ') : m}`)
              .join(' | ');
          }
        }
        setSubmitError(msg);
        setIsSubmitting(false);
        return;
      }

      setFormVersion(version => version + 1);
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      router.replace(APP_ROUTES.PROJECTS);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <Spinner />;
  if (isPartnerAccount(user)) return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Event creation</h1>
      <p>Service Providers and Event Managers join events through project assignments.</p>
      <Link href={APP_ROUTES.VENDOR_PROJECTS} className="font-semibold text-[#762D46] underline">View project assignments</Link>
    </div>
  );

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />
      <div className="relative z-10 max-w-[1360px] mx-auto space-y-5">
        <PendingReviewsBanner />
        <ProjectForm
          key={formVersion}
          mode="create"
          onSubmit={handleCreateProject}
          isSubmitting={isSubmitting}
          submitError={submitError}
        />
      </div>
    </div>
  );
}
