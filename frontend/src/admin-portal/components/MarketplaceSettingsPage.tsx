'use client';

import { cloneElement, useId, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ADMIN_MARKETPLACE_SETUP_API as marketplaceApi } from '@/config/endpoints';
import { portalFetch, portalKeys } from '../client';
import s from '../styles/portal.module.css';
import { ConfirmDialog } from './ConfirmDialog';
import { RowActionsMenu } from './RowActions';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';

type HostPricing = { event_price: string; signup_credits: number };
const planAudiences = {
  event_managers: 'Event Managers',
  service_providers: 'Service Providers',
} as const;
type PlanAudience = keyof typeof planAudiences;
type PartnerPlan = {
  id: string;
  name: string;
  audience: PlanAudience;
  price: string;
  billing_period_months: number;
  monthly_quote_limit: number | null;
  listing_placement: string;
  is_published: boolean;
};
type Category = {
  id: string;
  name: string;
  for_event_managers: boolean;
  for_service_providers: boolean;
  is_active: boolean;
};
type MarketplaceSettings = { host_pricing: HostPricing; partner_plans: PartnerPlan[]; categories: Category[] };

const marketplaceSettingsKey = (identity: string) => [...portalKeys.scope(identity), marketplaceApi.ROOT];

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string; required?: boolean }> }) {
  const id = useId();
  return <div className={s.formField}>
    <label htmlFor={id}>{label}{children.props.required && ' *'}</label>
    {cloneElement(children, { id })}
  </div>;
}

function Checkbox({ name, label, checked }: { name: string; label: string; checked?: boolean }) {
  return <div className={s.formField}>
    <label className={s.checkboxLabel}><input type="checkbox" name={name} defaultChecked={checked} />{label}</label>
  </div>;
}

function MarketplaceSettingsForm({ path, method, legend, payload, children, onSaved, onCancel, backLabel }: {
  path: string;
  method: 'POST' | 'PATCH';
  legend: string;
  payload: (fields: FormData) => object;
  children: ReactNode;
  onSaved?: () => void;
  onCancel?: () => void;
  backLabel?: string;
}) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [pendingValues, setPendingValues] = useState<object | null>(null);
  const save = useMutation({
    mutationFn: (values: object) => portalFetch(path, { method, body: JSON.stringify(values) }),
    onSuccess: async () => {
      setPendingValues(null);
      await client.invalidateQueries({ queryKey: marketplaceSettingsKey(identity) });
      onSaved?.();
    },
    onError: () => {
      setPendingValues(null);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingValues(payload(new FormData(event.currentTarget)));
  }

  return <>
    {onCancel && backLabel && <p className={s.backLink}>
      <button type="button" disabled={save.isPending} onClick={onCancel}><ArrowLeft size={15} />{backLabel}</button>
    </p>}
    <Card className={s.card}>
      <form className={s.form} onSubmit={submit}>
        {save.isError && <PortalErrorMessage error={save.error} />}
        {save.isSuccess && <p role="status" className={s.success}>Saved.</p>}
        <fieldset className={s.formSection} disabled={save.isPending}>
          <legend>{legend}</legend>
          {children}
        </fieldset>
        <div className={s.formActions}>
          <button type="submit" className={s.primaryButton} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
          {onCancel && <button type="button" className={s.secondaryButton} disabled={save.isPending} onClick={onCancel}>Cancel</button>}
        </div>
      </form>
    </Card>
    {pendingValues && <ConfirmDialog
      title={method === 'POST' ? `Create ${legend.toLowerCase()}?` : `Save ${legend.toLowerCase()}?`}
      description="Are you sure you want to save these marketplace settings?"
      confirmLabel="Save changes"
      pendingLabel="Saving…"
      pending={save.isPending}
      error={null}
      destructive={false}
      cancel={() => setPendingValues(null)}
      confirm={() => save.mutate(pendingValues)}
    />}
  </>;
}

function PlanEditor({ plan, defaultAudience, onSaved, onCancel }: {
  plan?: PartnerPlan;
  defaultAudience: PlanAudience | '';
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [audience, setAudience] = useState<PlanAudience | ''>(plan?.audience ?? defaultAudience);
  return <MarketplaceSettingsForm path={plan ? marketplaceApi.PARTNER_PLAN(plan.id) : marketplaceApi.PARTNER_PLANS} method={plan ? 'PATCH' : 'POST'} legend="Plan details"
    backLabel="Back to partner plans" onSaved={onSaved} onCancel={onCancel} payload={fields => {
      const quoteLimit = fields.get('monthly_quote_limit');
      return {
        name: fields.get('name'),
        audience: fields.get('audience'),
        price: fields.get('price'),
        billing_period_months: Number(fields.get('billing_period_months')),
        monthly_quote_limit: quoteLimit === '' ? null : Number(quoteLimit),
        listing_placement: fields.get('listing_placement'),
        is_published: fields.has('is_published'),
      };
    }}>
    <div className={s.registrationRow}>
      <Field label="Plan name"><input name="name" defaultValue={plan?.name} maxLength={100} required /></Field>
      <Field label="Available to"><select name="audience" value={audience} onChange={event => setAudience(event.target.value as PlanAudience | '')} required>
        <option value="" disabled>Select a partner type</option>
        {Object.entries(planAudiences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
    </div>
    <div className={s.registrationRow}>
      <Field label="Price per billing period (₹)"><input name="price" type="number" min="0" max="99999999.99" step="0.01" defaultValue={plan?.price ?? '0.00'} required /></Field>
      <Field label="Billing period in months"><input name="billing_period_months" type="number" min="1" step="1" defaultValue={plan?.billing_period_months ?? 1} required /></Field>
    </div>
    <p className={s.help}>Leave the quotation allowance blank for unlimited quotations.</p>
    <div className={s.registrationRow}>
      <Field label="Quotations per plan period">
        <input name="monthly_quote_limit" type="number" min="0" step="1" defaultValue={plan?.monthly_quote_limit ?? ''} />
      </Field>
      <Field label="Listing placement"><select name="listing_placement" defaultValue={plan?.listing_placement ?? 'standard'}>
        <option value="standard">Standard</option>
        <option value="featured">Featured</option>
        <option value="top">Top of category</option>
      </select></Field>
    </div>
    <Checkbox name="is_published" label="Active" checked={plan?.is_published} />
  </MarketplaceSettingsForm>;
}

function CategoryEditor({ category, onSaved, onCancel }: { category?: Category; onSaved: () => void; onCancel: () => void }) {
  return <MarketplaceSettingsForm path={category ? marketplaceApi.SERVICE_OR_SPECIALTY(category.id) : marketplaceApi.SERVICES_AND_SPECIALTIES} method={category ? 'PATCH' : 'POST'} legend="Category details"
    backLabel="Back to services & specialties" onSaved={onSaved} onCancel={onCancel} payload={fields => ({
      name: fields.get('name'),
      for_event_managers: fields.has('for_event_managers'),
      for_service_providers: fields.has('for_service_providers'),
      is_active: fields.has('is_active'),
    })}>
    <Field label="Category name"><input name="name" defaultValue={category?.name} maxLength={120} required /></Field>
    <p className={s.help}>Choose one or both partner types.</p>
    <Checkbox name="for_event_managers" label="Event Managers" checked={category?.for_event_managers} />
    <Checkbox name="for_service_providers" label="Service Providers" checked={category?.for_service_providers} />
    <Checkbox name="is_active" label="Active" checked={category?.is_active ?? true} />
  </MarketplaceSettingsForm>;
}

function HostPricingPage({ pricing }: { pricing: HostPricing }) {
  return <>
    <header className={s.pageHeading}><h1>Host Pricing</h1><p>Manage the per-event fee and free credits for new Hosts.</p></header>
    <MarketplaceSettingsForm path={marketplaceApi.HOST_PRICING} method="PATCH" legend="Event pricing" payload={fields => ({
      event_price: fields.get('event_price'), signup_credits: Number(fields.get('signup_credits')),
    })}>
      <div className={s.registrationRow}>
        <Field label="Price per event (₹)"><input name="event_price" type="number" min="0" max="99999999.99" step="0.01" defaultValue={pricing.event_price} required /></Field>
        <Field label="Free event credits for new Hosts"><input name="signup_credits" type="number" min="0" step="1" defaultValue={pricing.signup_credits} required /></Field>
      </div>
    </MarketplaceSettingsForm>
  </>;
}

function PartnerPlansPage({ plans }: { plans: PartnerPlan[] }) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [planEditor, setPlanEditor] = useState<string | null>(null);
  const [audience, setAudience] = useState<PlanAudience | 'all'>('all');
  const [audienceFilter, setAudienceFilter] = useState<PlanAudience | 'all'>('all');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PartnerPlan | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{ plan: PartnerPlan; action: 'activate' | 'deactivate' } | null>(null);
  const selectedPlan = plans.find(plan => plan.id === planEditor);
  const visiblePlans = plans.filter(plan => audience === 'all' || plan.audience === audience);
  const planAction = useMutation({
    mutationFn: ({ plan, action }: { plan: PartnerPlan; action: 'delete' | 'activate' | 'deactivate' }) => {
      const path = marketplaceApi.PARTNER_PLAN(plan.id);
      return action === 'delete'
        ? portalFetch(path, { method: 'DELETE' })
        : portalFetch(path, { method: 'PATCH', body: JSON.stringify({ is_published: action === 'activate' }) });
    },
    onSuccess: async (_, { plan, action }) => {
      await client.invalidateQueries({ queryKey: marketplaceSettingsKey(identity) });
      setDeleteTarget(null);
      setToggleTarget(null);
      setNotice(`${plan.name} ${action === 'delete' ? 'deleted' : action === 'activate' ? 'activated' : 'deactivated'}.`);
    },
  });

  function openEditor(id: string) {
    setNotice('');
    planAction.reset();
    setPlanEditor(id);
  }

  return <>
    <header className={s.pageHeading}>
      <h1>{planEditor === null ? 'Partner Plans' : selectedPlan ? 'Edit plan' : 'Add plan'}</h1>
      <p>{planEditor === null ? 'Manage subscription plans by partner type.' : 'Set the plan price, limits, and availability.'}</p>
    </header>
    {notice && <p role="status" className={s.success}>{notice}</p>}
    {planAction.isError && !deleteTarget && !toggleTarget && <PortalErrorMessage error={planAction.error} />}
    {planEditor !== null
      ? <PlanEditor key={planEditor} plan={selectedPlan} defaultAudience={audience === 'all' ? '' : audience} onCancel={() => setPlanEditor(null)} onSaved={() => { setPlanEditor(null); setNotice('Partner plan saved.'); }} />
      : <Card className={s.card}>
        <div className={s.cardHeading}>
          <h2>Partner Plans<span>{visiblePlans.length} records</span></h2>
          <button type="button" className={s.primaryButton} disabled={planAction.isPending} onClick={() => openEditor('new')}><Plus size={16} />Add plan</button>
        </div>
        <form className={s.filters} onSubmit={event => { event.preventDefault(); setAudience(audienceFilter); }}>
          <label><span className={s.srOnly}>Partner type</span>
            <select value={audienceFilter} onChange={event => setAudienceFilter(event.target.value as PlanAudience | 'all')}>
              <option value="all">All partner types</option>
              {Object.entries(planAudiences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className={s.primaryButton}>Apply</button>
          <button type="button" className={s.secondaryButton} onClick={() => { setAudienceFilter('all'); setAudience('all'); }}>Clear</button>
        </form>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Plan</th><th>Available to</th><th>Price</th><th>Quote limit per plan period</th><th>Status</th><th className={s.actionColumn}>Actions</th></tr></thead>
            <tbody>
              {visiblePlans.length === 0 && <tr><td colSpan={6} className={s.empty}>No plans for this partner type.</td></tr>}
              {visiblePlans.map(plan => <tr key={plan.id}>
                <td>{plan.name}</td><td>{planAudiences[plan.audience]}</td><td>₹{plan.price} / {plan.billing_period_months} mo</td>
                <td>{plan.monthly_quote_limit === null ? 'Unlimited' : plan.monthly_quote_limit}</td>
                <td><span className={plan.is_published ? s.badgeActive : s.badgeInactive}>{plan.is_published ? 'Active' : 'Inactive'}</span></td>
                <td className={s.actionColumn}>
                  <RowActionsMenu name={`${plan.name} plan for ${planAudiences[plan.audience]}`} disabled={planAction.isPending}>
                    <button role="menuitem" tabIndex={-1} type="button" onClick={() => openEditor(plan.id)}><Pencil size={15} />Edit</button>
                    <button role="menuitem" tabIndex={-1} type="button"
                      onClick={() => { setNotice(''); planAction.reset(); setToggleTarget({ plan, action: plan.is_published ? 'deactivate' : 'activate' }); }}>
                      {plan.is_published ? <><X size={15} />Deactivate</> : <><Check size={15} />Activate</>}
                    </button>
                    <button role="menuitem" tabIndex={-1} type="button" className={s.actionMenuDanger}
                      onClick={() => { setNotice(''); planAction.reset(); setDeleteTarget(plan); }}><Trash2 size={15} />Delete</button>
                  </RowActionsMenu>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </Card>}
    {deleteTarget && <ConfirmDialog title={`Delete ${deleteTarget.name} for ${planAudiences[deleteTarget.audience]}?`}
      description="This permanently removes the plan. If any records use it, you can deactivate it instead."
      confirmLabel="Delete plan" pendingLabel="Deleting…" pending={planAction.isPending} error={planAction.error}
      cancel={() => { planAction.reset(); setDeleteTarget(null); }}
      confirm={() => planAction.mutate({ plan: deleteTarget, action: 'delete' })} />}
    {toggleTarget && <ConfirmDialog
      title={`${toggleTarget.action === 'activate' ? 'Activate' : 'Deactivate'} ${toggleTarget.plan.name}?`}
      description={toggleTarget.action === 'activate'
        ? `Make ${toggleTarget.plan.name} available for ${planAudiences[toggleTarget.plan.audience]} to purchase?`
        : `Deactivate ${toggleTarget.plan.name} so new ${planAudiences[toggleTarget.plan.audience]} cannot select it?`}
      confirmLabel={toggleTarget.action === 'activate' ? 'Activate plan' : 'Deactivate plan'}
      pendingLabel={toggleTarget.action === 'activate' ? 'Activating…' : 'Deactivating…'}
      pending={planAction.isPending}
      error={planAction.error}
      destructive={toggleTarget.action === 'deactivate'}
      cancel={() => { planAction.reset(); setToggleTarget(null); }}
      confirm={() => planAction.mutate(toggleTarget)}
    />}
  </>;
}

function ServicesAndSpecialtiesPage({ categories }: { categories: Category[] }) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [categoryEditor, setCategoryEditor] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [toggleCategory, setToggleCategory] = useState<{ category: Category; active: boolean } | null>(null);
  const defaultFilters = { search: '', partnerType: 'all', status: 'all' } as const;
  const [filterInputs, setFilterInputs] = useState<{ search: string; partnerType: PlanAudience | 'all'; status: string }>(defaultFilters);
  const [filters, setFilters] = useState(filterInputs);
  const statusChange = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => portalFetch<Category>(marketplaceApi.SERVICE_OR_SPECIALTY(id), {
      method: 'PATCH', body: JSON.stringify({ is_active: active }),
    }),
    onSuccess: async () => {
      setToggleCategory(null);
      await client.invalidateQueries({ queryKey: marketplaceSettingsKey(identity) });
    },
  });
  const selectedCategory = categories.find(category => category.id === categoryEditor);
  const normalizedSearch = filters.search.trim().toLowerCase();
  const visibleCategories = categories.filter(category => {
    const matchesPartner = filters.partnerType === 'all' || category[`for_${filters.partnerType}`];
    const matchesStatus = filters.status === 'all' || category.is_active === (filters.status === 'active');
    return category.name.toLowerCase().includes(normalizedSearch) && matchesPartner && matchesStatus;
  });

  function openEditor(id: string) {
    setSaved(false);
    statusChange.reset();
    setCategoryEditor(id);
  }

  return <>
    <header className={s.pageHeading}>
      <h1>{categoryEditor === null ? 'Services & Specialties' : selectedCategory ? 'Edit category' : 'Add category'}</h1>
      <p>{categoryEditor === null ? 'Manage the services and specialties available to each partner type.' : 'Set the category name, partner types, and status.'}</p>
    </header>
    {saved && <p role="status" className={s.success}>Category saved.</p>}
    {statusChange.isError && !toggleCategory && <PortalErrorMessage error={statusChange.error} />}
    {statusChange.isSuccess && <p role="status" className={s.success}>{statusChange.data.name} {statusChange.data.is_active ? 'activated' : 'deactivated'}.</p>}
    {categoryEditor !== null
      ? <CategoryEditor key={categoryEditor} category={selectedCategory} onCancel={() => setCategoryEditor(null)} onSaved={() => { setCategoryEditor(null); setSaved(true); }} />
      : <Card className={s.card}>
        <div className={s.cardHeading}>
          <h2>Services &amp; Specialties<span>{visibleCategories.length} records</span></h2>
          <button type="button" className={s.primaryButton} disabled={statusChange.isPending} onClick={() => openEditor('new')}><Plus size={16} />Add category</button>
        </div>
        <form className={s.filters} role="search" onSubmit={event => { event.preventDefault(); setFilters(filterInputs); }}>
          <label className={s.searchField}><span className={s.srOnly}>Search by name</span><Search size={16} />
            <input type="search" placeholder="Search categories…" value={filterInputs.search} onChange={event => setFilterInputs({ ...filterInputs, search: event.target.value })} />
          </label>
          <label><span className={s.srOnly}>Partner type</span>
            <select value={filterInputs.partnerType} onChange={event => setFilterInputs({ ...filterInputs, partnerType: event.target.value as PlanAudience | 'all' })}>
              <option value="all">All partner types</option>
              {Object.entries(planAudiences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label><span className={s.srOnly}>Category status</span>
            <select value={filterInputs.status} onChange={event => setFilterInputs({ ...filterInputs, status: event.target.value })}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <button type="submit" className={s.primaryButton}>Apply</button>
          <button type="button" className={s.secondaryButton} onClick={() => { setFilterInputs(defaultFilters); setFilters(defaultFilters); }}>Clear</button>
        </form>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Category</th><th>Available to</th><th>Status</th><th className={s.actionColumn}>Actions</th></tr></thead>
            <tbody>
              {visibleCategories.length === 0 && <tr><td colSpan={4} className={s.empty}>No categories match these filters.</td></tr>}
              {visibleCategories.map(category => <tr key={category.id}>
                <td>{category.name}</td>
                <td>{[category.for_event_managers && 'Event Managers', category.for_service_providers && 'Service Providers'].filter(Boolean).join(', ')}</td>
                <td><span className={category.is_active ? s.badgeActive : s.badgeInactive}>{category.is_active ? 'Active' : 'Inactive'}</span></td>
                <td className={s.actionColumn}>
                  <RowActionsMenu name={category.name} disabled={statusChange.isPending}>
                    <button type="button" role="menuitem" tabIndex={-1} onClick={() => openEditor(category.id)}><Pencil size={15} />Edit</button>
                    <button type="button" role="menuitem" tabIndex={-1} className={category.is_active ? s.actionMenuDanger : undefined}
                      onClick={() => { setSaved(false); statusChange.reset(); setToggleCategory({ category, active: !category.is_active }); }}>
                      {category.is_active ? <><X size={15} />Deactivate</> : <><Check size={15} />Activate</>}
                    </button>
                  </RowActionsMenu>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </Card>}
    {toggleCategory && <ConfirmDialog
      title={`${toggleCategory.active ? 'Activate' : 'Deactivate'} ${toggleCategory.category.name}?`}
      description={toggleCategory.active
        ? `Make "${toggleCategory.category.name}" available for partners to select?`
        : `Deactivate "${toggleCategory.category.name}" so partners can no longer choose it?`}
      confirmLabel={toggleCategory.active ? 'Activate category' : 'Deactivate category'}
      pendingLabel={toggleCategory.active ? 'Activating…' : 'Deactivating…'}
      pending={statusChange.isPending}
      error={statusChange.error}
      destructive={!toggleCategory.active}
      cancel={() => { statusChange.reset(); setToggleCategory(null); }}
      confirm={() => statusChange.mutate({ id: toggleCategory.category.id, active: toggleCategory.active })}
    />}
  </>;
}

export function MarketplaceSettingsPage({ section }: { section: 'host-pricing' | 'partner-plans' | 'services-and-specialties' }) {
  const identity = usePortalIdentity();
  const settings = useQuery({ queryKey: marketplaceSettingsKey(identity), queryFn: ({ signal }) => portalFetch<MarketplaceSettings>(marketplaceApi.ROOT, { signal }) });

  if (settings.isPending) return <PortalLoading />;
  if (settings.isError) return <PortalErrorMessage error={settings.error} retry={() => { void settings.refetch(); }} />;

  switch (section) {
    case 'host-pricing': return <HostPricingPage pricing={settings.data.host_pricing} />;
    case 'partner-plans': return <PartnerPlansPage plans={settings.data.partner_plans} />;
    case 'services-and-specialties': return <ServicesAndSpecialtiesPage categories={settings.data.categories} />;
  }
}
