'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  changePasswordSchema,
  ChangePasswordFormData,
} from '@/features/authentication/schemas/password.schema';
import { authClientService } from '@/features/authentication/services/authClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { APP_ROUTES } from '@/config/endpoints';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Alert } from '@/components/ui/Alert';
import { Lock } from 'lucide-react';
import { scrollToFirstFormError } from '@/lib/utils/formValidation';

export function ChangePasswordForm() {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingData, setPendingData] = useState<ChangePasswordFormData | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormData>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      old_password: '',
      new_password: '',
      new_password_confirm: '',
    },
  });

  const watchedNewPassword = watch('new_password') ?? '';
  const watchedConfirmPassword = watch('new_password_confirm') ?? '';
  const hasMinLength = watchedNewPassword.length >= 8;
  const hasConfirmInput = watchedConfirmPassword.length > 0;
  const passwordsMatch =
    hasConfirmInput && watchedNewPassword === watchedConfirmPassword;

  const onSubmit = (data: ChangePasswordFormData) => {
    setError(null);
    setSuccess(null);
    setPendingData(data);
  };

  const executeChangePassword = async () => {
    if (!pendingData) return;
    const data = pendingData;
    setIsUpdating(true);
    try {
      const res = await authClientService.changePassword(data);

      if (!res.ok) {
        let msg = 'Failed to update password. Please check your current password.';
        if (typeof res.error === 'object' && res.error !== null) {
          const errObj = res.error as Record<string, unknown>;
          if (errObj.detail && typeof errObj.detail === 'string') {
            msg = errObj.detail;
          } else if (errObj.old_password && Array.isArray(errObj.old_password)) {
            msg = String(errObj.old_password[0]);
          }
        }
        setError(msg);
        setPendingData(null);
        return;
      }

      setPendingData(null);
      setSuccess('Your password has been changed successfully. Redirecting...');
      reset();
      await refreshSession();
      router.push(APP_ROUTES.SERVICES);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error. Please try again.');
      setPendingData(null);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="profile-glass-card rounded-2xl overflow-hidden flex flex-col justify-between h-full w-full">
      <div>
        <div className="h-1 bg-gradient-to-r from-[#D95D52] via-[#762D46] to-[#E5A93C]" />
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3 pb-4 border-b border-[#F2E6EB]">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FEF3DE] to-[#FBEAE8] border border-amber-200/80 text-[#9B3B45] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#2E101B] tracking-tight">
                Security &amp; Password
              </h2>
              <p className="text-xs text-[#6B5A62] mt-0.5">
                Update your login password regularly to protect your account
              </p>
            </div>
          </div>

          {success && (
            <Alert variant="success" title="Success">
              {success}
            </Alert>
          )}

          {error && (
            <Alert variant="error" title="Update Failed">
              {error}
            </Alert>
          )}

          <form
            id="change-password-form"
            onSubmit={handleSubmit(onSubmit, (errs) => scrollToFirstFormError(errs))}
            className="space-y-4"
            noValidate
          >
            <Input
              label="Current Password"
              required
              type="password"
              placeholder="••••••••"
              showPasswordToggle
              startIcon={<Lock className="h-4 w-4" />}
              error={errors.old_password?.message}
              {...register('old_password')}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Input
                  label="New Password"
                  required
                  type="password"
                  placeholder="••••••••"
                  showPasswordToggle
                  startIcon={<Lock className="h-4 w-4" />}
                  error={errors.new_password?.message}
                  {...register('new_password')}
                />
                {!errors.new_password && (
                  <p
                    className={`text-[11px] mt-1.5 flex items-center gap-1.5 transition-colors ${
                      hasMinLength ? 'text-emerald-700 font-semibold' : 'text-[#75666D]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        hasMinLength ? 'bg-emerald-500' : 'bg-[#C9B4BE]'
                      }`}
                    />
                    <span>Minimum 8 characters</span>
                  </p>
                )}
              </div>

              <div>
                <Input
                  label="Confirm New Password"
                  required
                  type="password"
                  placeholder="••••••••"
                  showPasswordToggle
                  startIcon={<Lock className="h-4 w-4" />}
                  error={errors.new_password_confirm?.message}
                  {...register('new_password_confirm')}
                />
                {!errors.new_password_confirm && hasConfirmInput && (
                  <p
                    className={`text-[11px] mt-1.5 font-semibold transition-colors ${
                      passwordsMatch ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                  </p>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      <div className="px-6 py-4 bg-[#FCF8FA]/85 border-t border-[#F2E6EB] flex items-center justify-between gap-3">
        <button
          type="submit"
          form="change-password-form"
          disabled={isSubmitting || isUpdating}
          className="auth-cta-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {(isSubmitting || isUpdating) && <Spinner size="sm" />}
          <span>Update Password</span>
        </button>
      </div>

      <ConfirmActionModal
        open={Boolean(pendingData)}
        variant="primary"
        title="Change your password?"
        description="Are you sure you want to update your account password? You will need to use your new password on future sign-ins."
        confirmLabel="Yes, Update Password"
        isLoading={isUpdating}
        onCancel={() => setPendingData(null)}
        onConfirm={() => {
          void executeChangePassword();
        }}
      />
    </div>
  );
}
