'use client';

import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { useSignupOptions, type SignupPartnerType } from '@/features/authentication/services/useSignupOptions';
import type { PartnerCategory } from '@/features/authentication/types/auth.types';
import { bffFetch } from '@/lib/api/bff-client';

type Props = {
  profile: { business_name: string; city: string; categories: PartnerCategory[] };
  audience: SignupPartnerType;
  onProfileUpdated: () => Promise<void>;
};

export function PartnerBusinessProfileEditor({ profile, audience, onProfileUpdated }: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isManager = audience === 'event_managers';

  return <Card>
    <CardHeader><CardTitle>{isManager ? 'Event Manager Profile' : 'Business Details'}</CardTitle></CardHeader>
    {error && <Alert title="Profile update failed">{error}</Alert>}
    {editing ? <BusinessProfileForm profile={profile} audience={audience} saving={saving}
      onCancel={() => { setEditing(false); setError(''); }}
      onSubmit={async (event, availableCategories) => {
        event.preventDefault();
        setError('');
        const values = new FormData(event.currentTarget);
        const business_name = String(values.get('business_name') ?? '').trim();
        const city = String(values.get('city') ?? '').trim();
        if (!business_name || !city) {
          setError('Enter your business name and city.');
          return;
        }
        const selected = values.getAll('category_ids').map(String);
        const activeIds = new Set(availableCategories.map(category => category.id));
        const previous = profile.categories.filter(category => activeIds.has(category.id)).map(category => category.id);
        const categoriesChanged = selected.length !== previous.length || selected.some(id => !previous.includes(id));
        if (categoriesChanged && !selected.length) {
          setError('Select at least one category.');
          return;
        }
        setSaving(true);
        try {
          const endpoint = isManager ? BFF_ENDPOINTS.AUTH.PROFILE_EVENT_MANAGER : BFF_ENDPOINTS.AUTH.PROFILE_VENDOR;
          const payload = { business_name, city, ...(categoriesChanged ? { category_ids: selected } : {}) };
          const result = await bffFetch(endpoint, { method: 'PATCH', body: JSON.stringify(payload) });
          if (!result.ok) {
            const errors = result.error as Record<string, unknown> | null;
            const message = errors?.detail ?? errors?.category_ids;
            setError(typeof message === 'string' ? message : 'Unable to save your business profile.');
            return;
          }
          await onProfileUpdated();
          setEditing(false);
        } finally {
          setSaving(false);
        }
      }}
    /> : <div className="space-y-4">
      {isManager && <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-stone-600">Business name</dt><dd>{profile.business_name}</dd></div>
        <div><dt className="text-stone-600">City</dt><dd>{profile.city}</dd></div>
        <div><dt className="text-stone-600">Specialties</dt><dd>{profile.categories.map(category => category.name).join(', ') || 'None selected'}</dd></div>
      </dl>}
      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>Edit business details</Button>
    </div>}
  </Card>;
}

function BusinessProfileForm({ profile, audience, saving, onCancel, onSubmit }: Pick<Props, 'profile' | 'audience'> & {
  saving: boolean;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>, categories: PartnerCategory[]) => Promise<void>;
}) {
  const options = useSignupOptions();
  const categories = options.data?.partners[audience].categories ?? [];

  return <form onSubmit={event => { void onSubmit(event, categories); }} className="space-y-4">
    <Input name="business_name" label="Business name" defaultValue={profile.business_name} maxLength={255} required />
    <Input name="city" label="City" defaultValue={profile.city} maxLength={100} required />
    {options.isPending && <p role="status" className="text-sm text-stone-600">Loading categories…</p>}
    {options.isError && <Alert variant="warning">
      Unable to load categories. <Button type="button" variant="outline" size="sm" onClick={() => { void options.refetch(); }}>Retry</Button>
    </Alert>}
    {categories.length > 0 && <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{audience === 'event_managers' ? 'Specialties' : 'Service categories'}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {categories.map(category => <label key={category.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="category_ids" value={category.id}
            defaultChecked={profile.categories.some(item => item.id === category.id)} className="accent-[#762D46]" />
          {category.name}
        </label>)}
      </div>
    </fieldset>}
    <div className="flex gap-2">
      <Button type="submit" isLoading={saving}>Save details</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}
