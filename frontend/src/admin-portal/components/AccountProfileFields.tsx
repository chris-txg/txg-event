import { useId } from 'react';
import { Building2, User } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Select } from '@/components/ui/Select';
import { b2bRegisterSchema, b2cRegisterSchema } from '@/features/authentication/schemas/customer-register.schema';
import { vendorRegisterSchema, VENDOR_CATEGORIES } from '@/features/authentication/schemas/vendor-register.schema';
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
  const schema = data.resource === 'vendors' ? vendorRegisterSchema : p.customer_type === 'B2B' ? b2bRegisterSchema : b2cRegisterSchema;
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
  if (data.resource === 'customers' && p.customer_type !== 'B2B') {
    next.profile.company_name = ''; next.profile.gst_number = '';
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
  const corporate = values.profile.customer_type === 'B2B';
  const first = account('first_name', vendor ? 'Contact Person First Name' : 'First Name', vendor ? 'Raj' : 'Jane');
  const last = account('last_name', vendor ? 'Contact Person Last Name' : 'Last Name', vendor ? 'Kapoor' : 'Doe');
  const username = account('username', vendor ? 'Account Username' : 'Username', vendor ? 'grand_horizon' : 'janedoe');
  const email = account('email', vendor ? 'Business Email' : corporate ? 'Corporate Email Address' : 'Email Address', vendor ? 'contact@grandhorizon.com' : 'jane@example.com');
  const phone = account('phone_number', vendor ? 'Contact Phone' : 'Phone Number');
  const city = profile('city', vendor ? 'Operating City' : corporate ? 'Headquarters City' : 'City', 'Bengaluru');
  const rows: FieldRef[][] = vendor ? [
    [profile('business_name', 'Business / Brand Name', 'Grand Horizon Banquets'), profile('business_category', 'Service Category')],
    [city, phone], [first, last], [username, email],
  ] : [
    ...(corporate ? [[profile('company_name', 'Registered Company Name', 'Acme Global Events Ltd'), profile('gst_number', 'GSTIN (15 Digits)', '29ABCDE1234F1Z5')]] : []),
    [first, last], [username, email], [phone, city],
  ];
  if (!data.id) rows.push([account('password1', 'Password'), account('password2', 'Confirm Password')]);
  function render(ref: FieldRef) {
    const definition = data.sections.find(section => section.key === ref.group)?.fields.find(field => field.name === ref.name);
    if (!definition) return null;
    const value = String(values[ref.group]?.[ref.name] ?? '');
    const error = errorFor(ref.group, ref.name) ?? undefined;
    const props = { id: `${unique}-${ref.group}-${ref.name}`, name: `${ref.group}.${ref.name}`, label: ref.label, disabled, error };
    if (ref.name === 'phone_number') return <PhoneInput {...props} value={value} onChange={next => change(ref.group, ref.name, next)} />;
    if (ref.name === 'business_category') return <Select {...props} required value={value} options={VENDOR_CATEGORIES} onChange={event => change(ref.group, ref.name, event.target.value)} />;
    return <Input {...props} required={definition.required || (corporate && ['company_name', 'gst_number'].includes(ref.name))}
      type={definition.type} value={value} placeholder={ref.placeholder}
      showPasswordToggle={definition.type === 'password'}
      helperText={ref.name === 'password1' ? 'At least 8 characters' : ref.name === 'gst_number' ? 'Format: 2 digits + 10-char PAN + 1 entity + Z + 1 checksum' : undefined}
      autoComplete={definition.type === 'password' ? 'new-password' : 'off'}
      onChange={event => change(ref.group, ref.name, ref.name === 'gst_number' ? event.target.value.toUpperCase() : event.target.value)} />;
  }
  return <div className={s.registrationFields}>
    {!vendor && !data.id && <div className={s.customerTabs} role="group" aria-label="Customer type">
      {[{ value: 'B2C', label: 'Individual (B2C)', Icon: User }, { value: 'B2B', label: 'Corporate (B2B)', Icon: Building2 }].map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={values.profile.customer_type === value} disabled={disabled} className={values.profile.customer_type === value ? s.customerTabActive : s.customerTab} onClick={() => change('profile', 'customer_type', value)}><Icon size={16} />{label}</button>)}
    </div>}
    {data.sections.map(section => errorFor(section.key, '__all__') && <p key={section.key} role="alert" className={s.error}>{errorFor(section.key, '__all__')}</p>)}
    {errorFor('profile', 'customer_type') && <p className={s.fieldError}>{errorFor('profile', 'customer_type')}</p>}
    {rows.map((row, index) => <div className={s.registrationRow} key={index}>{row.map(field => <div key={`${field.group}.${field.name}`}>{render(field)}</div>)}</div>)}
  </div>;
}
