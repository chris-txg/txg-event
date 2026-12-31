'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { loginSchema, LoginFormData } from '@/features/authentication/schemas/login.schema';
import { authClientService } from '@/features/authentication/services/authClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isEmailVerificationRequired } from '@/features/authentication/utils/error-handler';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Mail, Lock, ArrowRight } from 'lucide-react';
import { scrollToFirstFormError } from '@/lib/utils/formValidation';
import { isAdminPortalUser, postLoginDestination } from '@/admin-portal/login-routing';
import { resetSessionQueries } from '@/admin-portal/session-cache';
import { choosePlanPath, isPartnerAccount, partnerWorkspaceDestination } from '@/features/pricing/plan-routing';
import { dashboardPricingKey, fetchDashboardPricing, hasValidPartnerPlan } from '@/features/pricing/useDashboardPricing';
import { APP_ROUTES } from '@/config/endpoints';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get('redirect');
  const queryClient = useQueryClient();
  const { setUser } = useAuth();

  const [serverError, setServerError] = useState<{ message: string; verificationRequired?: boolean } | null>(null);
  const verificationAlert = useRef<{ error: typeof serverError; dismissAt: number } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: '',
      password: '',
    },
  });

  useEffect(() => {
    reset({ identifier: '', password: '' });
  }, [reset]);

  useEffect(() => {
    if (!serverError?.verificationRequired) return;
    if (verificationAlert.current?.error !== serverError) {
      verificationAlert.current = { error: serverError, dismissAt: Date.now() + 5000 };
    }
    const timeout = window.setTimeout(() => {
      setServerError(current => current === serverError ? null : current);
    }, Math.max(0, verificationAlert.current.dismissAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [serverError]);

  const onSubmit = async (data: LoginFormData) => {
    setServerError(null);
    try {
      await queryClient.cancelQueries();
      const res = await authClientService.login(data);

      if (!res.ok) {
        let msg = 'Unable to sign in. Please verify your credentials.';
        if (typeof res.error === 'object' && res.error !== null) {
          const errObj = res.error as Record<string, unknown>;
          if (errObj.detail && typeof errObj.detail === 'string') {
            msg = errObj.detail;
          } else if (errObj.non_field_errors && Array.isArray(errObj.non_field_errors)) {
            msg = errObj.non_field_errors.join(' ');
          }
        }
        setServerError({
          message: msg,
          verificationRequired: isEmailVerificationRequired(res.error),
        });
        return;
      }

      if (res.data?.user) {
        await resetSessionQueries(queryClient);
        const user = res.data.user;
        let destination = postLoginDestination(user, redirectPath);
        const requestedPricing = destination.split(/[?#]/, 1)[0] === APP_ROUTES.PRICING;
        if (isPartnerAccount(user) && !isAdminPortalUser(user) && !requestedPricing) {
          const requestedPlanPage = redirectPath?.split('?')[0] === APP_ROUTES.CHOOSE_PLAN;
          const returnTo = requestedPlanPage ? new URLSearchParams(redirectPath.slice(APP_ROUTES.CHOOSE_PLAN.length)).get('returnTo') : destination;
          const pricing = await queryClient.fetchQuery({
            queryKey: dashboardPricingKey(user),
            queryFn: ({ signal }) => fetchDashboardPricing(signal),
            retry: false,
          }).catch(() => undefined);
          destination = hasValidPartnerPlan(pricing) ? partnerWorkspaceDestination(returnTo) : choosePlanPath(returnTo);
        }
        setUser(user);
        router.replace(destination);
        router.refresh();
      }
    } catch (err) {
      setServerError({ message: err instanceof Error ? err.message : 'Network error. Please try again.' });
    }
  };

  return (
    <div className="auth-form-card rounded-3xl overflow-hidden w-full flex-1 flex flex-col justify-between text-left">
      {/* Signature Analogous Accent Ribbon */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C] shrink-0" />

      <div className="flex-1 flex flex-col justify-center p-7 sm:p-10 lg:px-12 space-y-7">
        {/* Form Header */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#9C4287]">
            Member Access
          </p>
          <h2 className="font-editorial text-3xl sm:text-[36px] font-bold tracking-[-0.02em] vendor-name-gradient leading-tight">
            Welcome back
          </h2>
          <p className="text-xs sm:text-sm text-[#68555E]">
            Enter your email or username to access your account
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit, (errs) => scrollToFirstFormError(errs))}
          className="space-y-5"
          autoComplete="off"
          noValidate
        >
          {serverError && (
            <Alert variant="error" title="Sign In Failed">
              {serverError.message}
              {serverError.verificationRequired && (
                <>
                  {' '}
                  <Link href={APP_ROUTES.RESEND_VERIFICATION} className="underline font-bold">
                    Resend verification link
                  </Link>
                </>
              )}
            </Alert>
          )}

          <Input
            label="Email or Username"
            required
            type="text"
            placeholder="you@example.com or username"
            autoComplete="off"
            startIcon={<Mail className="h-4 w-4" />}
            error={errors.identifier?.message}
            {...register('identifier')}
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              required
              type="password"
              placeholder="••••••••"
              autoComplete="new-password"
              showPasswordToggle
              startIcon={<Lock className="h-4 w-4" />}
              error={errors.password?.message}
              {...register('password')}
            />
            <div className="flex justify-end pt-1">
              <Link
                href="/forgot-password"
                className="text-xs font-bold text-[#762D46] hover:text-[#5B2360] transition-colors"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="auth-cta-primary w-full rounded-2xl py-3.5 text-sm font-bold shadow-md"
            isLoading={isSubmitting}
          >
            <span>Sign In</span>
            <ArrowRight className="h-4 w-4 ml-1" />
          </Button>

          <div className="pt-5 text-center text-xs text-[#75666D] border-t border-[#F2E7EC]">
            Don&apos;t have an account?{' '}
            <Link
              href="/register"
              className="font-extrabold text-[#762D46] hover:text-[#5B2360] underline underline-offset-4 decoration-[#DFC0CE] hover:decoration-[#762D46] transition-colors"
            >
              Create an account
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
