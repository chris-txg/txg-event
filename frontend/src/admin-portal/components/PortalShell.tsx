'use client';

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CalendarRange, ChevronDown, LayoutDashboard, Users, Store, Shield, X, MessagesSquare, ClipboardList, ListChecks, Tags, CreditCard, TicketPercent, ChartNoAxesCombined, History, Settings } from 'lucide-react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isAdminPortalUser, postLoginDestination } from '../login-routing';
import { resetSessionQueries } from '../session-cache';
import { APP_ROUTES } from '@/config/endpoints';
import { modules, portalAlternateLogin, portalLogin, portalRoot, portalSections, resourceUrl, type PortalSectionKey } from '../config';
import { PortalError, portalFetch, portalKeys } from '../client';
import type { PortalUser } from '../types';
import s from '../styles/portal.module.css';

const PortalIdentity = createContext('');
const accountIcons = { users: Shield, customers: Users, 'event-managers': Calendar, vendors: Store };
const marketplaceNavigation = [
  { title: 'Event Host Pricing', href: APP_ROUTES.ADMIN_PORTAL_HOST_PRICING, Icon: TicketPercent },
  { title: 'Partner Plans', href: APP_ROUTES.ADMIN_PORTAL_PARTNER_PLANS, Icon: CreditCard },
  { title: 'Services & Specialties', href: APP_ROUTES.ADMIN_PORTAL_SERVICES_AND_SPECIALTIES, Icon: Tags },
];
const sectionIcons = {
  'event-projects': CalendarRange, 'vendor-inquiries': MessagesSquare, surveys: ClipboardList,
  'survey-responses': ListChecks, 'survey-pricing': Tags, payments: CreditCard, coupons: TicketPercent,
  reports: ChartNoAxesCombined, 'activity-logs': History, settings: Settings,
};
const sectionNavigation = [
  { title: 'Event Management', Icon: CalendarRange, items: [
    'event-projects', 'vendor-inquiries',
  ] as PortalSectionKey[] },
  { title: 'Surveys & Billing', Icon: ClipboardList, items: [
    'surveys', 'survey-responses', 'survey-pricing', 'payments', 'coupons',
  ] as PortalSectionKey[] },
  { title: 'Administration', Icon: Settings, items: [
    'reports', 'activity-logs', 'settings',
  ] as PortalSectionKey[] },
];
const navigationGroups = [
  { title: 'Accounts', Icon: Users, items: modules.map(module => ({
    title: module.title, href: resourceUrl(module.key), Icon: accountIcons[module.key], superuser: module.key === 'users',
  })) },
  { title: 'Marketplace Setup', Icon: Store, items: marketplaceNavigation.map(item => ({ ...item, superuser: true })) },
  ...sectionNavigation.map(group => ({ ...group, items: group.items.map(key => {
    const section = portalSections.find(item => item.key === key)!;
    return { title: section.title, href: resourceUrl(key), Icon: sectionIcons[key], superuser: section.superuser };
  }) })),
];

function PortalNavigation({ path, user, onNavigate }: { path: string; user: PortalUser; onNavigate: () => void }) {
  const [selection, setSelection] = useState<{ path: string; group: string | null } | null>(null);
  const groups = navigationGroups.map(group => ({ ...group, items: group.items.filter(item => user.is_superuser || !item.superuser) })).filter(group => group.items.length > 0);
  const isActive = (href: string) => path === href || path.startsWith(`${href}/`);
  const activeGroup = groups.find(group => group.items.some(item => isActive(item.href)))?.title;
  const expandedGroup = selection?.path === path ? selection.group : activeGroup;

  return <nav aria-label="Admin portal">
    <Link className={`${s.navLink} ${path === portalRoot ? s.active : ''}`} aria-current={path === portalRoot ? 'page' : undefined} href={portalRoot} onClick={onNavigate}><LayoutDashboard size={18} aria-hidden="true" />Dashboard</Link>
    {groups.map(({ title, Icon, items }) => {
      const expanded = expandedGroup === title;
      const active = activeGroup === title;
      const groupId = `portal-group-${title.toLowerCase().replace(/\W+/g, '-')}`;
      return <div className={s.navGroup} key={title}>
        <button type="button" className={`${s.navLink} ${s.navGroupButton} ${active ? s.activeGroup : ''}`} aria-expanded={expanded} aria-controls={groupId} onClick={() => setSelection({ path, group: expanded ? null : title })}>
          <Icon size={18} aria-hidden="true" /><span>{title}</span><ChevronDown size={16} aria-hidden="true" className={`${s.navChevron} ${expanded ? s.navChevronOpen : ''}`} />
        </button>
        <div id={groupId} className={s.navChildren} hidden={!expanded}>
          {items.map(({ title: itemTitle, href, Icon: ItemIcon }) => {
            const itemActive = isActive(href);
            return <Link key={href} href={href} className={`${s.navLink} ${s.navChild} ${itemActive ? s.active : ''}`} aria-current={itemActive ? 'page' : undefined} onClick={onNavigate}><ItemIcon size={16} aria-hidden="true" />{itemTitle}</Link>;
          })}
        </div>
      </div>;
    })}
  </nav>;
}
export const usePortalIdentity = () => useContext(PortalIdentity);
const mobileSnapshot = () => window.matchMedia('(max-width:1023px)').matches;
const subscribeMobile = (notify: () => void) => { const query = window.matchMedia('(max-width:1023px)'); query.addEventListener('change', notify); return () => query.removeEventListener('change', notify); };

export function usePortalSession() {
  return useQuery({ queryKey: portalKeys.session, queryFn: ({ signal }) => portalFetch<{ user: PortalUser }>('session', { signal }), retry: false, staleTime: 0, refetchOnWindowFocus: true });
}
export function PortalLoading() { return <div className={s.loading}><Spinner size="lg" /><p>Loading admin portal...</p></div>; }
export function PortalErrorMessage({ error, retry }: { error: Error | null; retry?: () => void }) {
  return <div className={s.error} role="alert"><p>{error?.message || 'Unable to load this page.'}</p>{retry && <Button variant="outline" size="sm" onClick={retry}>Try again</Button>}</div>;
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { user: sharedUser, isLoading: authLoading, setUser } = useAuth();
  const client = useQueryClient();
  const session = usePortalSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<Error | null>(null);
  const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false);
  const loginPage = path === portalAlternateLogin;
  useEffect(() => {
    if (!loginPage && session.error instanceof PortalError && session.error.status === 401) router.replace(`${portalLogin}?redirect=${encodeURIComponent(path)}`);
  }, [loginPage, session.error, router, path]);
  useEffect(() => {
    if (!loginPage && !authLoading && sharedUser && !isAdminPortalUser(sharedUser)) router.replace(postLoginDestination(sharedUser));
  }, [loginPage, authLoading, sharedUser, router]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menuOpen]);
  async function signOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await client.cancelQueries();
      await portalFetch('logout', { method: 'POST', body: '{}' });
      await resetSessionQueries(client);
      setUser(null);
      router.replace(portalLogin);
      router.refresh();
    } catch (error) { setSignOutError(error instanceof Error ? error : new Error('Unable to sign out. Please try again.')); }
    finally { setSigningOut(false); }
  }
  const brand = <Link href={portalRoot} className={s.brand}><span className={s.brandMark}><Calendar size={20} /></span><span>Event Manager</span></Link>;
  if (loginPage) return <div className={`${s.portal} ${s.loginBackground} landing-canvas-bg`}><div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 landing-pattern-deco" /><div className={s.canvasContent}>{children}</div></div>;
  if (authLoading || (sharedUser && !isAdminPortalUser(sharedUser)) || session.isPending || (session.error instanceof PortalError && session.error.status === 401)) return <div className={`${s.portal} ${s.canvasShell} landing-canvas-bg`}><div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 landing-pattern-deco" /><div className={s.canvasContent}><PortalLoading /><div hidden aria-hidden="true">{children}</div></div></div>;
  if (session.isError || !session.data) return <div className={`${s.portal} ${s.accessPage} landing-canvas-bg`}><div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 landing-pattern-deco" /><div className={`${s.canvasContent} ${s.accessPageInner}`}>{brand}<h1>Admin portal access</h1><PortalErrorMessage error={signOutError ?? session.error} retry={() => { void session.refetch(); }} /><p><Link href={APP_ROUTES.SERVICES}>Back to your account</Link></p><button className={s.secondaryButton} onClick={() => { void signOut(); }} disabled={signingOut}>Sign out</button><div hidden aria-hidden="true">{children}</div></div></div>;
  const user = session.data.user;
  return <div className={`${s.portal} ${s.fixedShell}`}>
    <a href="#portal-content" className={s.skip}>Skip to content</a>
    <DashboardHeader menuExpanded={menuOpen} menuControls="portal-navigation" brandHref={portalRoot} accountHref={resourceUrl('users', user.id)} accountLabel="My profile" account={user} roleLabel={user.is_superuser ? 'Superadmin' : 'Admin staff'} onToggleMobileMenu={() => setMenuOpen(!menuOpen)} onLogout={() => { void signOut(); }} isSigningOut={signingOut} />
    <div className={s.workspace}>
    {menuOpen && <button className={s.backdrop} type="button" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
    <aside id="portal-navigation" inert={mobile && !menuOpen} className={`${s.sidebar} ${menuOpen ? s.sidebarOpen : ''}`}>
      <div className={s.sidebarHeading}><p className={s.navHeading}>Admin workspace</p><button type="button" className={s.closeNavigation} onClick={() => setMenuOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <PortalNavigation key={user.id} path={path} user={user} onNavigate={() => setMenuOpen(false)} />
    </aside>
    <div className={`${s.mainCanvas} landing-canvas-bg`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 landing-pattern-deco" />
      <main id="portal-content" className={s.main}>{signOutError && <PortalErrorMessage error={signOutError} />}<PortalIdentity.Provider value={user.id}><div key={`${user.id}:${path}`}>{children}</div></PortalIdentity.Provider><footer className={s.footer}><span>Event Manager</span><span>Administration workspace</span></footer></main>
    </div></div>
  </div>;
}
