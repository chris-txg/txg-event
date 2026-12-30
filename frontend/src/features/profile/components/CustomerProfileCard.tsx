'use client';

import { useState, type FormEvent } from 'react';
import type { CustomerProfile } from '@/features/authentication/types/auth.types';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { bffFetch } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { isValidGSTIN } from '@/lib/utils/formValidation';
import { User, MapPin, Building2, FileText, Pencil } from 'lucide-react';

export function CustomerProfileCard({
  profile,
  onProfileUpdated,
}: {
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
    <div className="profile-glass-card rounded-2xl overflow-hidden flex flex-col justify-between h-full w-full">
      <div>
        <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3 pb-4 border-b border-[#F2E6EB]">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F7E8EE] to-[#FDF3E3] border border-[#EBD5DF] text-[#762D46] flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#2E101B] tracking-tight">
                Event Host Profile
              </h2>
              <p className="text-xs text-[#6B5A62] mt-0.5">
                Location and optional billing details
              </p>
            </div>
          </div>

          {error && (
            <Alert variant="error" title="Profile update">
              {error}
            </Alert>
          )}

          {editing ? (
            <form id="customer-profile-form" onSubmit={save} className="space-y-4">
              <Input
                name="city"
                label="City"
                defaultValue={profile.city ?? ''}
                maxLength={100}
              />
              <Input
                name="company_name"
                label="Company name"
                defaultValue={profile.company_name ?? ''}
                maxLength={255}
              />
              <Input
                name="gst_number"
                label="GSTIN"
                defaultValue={profile.gst_number ?? ''}
                maxLength={15}
              />
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="auth-cta-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {saving && <Spinner size="sm" />}
                  <span>Save details</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setError(null);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#E2D0D9] hover:bg-stone-50 text-xs font-semibold text-[#5F4F56] transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <dl className="space-y-2.5">
              <div className="profile-detail-tile p-3.5 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8] flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-100 text-[#762D46] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8B7680]">
                    City
                  </dt>
                  <dd
                    className={`text-sm mt-0.5 truncate ${
                      profile.city
                        ? 'font-bold text-[#2E101B]'
                        : 'font-medium text-[#75666D]'
                    }`}
                  >
                    {profile.city || 'Not specified'}
                  </dd>
                </div>
              </div>

              <div className="profile-detail-tile p-3.5 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8] flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8B7680]">
                    Company name
                  </dt>
                  <dd
                    className={`text-sm mt-0.5 truncate ${
                      profile.company_name
                        ? 'font-bold text-[#2E101B]'
                        : 'font-medium text-[#75666D]'
                    }`}
                  >
                    {profile.company_name || 'Not specified'}
                  </dd>
                </div>
              </div>

              <div className="profile-detail-tile p-3.5 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8] flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-lg bg-fuchsia-50 border border-fuchsia-100 text-[#6F2C74] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8B7680]">
                    GSTIN
                  </dt>
                  <dd
                    className={`text-sm mt-0.5 tabular-nums truncate ${
                      profile.gst_number
                        ? 'font-bold text-[#2E101B]'
                        : 'font-medium text-[#75666D]'
                    }`}
                  >
                    {profile.gst_number || 'Not specified'}
                  </dd>
                </div>
              </div>
            </dl>
          )}
        </div>
      </div>

      {!editing && (
        <div className="px-6 py-4 bg-[#FCF8FA]/85 border-t border-[#F2E6EB]">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-[#FAF0F4] border border-[#E2C5D2] text-xs font-bold text-[#762D46] shadow-xs transition-all cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit details</span>
          </button>
        </div>
      )}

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
    </div>
  );
}
