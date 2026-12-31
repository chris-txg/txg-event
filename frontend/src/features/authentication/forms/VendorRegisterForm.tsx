'use client';

import React, { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import {
  partnerSignupSchema,
  PartnerSignupData,
} from '@/features/authentication/schemas/vendor-register.schema';
import { authClientService } from '@/features/authentication/services/authClientService';
import { handleFormApiErrors } from '@/features/authentication/utils/error-handler';
import { formatSignupPrice, useSignupOptions } from '@/features/authentication/services/useSignupOptions';
import { PartnerCategoryDropdown } from '@/features/authentication/components/PartnerCategoryDropdown';
import { APP_ROUTES } from '@/config/endpoints';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Store, User, Mail, Lock, MapPin, ArrowRight } from 'lucide-react';
import { FORM_INPUT_BASE, FORM_INPUT_INVALID, FORM_INPUT_VALID, scrollToFirstFormError } from '@/lib/utils/formValidation';

export function PartnerRegisterForm({ userType }: { userType: 'VENDOR' | 'EVENT_MANAGER' }) {
  const router = useRouter();
  const [generalError, setGeneralError] = useState<string | null>(null);
  const options = useSignupOptions();
  const isManager = userType === 'EVENT_MANAGER';
  const partnerOptions = options.data?.partners[isManager ? 'event_managers' : 'service_providers'];
  const automaticPlan = partnerOptions?.automatic_plan;
  const otherPlans = partnerOptions?.plans.filter(plan => plan.id !== automaticPlan?.id) ?? [];
  const accountLabel = isManager ? 'Event Manager' : 'Service Provider';
  const categoryLabel = isManager ? 'Specialties' : 'Service categories';

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PartnerSignupData>({
    resolver: zodResolver(partnerSignupSchema),
    defaultValues: {
      business_name: '',
      description: '',
      category_ids: [],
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

  const onSubmit = async (data: PartnerSignupData) => {
    setGeneralError(null);
    try {
      const res = await authClientService.registerPartner(data, userType);

      if (!res.ok) {
        handleFormApiErrors<PartnerSignupData>(res.error, setError, setGeneralError);
        return;
      }

      router.replace(APP_ROUTES.VERIFY_EMAIL);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Network error. Please try again.');
    }
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Create {accountLabel} Account</CardTitle>
        <CardDescription>
          {isManager ? 'Plan and coordinate events for clients.' : 'Offer your services to Hosts and Event Managers.'}
        </CardDescription>
      </CardHeader>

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

        {/* Business details */}
        <Input
            label="Business or Studio Name"
            required
            placeholder="Grand Horizon Banquets"
            startIcon={<Store className="h-4 w-4" />}
            error={errors.business_name?.message}
            {...register('business_name')}
        />

        <fieldset className="space-y-2" aria-describedby="signup-category-help">
          <legend id="signup-category-label" className="text-xs font-semibold uppercase tracking-wider text-[#421827]/80">{categoryLabel}</legend>
          <p id="signup-category-help" className="text-xs text-stone-500">Choose one or more.</p>
          {options.isPending && <p role="status" className="text-sm text-stone-500">Loading categories…</p>}
          {options.isError && <Alert title="Unable to load categories">
            <Button type="button" size="sm" variant="outline" onClick={() => { void options.refetch(); }}>Try again</Button>
          </Alert>}
          {partnerOptions && (partnerOptions.categories.length ? <Controller name="category_ids" control={control} render={({ field }) => (
            <PartnerCategoryDropdown
              categories={partnerOptions.categories}
              categoryLabel={categoryLabel.toLowerCase()}
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              inputRef={field.ref}
              labelledBy="signup-category-label"
              describedBy={errors.category_ids ? 'signup-category-help signup-category-error' : 'signup-category-help'}
              invalid={Boolean(errors.category_ids)}
            />
          )} /> : <p className="text-sm text-stone-500">No {categoryLabel.toLowerCase()} are currently available.</p>)}
          {errors.category_ids?.message && <p id="signup-category-error" role="alert" className="text-xs text-rose-600">{errors.category_ids.message}</p>}
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Operating City"
            required
            placeholder="Mumbai, Delhi NCR, Bangalore..."
            startIcon={<MapPin className="h-4 w-4" />}
            error={errors.city?.message}
            {...register('city')}
          />
          <Controller
            name="phone"
            control={control}
            render={({ field }) => (
              <PhoneInput
                label="Contact Phone"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.phone?.message}
              />
            )}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-description" className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80">Brief Description (optional)</label>
          <textarea
            id="signup-description"
            rows={4}
            placeholder="Tell clients about yourself, your experience and the services you offer."
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? 'signup-description-help signup-description-error' : 'signup-description-help'}
            className={`${FORM_INPUT_BASE} ${errors.description ? FORM_INPUT_INVALID : FORM_INPUT_VALID} resize-y`}
            {...register('description')}
          />
          <p id="signup-description-help" className="text-xs text-stone-500">This description will appear on your public marketplace profile. Numbers and phone numbers are not allowed.</p>
          {errors.description?.message && <p id="signup-description-error" role="alert" className="text-xs text-rose-600">{errors.description.message}</p>}
        </div>

        {/* Contact person details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Contact Person First Name"
            required
            placeholder="Raj"
            startIcon={<User className="h-4 w-4" />}
            error={errors.first_name?.message}
            {...register('first_name')}
          />
          <Input
            label="Contact Person Last Name"
            required
            placeholder="Kapoor"
            startIcon={<User className="h-4 w-4" />}
            error={errors.last_name?.message}
            {...register('last_name')}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Account Username"
            required
            placeholder="grand_horizon"
            error={errors.username?.message}
            {...register('username')}
          />
          <Input
            label="Business Email"
            required
            type="email"
            placeholder="contact@grandhorizon.com"
            startIcon={<Mail className="h-4 w-4" />}
            error={errors.email?.message}
            {...register('email')}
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

        {automaticPlan && (
          <div className="rounded-xl border border-stone-200 p-3 text-sm text-[#421827]">
            <h2 className="font-semibold">{automaticPlan.name} plan · Free</h2>
            <p className="mt-1 text-xs text-stone-600">
              {automaticPlan.quotation_credits === null
                ? 'Includes unlimited quotation credits.'
                : `Includes ${automaticPlan.quotation_credits} quotation credits.`}
              {' Your plan is activated automatically.'}
            </p>
          </div>
        )}
        {otherPlans.length > 0 && <div className="rounded-xl border border-stone-200 p-3 text-sm text-[#421827]">
          <h2 className="font-semibold">{automaticPlan ? 'Other plans' : 'Plans'}</h2>
          <ul className="mt-1 space-y-1 text-xs text-stone-600">
            {otherPlans.map(plan => (
              <li key={plan.id}>
                {plan.name} · {formatSignupPrice(plan.price)} / {plan.billing_period_months === 1 ? 'month' : `${plan.billing_period_months} months`}
                {partnerOptions?.paid_plans_coming_soon && Number(plan.price) > 0 && ' · Coming Soon'}
              </li>
            ))}
          </ul>
          {!automaticPlan && !partnerOptions?.paid_plans_coming_soon && (
            <p className="mt-2 text-xs text-stone-500">Choose your plan after signup to open your workspace.</p>
          )}
        </div>}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full mt-2"
          isLoading={isSubmitting}
          disabled={options.isError || !partnerOptions?.categories.length}
        >
          <span>Create {accountLabel} Account</span>
          <ArrowRight className="h-4 w-4 ml-1" />
        </Button>
      </form>
    </Card>
  );
}
