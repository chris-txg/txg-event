import { useId } from 'react';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Select } from '@/components/ui/Select';
import { hostRegisterSchema } from '@/features/authentication/schemas/customer-register.schema';
import { partnerSignupSchema } from '@/features/authentication/schemas/vendor-register.schema';
import { PortalError } from '../client';
import type { EditorData, FieldValue, FormValues } from '../types';
import s from '../styles/portal.module.css';

type Group = 'account' | 'profile';
type FieldRef = { group: Group; name: string; label: string; placeholder?: string };
const account = (name: string, label: string, placeholder?: string): FieldRef => ({ group: 'account', name, label, placeholder });
const profile = (name: string, label: string, placeholder?: string): FieldRef => ({ group: 'profile', name, label, placeholder });

export function prepareAccountProfile(data: EditorData, values: FormValues): FormValues {
  if (data.id || data.resource === 'users') return values;
  const a = values.account, p = values.profile;
  const raw = { ...a, ...p, phone: a.phone_number, password: a.password1, password_confirm: a.password2 };
  const schema = data.resource === 'customers' ? hostRegisterSchema : partnerSignupSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, Record<string, string[]>> = { account: {}, profile: {} };
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      const name = ({ phone: 'phone_number', password: 'password1', password_confirm: 'password2' } as Record<string, string>)[field] ?? field;
      const group = ['first_name', 'last_name', 'username', 'email', 'phone_number', 'password1', 'password2'].includes(name) ? 'account' : 'profile';
      (errors[group][name] ??= []).push(issue.message);
    }
    throw new PortalError(400, { errors });
  }
  const normalized: Record<string, unknown> = parsed.data;
  const next = { ...values, account: { ...a }, profile: { ...p } };
  for (const [name, value] of Object.entries(normalized)) {
    const field = ({ phone: 'phone_number', password: 'password1', password_confirm: 'password2' } as Record<string, string>)[name] ?? name;
    const group = field in a ? 'account' : 'profile';
    next[group][field] = (value ?? '') as FieldValue;
  }
  return next;
}

export function AccountProfileFields({ data, values, change, errorFor, disabled }: {
  data: EditorData; values: FormValues;
  change: (group: string, name: string, value: FieldValue) => void;
  errorFor: (group: string, name: string) => string | null;
  disabled: boolean;
}) {
  const unique = useId();
  const vendor = data.resource === 'vendors';
  const manager = data.resource === 'event-managers';
  const first = account('first_name', vendor ? 'Contact Person First Name' : 'First Name', vendor ? 'Raj' : 'Jane');
  const last = account('last_name', vendor ? 'Contact Person Last Name' : 'Last Name', vendor ? 'Kapoor' : 'Doe');
  const username = account('username', vendor ? 'Account Username' : 'Username', vendor ? 'grand_horizon' : 'janedoe');
  const email = account('email', vendor ? 'Business Email' : 'Email Address', vendor ? 'contact@grandhorizon.com' : 'jane@example.com');
  const phone = account('phone_number', vendor ? 'Contact Phone' : 'Phone Number');
  const city = profile('city', vendor ? 'Operating City' : 'City', 'Bengaluru');
  const rows: FieldRef[][] = vendor ? [
    [profile('business_name', 'Business / Brand Name', 'Grand Horizon Banquets'), profile('category_ids', 'Service categories')],
    [city, phone], [first, last], [username, email],
  ] : [
    ...(manager ? [[profile('business_name', 'Business or Studio Name'), profile('category_ids', 'Specialties')]] : [[profile('company_name', 'Company Name'), profile('gst_number', 'GSTIN')]]),
    [first, last], [username, email], [phone, city],
  ];
  if (!data.id && (vendor || manager)) rows.push([account('plan_id', 'Subscription plan')]);
  if (!data.id) rows.push([account('password1', 'Password'), account('password2', 'Confirm Password')]);
  function render(ref: FieldRef) {
    const definition = data.sections.find(section => section.key === ref.group)?.fields.find(field => field.name === ref.name);
    if (!definition) return null;
    const fieldValue = values[ref.group]?.[ref.name];
    const value = String(fieldValue ?? '');
    const error = errorFor(ref.group, ref.name) ?? undefined;
    const props = { id: `${unique}-${ref.group}-${ref.name}`, name: `${ref.group}.${ref.name}`, label: ref.label, disabled, error };
    if (ref.name === 'phone_number') return <PhoneInput {...props} value={value} onChange={next => change(ref.group, ref.name, next)} />;
    if (ref.name === 'plan_id') return <Select {...props} value={value} options={definition.choices}
      helperText={definition.help_text} onChange={event => change(ref.group, ref.name, event.target.value)} />;
    if (ref.name === 'category_ids') {
      const selected = Array.isArray(fieldValue) ? fieldValue : [];
      return <fieldset className="space-y-2" disabled={disabled}>
        <legend className="text-xs font-semibold uppercase tracking-wider text-[#421827]/80">{ref.label}</legend>
        {definition.choices.map(choice => <label className="flex items-center gap-2 text-sm" key={choice.value}>
          <input type="checkbox" value={choice.value} checked={selected.includes(choice.value)} onChange={event => change(
            ref.group, ref.name, event.target.checked ? [...selected, choice.value] : selected.filter(id => id !== choice.value),
          )} />{choice.label}
        </label>)}
        {!definition.choices.length && <p className="text-sm text-stone-500">No categories are available for this account type.</p>}
        {error && <p role="alert" className={s.fieldError}>{error}</p>}
      </fieldset>;
    }
    return <Input {...props} required={definition.required}
      type={definition.type} value={value} placeholder={ref.placeholder}
      showPasswordToggle={definition.type === 'password'}
      helperText={ref.name === 'password1' ? 'At least 8 characters' : ref.name === 'gst_number' ? 'Format: 2 digits + 10-char PAN + 1 entity + Z + 1 checksum' : undefined}
      autoComplete={definition.type === 'password' ? 'new-password' : 'off'}
      onChange={event => change(ref.group, ref.name, ref.name === 'gst_number' ? event.target.value.toUpperCase() : event.target.value)} />;
  }
  return <div className={s.registrationFields}>
    {data.sections.map(section => errorFor(section.key, '__all__') && <p key={section.key} role="alert" className={s.error}>{errorFor(section.key, '__all__')}</p>)}
    {rows.map((row, index) => <div className={s.registrationRow} key={index}>{row.map(field => <div key={`${field.group}.${field.name}`}>{render(field)}</div>)}</div>)}
  </div>;
}
