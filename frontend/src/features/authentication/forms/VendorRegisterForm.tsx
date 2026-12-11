'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useForm, Controller, type ControllerRenderProps } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { resetSessionQueries } from '@/admin-portal/session-cache';
import {
  partnerSignupSchema,
  PartnerSignupData,
} from '@/features/authentication/schemas/vendor-register.schema';
import { authClientService } from '@/features/authentication/services/authClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { handleFormApiErrors } from '@/features/authentication/utils/error-handler';
import { formatSignupPrice, useSignupOptions } from '@/features/authentication/services/useSignupOptions';
import type { PartnerCategory } from '@/features/authentication/types/auth.types';
import { APP_ROUTES } from '@/config/endpoints';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Store, User, Mail, Lock, MapPin, ArrowRight, ChevronDown, Search, X } from 'lucide-react';
import { scrollToFirstFormError } from '@/lib/utils/formValidation';

function PartnerCategoryDropdown({ categories, categoryLabel, field, invalid }: {
  categories: PartnerCategory[];
  categoryLabel: string;
  field: ControllerRenderProps<PartnerSignupData, 'category_ids'>;
  invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdown = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const selected = categories.filter(category => field.value.includes(category.id));
  const query = search.trim().toLowerCase();
  const visible = categories.filter(category => category.name.toLowerCase().includes(query));

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdown.current?.contains(event.target)) {
        setOpen(false);
        setSearch('');
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, [open]);

  function closeDropdown() {
    setOpen(false);
    setSearch('');
    searchInput.current?.focus();
  }

  return <div ref={dropdown} className="space-y-2"
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      field.onBlur();
      if (event.relatedTarget) {
        setOpen(false);
        setSearch('');
      }
    }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      closeDropdown();
    }}>
    <div className="relative">
      <div data-invalid={invalid}
        className="flex min-h-11 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 text-[#421827] focus-within:outline-2 focus-within:outline-[#762D46] data-[invalid=true]:border-rose-500">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-stone-500" />
        <input
          type="search"
          name={field.name}
          ref={element => { searchInput.current = element; field.ref(element); }}
          aria-labelledby="signup-category-label"
          aria-controls="signup-category-options"
          aria-describedby={invalid ? 'signup-category-help signup-category-error' : 'signup-category-help'}
          aria-invalid={invalid}
          placeholder={`Search ${categoryLabel}`}
          value={search}
          onClick={() => setOpen(true)}
          onChange={event => { setSearch(event.target.value); setOpen(true); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'ArrowDown')) return;
            event.preventDefault();
            setOpen(true);
          }}
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none sm:text-sm"
        />
        <span aria-live="polite" className="shrink-0 text-xs text-stone-600">
          {selected.length > 0 && `${selected.length} selected`}
        </span>
        <button
          type="button"
          aria-label={`${open ? 'Hide' : 'Show'} ${categoryLabel}`}
          aria-expanded={open}
          aria-controls="signup-category-options"
          onClick={() => { if (open) closeDropdown(); else setOpen(true); }}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-[#F4E5EA] focus-visible:outline-2 focus-visible:outline-[#762D46]"
        >
          <ChevronDown aria-hidden="true" className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <div id="signup-category-options" hidden={!open}
        className="mt-1 rounded-xl border border-stone-200 bg-white shadow-lg sm:absolute sm:inset-x-0 sm:top-full sm:z-20">
        <div className="max-h-48 space-y-1 overflow-y-auto overscroll-contain p-2">
          {visible.map(category => <label key={category.id}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-[#421827] hover:bg-[#FBF7F8] focus-within:bg-[#FBF7F8] has-checked:bg-[#F4E5EA]">
            <input
              type="checkbox"
              checked={field.value.includes(category.id)}
              onChange={event => field.onChange(event.currentTarget.checked
                ? [...field.value, category.id]
                : field.value.filter(id => id !== category.id))}
              className="h-4 w-4 shrink-0 accent-[#762D46]"
            />
            {category.name}
          </label>)}
          {!visible.length && <p role="status" className="px-2 py-3 text-sm text-stone-600">No {categoryLabel} match your search.</p>}
        </div>
        <div className="flex justify-end border-t border-stone-100 p-2">
          <Button type="button" size="sm" onClick={closeDropdown}>Done</Button>
        </div>
      </div>
    </div>
    {selected.length > 0 && <ul aria-label={`Selected ${categoryLabel}`} className="flex flex-wrap gap-2">
      {selected.map(category => <li key={category.id}>
        <button
          type="button"
          aria-label={`Remove ${category.name}`}
          onClick={() => {
            field.onChange(field.value.filter(id => id !== category.id));
            searchInput.current?.focus();
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#F4E5EA] px-3 py-1 text-left text-xs font-medium text-[#421827] hover:bg-[#EAD0D9] focus-visible:outline-2 focus-visible:outline-[#762D46]"
        >
          {category.name}
          <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        </button>
      </li>)}
    </ul>}
  </div>;
}

export function PartnerRegisterForm({ userType }: { userType: 'VENDOR' | 'EVENT_MANAGER' }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setUser } = useAuth();
  const [generalError, setGeneralError] = useState<string | null>(null);
  const options = useSignupOptions();
  const isManager = userType === 'EVENT_MANAGER';
  const partnerOptions = options.data?.partners[isManager ? 'event_managers' : 'service_providers'];
  const accountLabel = isManager ? 'Event Manager' : 'Service Provider';
  const categoryLabel = isManager ? 'Specialties' : 'Service categories';

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PartnerSignupData>({
    resolver: zodResolver(partnerSignupSchema),
    defaultValues: {
      business_name: '',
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

      if (res.data?.user) {
        await resetSessionQueries(queryClient);
        setUser(res.data.user);
        reset();
        router.replace(APP_ROUTES.CHOOSE_PLAN);
        router.refresh();
      }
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
              field={field}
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

        {Boolean(partnerOptions?.plans.length) && <div className="rounded-xl border border-stone-200 p-3 text-sm text-[#421827]">
          <h2 className="font-semibold">Available plans</h2>
          <ul className="mt-1 space-y-1 text-xs text-stone-600">
            {partnerOptions?.plans.map(plan => <li key={plan.id}>{plan.name} · {formatSignupPrice(plan.price)} / {plan.billing_period_months === 1 ? 'month' : `${plan.billing_period_months} months`}</li>)}
          </ul>
          <p className="mt-2 text-xs text-stone-500">Choose your plan after signup to open your workspace.</p>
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
