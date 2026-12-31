'use client';

import { useId, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Input } from '@/components/ui/Input';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { PartnerCategoryDropdown } from '@/features/authentication/components/PartnerCategoryDropdown';
import { PARTNER_DESCRIPTION_NUMBER_ERROR, PARTNER_DESCRIPTION_NUMBER_PATTERN } from '@/features/authentication/schemas/vendor-register.schema';
import { useSignupOptions, type SignupPartnerType } from '@/features/authentication/services/useSignupOptions';
import type { PartnerCategory, VendorProfile } from '@/features/authentication/types/auth.types';
import { bffFetch } from '@/lib/api/bff-client';
import { FORM_INPUT_BASE, FORM_INPUT_VALID, isValidGSTIN } from '@/lib/utils/formValidation';

type Props = {
  profile: Pick<VendorProfile, 'business_name' | 'city' | 'categories' | 'description' | 'gst_number'>;
  audience: SignupPartnerType;
  onProfileUpdated: () => Promise<void>;
};

export function PartnerBusinessProfileEditor({ profile, audience, onProfileUpdated }: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const isManager = audience === 'event_managers';
  const categoryLabel = isManager ? 'Specialties' : 'Service categories';

  async function executeSave() {
    if (!pendingPayload) return;
    setSaving(true);
    try {
      const endpoint = isManager ? BFF_ENDPOINTS.AUTH.PROFILE_EVENT_MANAGER : BFF_ENDPOINTS.AUTH.PROFILE_VENDOR;
      const result = await bffFetch(endpoint, { method: 'PATCH', body: JSON.stringify(pendingPayload) });
      if (!result.ok) {
        const errors = result.error as Record<string, unknown> | null;
        const message = errors?.detail ?? errors?.gst_number ?? errors?.description ?? errors?.category_ids;
        const messageText = Array.isArray(message) ? message.join(' ') : message;
        setError(typeof messageText === 'string' ? messageText : 'Unable to save your business profile.');
        setPendingPayload(null);
        return;
      }
      await onProfileUpdated();
      setPendingPayload(null);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return <Card>
    <CardHeader><CardTitle>Business Details</CardTitle></CardHeader>
    {error && <Alert title="Profile update failed">{error}</Alert>}
    {editing ? <BusinessProfileForm profile={profile} audience={audience} categoryLabel={categoryLabel} saving={saving}
      onCancel={() => { setEditing(false); setError(''); }}
      onSubmit={async (event, availableCategories, selectedIds) => {
        event.preventDefault();
        setError('');
        const values = new FormData(event.currentTarget);
        const business_name = String(values.get('business_name') ?? '').trim();
        const city = String(values.get('city') ?? '').trim();
        const gst_number = String(values.get('gst_number') ?? '').trim().toUpperCase();
        const description = String(values.get('description') ?? '').trim();
        if (!business_name || !city) {
          setError('Enter your business name and city.');
          return;
        }
        if (gst_number && !isValidGSTIN(gst_number)) {
          setError('Enter a valid 15-character GSTIN (e.g. 27AABCU9603R1ZM), or leave it blank.');
          return;
        }
        if (PARTNER_DESCRIPTION_NUMBER_PATTERN.test(description)) {
          setError(PARTNER_DESCRIPTION_NUMBER_ERROR);
          return;
        }
        const activeIds = new Set(availableCategories.map(category => category.id));
        const selected = selectedIds.filter(id => activeIds.has(id));
        const previous = profile.categories.filter(category => activeIds.has(category.id)).map(category => category.id);
        const categoriesChanged = selected.length !== previous.length || selected.some(id => !previous.includes(id));
        if (categoriesChanged && !selected.length) {
          setError('Select at least one category.');
          return;
        }
        setPendingPayload({
          business_name,
          city,
          gst_number: gst_number || null,
          ...(description !== (profile.description ?? '').trim() ? { description } : {}),
          ...(categoriesChanged ? { category_ids: selected } : {}),
        });
      }}
    /> : <div className="space-y-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-stone-600">Business name</dt><dd className="font-medium text-[#2E101B]">{profile.business_name}</dd></div>
        <div><dt className="text-stone-600">City</dt><dd className="font-medium text-[#2E101B]">{profile.city}</dd></div>
        <div>
          <dt className="text-stone-600">GSTIN</dt>
          <dd className={profile.gst_number ? 'font-mono font-semibold text-[#2E101B]' : 'text-stone-500'}>
            {profile.gst_number || 'Not specified'}
          </dd>
        </div>
        <div className="sm:col-span-3"><dt className="text-stone-600">{categoryLabel}</dt><dd className="font-medium text-[#2E101B]">{profile.categories.map(category => category.name).join(', ') || 'None selected'}</dd></div>
        <div className="sm:col-span-3"><dt className="text-stone-600">Brief description</dt><dd className="whitespace-pre-wrap wrap-break-word">{profile.description || 'Not provided'}</dd></div>
      </dl>
      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>Edit business details</Button>
    </div>}

    <ConfirmActionModal
      open={Boolean(pendingPayload)}
      variant="primary"
      title="Save business details?"
      description="Save your updated business profile details? Changes will be visible to event hosts."
      confirmLabel="Yes, Save Details"
      isLoading={saving}
      onCancel={() => setPendingPayload(null)}
      onConfirm={() => {
        void executeSave();
      }}
    />
  </Card>;
}

function BusinessProfileForm({ profile, audience, categoryLabel, saving, onCancel, onSubmit }: Pick<Props, 'profile' | 'audience'> & {
  categoryLabel: string;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>, categories: PartnerCategory[], selectedIds: string[]) => Promise<void>;
}) {
  const labelId = useId();
  const descriptionId = useId();
  const [selectedIds, setSelectedIds] = useState(() => profile.categories.map(category => category.id));
  const options = useSignupOptions();
  const categories = options.data?.partners[audience].categories ?? [];

  return <form onSubmit={event => { void onSubmit(event, categories, selectedIds); }} className="space-y-4">
    <Input name="business_name" label="Business name" defaultValue={profile.business_name} maxLength={255} required />
    <Input name="city" label="City" defaultValue={profile.city} maxLength={100} required />
    <div>
      <Input
        name="gst_number"
        label="GSTIN (optional)"
        defaultValue={profile.gst_number ?? ''}
        maxLength={15}
        placeholder="e.g. 27AABCU9603R1ZM"
        className="uppercase font-mono"
      />
      <p className="mt-1 text-xs text-stone-500">
        Required if you want to charge GST (CGST + SGST / IGST) on structured quotations.
      </p>
    </div>
    <div className="space-y-1.5">
      <label htmlFor={descriptionId} className="block text-xs font-semibold uppercase tracking-wider text-[#421827]/80">Brief description (optional)</label>
      <textarea id={descriptionId} name="description" rows={4} defaultValue={profile.description ?? ''}
        placeholder="Tell clients about yourself and your services."
        aria-describedby={`${descriptionId}-help`}
        className={`${FORM_INPUT_BASE} ${FORM_INPUT_VALID} resize-y`} />
      <p id={`${descriptionId}-help`} className="text-xs text-stone-500">Numbers and phone numbers are not allowed.</p>
    </div>
    {options.isPending && <p role="status" className="text-sm text-stone-600">Loading categories…</p>}
    {options.isError && <Alert variant="warning">
      Unable to load categories. <Button type="button" variant="outline" size="sm" onClick={() => { void options.refetch(); }}>Retry</Button>
    </Alert>}
    {categories.length > 0 && <fieldset className="space-y-2">
      <legend id={labelId} className="text-sm font-medium">{categoryLabel}</legend>
      <PartnerCategoryDropdown
        categories={categories}
        categoryLabel={categoryLabel.toLowerCase()}
        value={selectedIds}
        onChange={setSelectedIds}
        labelledBy={labelId}
      />
    </fieldset>}
    <div className="flex gap-2">
      <Button type="submit" isLoading={saving}>Save details</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}
