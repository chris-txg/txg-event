'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { BackButton } from '@/components/ui/BackButton';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { PortalError, errorText, portalFetch, portalKeys } from '../client';
import { resourceApi, resourceUrl } from '../config';
import type { EditorData, FieldValue, FormValues, PortalField, ResourceKey } from '../types';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';
import { AccountProfileFields, prepareAccountProfile } from './AccountProfileFields';
import { ConfirmDialog } from './ConfirmDialog';
import s from '../styles/portal.module.css';

const USER_EDIT_FIELDS = new Set(['username', 'email', 'first_name', 'last_name', 'is_active']);
const USER_CREATE_FIELDS = new Set(['username', 'email', 'first_name', 'last_name', 'phone_number', 'password1', 'password2']);
const READ_ONLY_USER_EDIT_FIELDS = new Set(['username', 'email']);

function initialValues(data: EditorData): FormValues {
  const values: FormValues = Object.fromEntries(data.sections.map(section => [section.key, Object.fromEntries(section.fields.map(field => [field.name, field.value]))]));
  return values;
}
function valuesForSave(data: EditorData, values: FormValues): FormValues {
  const prepared = prepareAccountProfile(data, values);
  if (data.resource !== 'users' || data.id) return prepared;
  return {
    ...prepared,
    account: Object.fromEntries(Object.entries(prepared.account ?? {}).filter(([name]) => USER_CREATE_FIELDS.has(name))),
  };
}
function errorsFor(error: Error | null, section: string, name: string): string | null {
  if (!(error instanceof PortalError) || !error.payload || typeof error.payload !== 'object') return null;
  const groups = (error.payload as { errors?: Record<string, Record<string, unknown>> }).errors;
  return groups?.[section]?.[name] ? errorText(groups[section][name]) : null;
}
function Field({ field, section, value, change, error, disabled }: { field: PortalField; section: string; value: FieldValue; change: (value: FieldValue) => void; error: string | null; disabled: boolean }) {
  const uniqueId = useId();
  const id = `${uniqueId}-portal-${section}-${field.name}`;
  const help = `${id}-help`, issue = `${id}-error`;
  const props = { id, name: `${section}.${field.name}`, required: field.required, disabled, 'aria-invalid': Boolean(error), 'aria-describedby': [field.help_text ? help : '', error ? issue : ''].filter(Boolean).join(' ') || undefined };
  let input;
  if (field.type === 'checkbox') input = <input {...props} type="checkbox" checked={Boolean(value)} onChange={event => change(event.target.checked)} />;
  else if (field.type === 'select' || field.type === 'multiselect') input = <select {...props} multiple={field.type === 'multiselect'} value={value as string | string[]} onChange={event => change(field.type === 'multiselect' ? Array.from(event.target.selectedOptions).map(option => option.value) : event.target.value)}>{field.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select>;
  else if (field.type === 'textarea') input = <textarea {...props} rows={4} value={String(value)} onChange={event => change(event.target.value)} />;
  else input = <input {...props} type={field.type} step={field.type === 'number' ? 'any' : undefined} value={String(value)} autoComplete={field.type === 'password' ? 'new-password' : undefined} onChange={event => change(event.target.value)} />;
  return <div className={`${s.formField} ${field.name === 'phone_number' ? s.userPhoneField : ''} ${error ? s.invalidField : ''}`}><label htmlFor={id} className={field.type === 'checkbox' ? s.checkboxLabel : undefined}>{field.type === 'checkbox' && input}<span>{field.label}{field.required && field.type !== 'checkbox' ? ' *' : ''}</span></label>{field.type !== 'checkbox' && input}{field.help_text && <p id={help} className={s.help}>{field.help_text}</p>}{error && <p id={issue} className={s.fieldError}>{error}</p>}</div>;
}

function EditorForm({ data }: { data: EditorData }) {
  const identity = usePortalIdentity();
  const router = useRouter();
  const client = useQueryClient();
  const [values, setValues] = useState(() => initialValues(data));
  const [notice, setNotice] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const save = useMutation({
    mutationFn: () => portalFetch<EditorData>(resourceApi(data.resource, data.id ?? undefined), { method: data.id ? 'PATCH' : 'POST', body: JSON.stringify(valuesForSave(data, values)) }),
    onSuccess: result => {
      setConfirmSave(false);
      setValues(initialValues(result)); setNotice('Changes saved successfully.');
      client.setQueryData([...portalKeys.scope(identity), 'editor', result.resource, result.id], result);
      void client.invalidateQueries({ queryKey: portalKeys.scope(identity) });
      if (result.account?.id === identity) void client.invalidateQueries({ queryKey: portalKeys.session });
      if (!data.id && result.id) router.replace(resourceUrl(result.resource, result.id));
      else if (data.id) router.replace(resourceUrl(data.resource));
    },
    onError: () => {
      setConfirmSave(false);
    },
  });
  useEffect(() => {
    if (!save.error) return;
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus();
  }, [save.error]);
  const busy = save.isPending;
  return <><div className={s.pageHeading}><h1>{data.id ? 'Edit' : 'Add'} {data.singular}</h1><p>{data.id ? 'Update account information and profile details.' : 'The account holder must verify their email before signing in.'}</p></div><p className={s.backLink}><BackButton fallbackHref={resourceUrl(data.resource, data.id ?? undefined)} className="inline-flex items-center gap-1.5 text-inherit hover:underline"><ArrowLeft size={15} />Back</BackButton></p>
    {notice && <div className={s.success} role="status">{notice}</div>}
    <Card className={s.card}>{!data.editable ? <><p className={s.muted}>Only a superuser can edit this privileged account.</p><dl className={s.details}>{data.details.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl></> : <form ref={formRef} className={s.form} noValidate onSubmit={event => { event.preventDefault(); setNotice(''); setConfirmSave(true); }}>
      {save.error && <div className={s.error} role="alert">{save.error instanceof PortalError && save.error.status === 400 ? 'Please correct the highlighted fields.' : save.error.message}</div>}
      {data.resource === 'users' ? data.sections.map(section => <fieldset className={`${s.formSection} ${!data.id ? s.userCreateSection : ''}`} key={section.key} disabled={busy}><legend>{section.title}</legend>{errorsFor(save.error, section.key, '__all__') && <div className={s.error} role="alert">{errorsFor(save.error, section.key, '__all__')}</div>}{section.fields.filter(field => data.id ? USER_EDIT_FIELDS.has(field.name) : USER_CREATE_FIELDS.has(field.name)).map(field => <Field key={field.name} field={field.name === 'phone_number' && !field.required ? { ...field, label: `${field.label} (optional)` } : field} section={section.key} value={values[section.key]?.[field.name] ?? field.value} change={value => setValues(current => ({ ...current, [section.key]: { ...current[section.key], [field.name]: value } }))} error={errorsFor(save.error, section.key, field.name)} disabled={busy || (Boolean(data.id) && READ_ONLY_USER_EDIT_FIELDS.has(field.name))} />)}</fieldset>) : <AccountProfileFields data={data} values={values} disabled={busy}
        change={(section, name, value) => setValues(current => ({ ...current, [section]: { ...current[section], [name]: value } }))}
        errorFor={(section, name) => errorsFor(save.error, section, name)} />}
      <div className={s.formActions}><button className={s.primaryButton} type="submit" disabled={busy}>{save.isPending ? 'Saving...' : data.id ? 'Save changes' : `Add ${data.singular}`}</button><BackButton className={s.secondaryButton} fallbackHref={resourceUrl(data.resource, data.id ?? undefined)}>Cancel</BackButton></div>
    </form>}</Card>
    {confirmSave && <ConfirmDialog
      title={data.id ? `Save changes to ${data.singular}?` : `Create new ${data.singular}?`}
      description={data.id ? `Are you sure you want to save these updates to this ${data.singular.toLowerCase()}?` : `Are you sure you want to create this new ${data.singular.toLowerCase()} account?`}
      confirmLabel={data.id ? 'Save changes' : `Add ${data.singular}`}
      pendingLabel="Saving…"
      pending={save.isPending}
      error={null}
      destructive={false}
      cancel={() => setConfirmSave(false)}
      confirm={() => save.mutate()}
    />}
  </>;
}

export function ResourceEditor({ resource, id }: { resource: ResourceKey; id?: string }) {
  const identity = usePortalIdentity();
  const query = useQuery({ queryKey: [...portalKeys.scope(identity), 'editor', resource, id ?? 'new'], queryFn: ({ signal }) => portalFetch<EditorData>(`${resourceApi(resource, id)}${id ? '' : '/schema'}`, { signal }) });
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  return <EditorForm key={`${resource}-${id ?? 'new'}`} data={query.data} />;
}
