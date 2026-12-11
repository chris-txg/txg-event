'use client';

import React, { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { resetSessionQueries } from '@/admin-portal/session-cache';
import { APP_ROUTES } from '@/config/endpoints';
import {
  hostRegisterSchema,
  HostRegisterFormData,
} from '@/features/authentication/schemas/customer-register.schema';
import { authClientService } from '@/features/authentication/services/authClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { handleFormApiErrors } from '@/features/authentication/utils/error-handler';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { User, Mail, Lock, MapPin, ArrowRight } from 'lucide-react';
import { scrollToFirstFormError } from '@/lib/utils/formValidation';

export function HostRegisterForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setUser } = useAuth();
  const [generalError, setGeneralError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<HostRegisterFormData>({
    resolver: zodResolver(hostRegisterSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      username: '',
      email: '',
      phone: '',
      city: '',
      password: '',
      password_confirm: '',
    },
  });

  const onSubmit = async (data: HostRegisterFormData) => {
    setGeneralError(null);
    try {
      const res = await authClientService.registerHost(data);

      if (!res.ok) {
        handleFormApiErrors<HostRegisterFormData>(res.error, setError, setGeneralError);
        return;
      }

      if (res.data?.user) {
        await resetSessionQueries(queryClient);
        setUser(res.data.user);
        reset();
        router.replace(APP_ROUTES.SERVICES);
        router.refresh();
      }
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Network error. Please try again.');
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit, (errs) => scrollToFirstFormError(errs))}
      className="space-y-4"
      autoComplete="off"
      noValidate
    >
      {generalError && (
        <Alert variant="error" title="Registration Failed">
          {generalError}
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="First Name"
          required
          placeholder="Jane"
          startIcon={<User className="h-4 w-4" />}
          error={errors.first_name?.message}
          {...register('first_name')}
        />
        <Input
          label="Last Name"
          required
          placeholder="Doe"
          startIcon={<User className="h-4 w-4" />}
          error={errors.last_name?.message}
          {...register('last_name')}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="Username"
          required
          placeholder="janedoe"
          error={errors.username?.message}
          {...register('username')}
        />
        <Input
          label="Email Address"
          required
          type="email"
          placeholder="jane@example.com"
          startIcon={<Mail className="h-4 w-4" />}
          error={errors.email?.message}
          {...register('email')}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Controller
          name="phone"
          control={control}
          render={({ field }) => (
            <PhoneInput
              label="Phone Number"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.phone?.message}
            />
          )}
        />
        <Input
          label="City"
          placeholder="Mumbai"
          startIcon={<MapPin className="h-4 w-4" />}
          error={errors.city?.message}
          {...register('city')}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="Password"
          required
          type="password"
          placeholder="••••••••"
          autoComplete="new-password"
          showPasswordToggle
          startIcon={<Lock className="h-4 w-4" />}
          error={errors.password?.message}
          helperText="At least 8 characters"
          {...register('password')}
        />
        <Input
          label="Confirm Password"
          required
          type="password"
          placeholder="••••••••"
          autoComplete="new-password"
          showPasswordToggle
          startIcon={<Lock className="h-4 w-4" />}
          error={errors.password_confirm?.message}
          {...register('password_confirm')}
        />
      </div>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full mt-2"
        isLoading={isSubmitting}
      >
        <span>Create Event Host Account</span>
        <ArrowRight className="h-4 w-4 ml-1" />
      </Button>
    </form>
  );
}
