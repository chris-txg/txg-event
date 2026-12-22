'use client';

import { useState, type FormEvent } from 'react';
import type { CustomerProfile } from '@/features/authentication/types/auth.types';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { bffFetch } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { isValidGSTIN } from '@/lib/utils/formValidation';

export function CustomerProfileCard({ profile, onProfileUpdated }: {
  profile: CustomerProfile;
  onProfileUpdated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<{
    company_name: string | null;
    gst_number: string | null;
    city: string | null;
  } | null>(null);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const fields = new FormData(event.currentTarget);
    const company = String(fields.get('company_name') ?? '').trim();
    const gstin = String(fields.get('gst_number') ?? '').trim().toUpperCase();
    const city = String(fields.get('city') ?? '').trim();
    if (gstin && !isValidGSTIN(gstin)) {
      setError('Enter a valid 15-character GSTIN.');
      return;
    }

    setPendingPayload({
      company_name: company || null,
      gst_number: gstin || null,
      city: city || null,
    });
  }

  async function executeSave() {
    if (!pendingPayload) return;
    setSaving(true);
    try {
      const result = await bffFetch(BFF_ENDPOINTS.AUTH.PROFILE_CUSTOMER, {
        method: 'PATCH',
        body: JSON.stringify(pendingPayload),
      });
      if (!result.ok) {
        setError('Unable to save your profile details.');
        setPendingPayload(null);
        return;
      }
      setPendingPayload(null);
      setEditing(false);
      onProfileUpdated();
    } catch {
      setError('Unable to save your profile details.');
      setPendingPayload(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Event Host Profile</CardTitle>
        <CardDescription>Location and optional billing details</CardDescription>
      </CardHeader>
      {error && <Alert variant="error" title="Profile update">{error}</Alert>}
      {editing ? <form onSubmit={save} className="space-y-4">
        <Input name="city" label="City" defaultValue={profile.city ?? ''} maxLength={100} />
        <Input name="company_name" label="Company name" defaultValue={profile.company_name ?? ''} maxLength={255} />
        <Input name="gst_number" label="GSTIN" defaultValue={profile.gst_number ?? ''} maxLength={15} />
        <div className="flex gap-2">
          <Button type="submit" isLoading={saving}>Save details</Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => { setEditing(false); setError(null); }}>Cancel</Button>
        </div>
      </form> : <div className="space-y-4">
        <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-3">
          <div><dt className="text-xs text-stone-500">City</dt><dd>{profile.city || 'Not specified'}</dd></div>
          <div><dt className="text-xs text-stone-500">Company name</dt><dd>{profile.company_name || 'Not specified'}</dd></div>
          <div><dt className="text-xs text-stone-500">GSTIN</dt><dd>{profile.gst_number || 'Not specified'}</dd></div>
        </dl>
        <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>Edit details</Button>
      </div>}

      <ConfirmActionModal
        open={Boolean(pendingPayload)}
        variant="primary"
        title="Save profile details?"
        description="Save your updated Event Host profile information?"
        confirmLabel="Yes, Save Details"
        isLoading={saving}
        onCancel={() => setPendingPayload(null)}
        onConfirm={() => {
          void executeSave();
        }}
      />
    </Card>
  );
}
