'use client';

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CalendarRange, LayoutDashboard, Users, Store, Shield, X, MessagesSquare, ClipboardList, ListChecks, Tags, CreditCard, TicketPercent, ChartNoAxesCombined, History, Settings, UserRound } from 'lucide-react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isAdminPortalUser, postLoginDestination } from '../login-routing';
import { resetSessionQueries } from '../session-cache';
import { APP_ROUTES } from '@/config/endpoints';
import { modules, portalAlternateLogin, portalLogin, portalRoot, resourceUrl } from '../config';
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
const plannedNavigation = [
  { title: 'Event management', items: [
    { title: 'Event Projects', Icon: CalendarRange },
    { title: 'Vendor Inquiries', Icon: MessagesSquare },
  ] },
  { title: 'Surveys and billing', items: [
    { title: 'Surveys', Icon: ClipboardList },
    { title: 'Survey Responses', Icon: ListChecks },
    { title: 'Survey Pricing', Icon: Tags },
    { title: 'Payments', Icon: CreditCard },
    { title: 'Coupons', Icon: TicketPercent },
  ] },
  { title: 'Administration', items: [
    { title: 'Reports', Icon: ChartNoAxesCombined },
    { title: 'Activity Logs', Icon: History },
    { title: 'Settings', Icon: Settings },
  ] },
];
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
  if (loginPage) return <div className={`${s.portal} ${s.loginBackground}`}>{children}</div>;
  if (authLoading || (sharedUser && !isAdminPortalUser(sharedUser)) || session.isPending || (session.error instanceof PortalError && session.error.status === 401)) return <div className={s.portal}><PortalLoading /></div>;
  if (session.isError || !session.data) return <div className={`${s.portal} ${s.accessPage}`}>{brand}<h1>Admin portal access</h1><PortalErrorMessage error={signOutError ?? session.error} retry={() => { void session.refetch(); }} /><p><Link href={APP_ROUTES.SERVICES}>Back to your account</Link></p><button className={s.secondaryButton} onClick={() => { void signOut(); }} disabled={signingOut}>Sign out</button></div>;
  const user = session.data.user;
  return <div className={`${s.portal} ${s.fixedShell}`}>
    <a href="#portal-content" className={s.skip}>Skip to content</a>
    <DashboardHeader menuExpanded={menuOpen} menuControls="portal-navigation" brandHref={portalRoot} accountHref={`${portalRoot}/password`} accountLabel="Change password" account={user} roleLabel={user.is_superuser ? 'Superadmin' : 'Admin staff'} onToggleMobileMenu={() => setMenuOpen(!menuOpen)} onLogout={() => { void signOut(); }} isSigningOut={signingOut} />
    <div className={s.workspace}>
    {menuOpen && <button className={s.backdrop} type="button" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
    <aside id="portal-navigation" inert={mobile && !menuOpen} className={`${s.sidebar} ${menuOpen ? s.sidebarOpen : ''}`}>
      <div className={s.sidebarHeading}><p className={s.navHeading}>Admin workspace</p><button type="button" className={s.closeNavigation} onClick={() => setMenuOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <nav aria-label="Admin portal">
        <Link className={`${s.navLink} ${path === portalRoot ? s.active : ''}`} aria-current={path === portalRoot ? 'page' : undefined} href={portalRoot} onClick={() => setMenuOpen(false)}><LayoutDashboard size={18} />Dashboard</Link>
        <p className={`${s.navHeading} ${s.navGroupHeading}`}>My account</p>
        <Link className={`${s.navLink} ${path === resourceUrl('users', user.id) ? s.active : ''}`} aria-current={path === resourceUrl('users', user.id) ? 'page' : undefined} href={resourceUrl('users', user.id)} onClick={() => setMenuOpen(false)}><UserRound size={18} />My profile</Link>
        <p className={`${s.navHeading} ${s.navGroupHeading}`}>Accounts</p>
        {modules.filter(module => user.is_superuser || module.key !== 'users').map(module => {
          const Icon = accountIcons[module.key];
          const active = path === resourceUrl(module.key) || path.startsWith(`${resourceUrl(module.key)}/`);
          return <Link key={module.key} className={`${s.navLink} ${active ? s.active : ''}`} aria-current={active ? 'page' : undefined} href={resourceUrl(module.key)} onClick={() => setMenuOpen(false)}><Icon size={18} />{module.title}</Link>;
        })}
        {user.is_superuser && <><p className={`${s.navHeading} ${s.navGroupHeading}`}>Marketplace Setup</p>
        {marketplaceNavigation.map(({ title, href, Icon }) => {
          const active = path === href;
          return <Link key={href} className={`${s.navLink} ${active ? s.active : ''}`} aria-current={active ? 'page' : undefined} href={href} onClick={() => setMenuOpen(false)}><Icon size={18} />{title}</Link>;
        })}</>}
        {plannedNavigation.map(group => <div key={group.title}>
          <p className={`${s.navHeading} ${s.navGroupHeading}`}>{group.title}</p>
          {group.items.map(({ title, Icon }) => <span key={title} role="link" aria-disabled="true" className={`${s.navLink} ${s.navPlanned}`} title={`${title} — coming soon`}><Icon size={18} aria-hidden="true" /><span>{title}</span><span className={s.navSoon}>Soon</span></span>)}
        </div>)}
      </nav>
      <p className={s.sidebarNote}>Items marked Soon will be available in a later update.</p>
    </aside>
    <main id="portal-content" className={s.main}>{signOutError && <PortalErrorMessage error={signOutError} />}<PortalIdentity.Provider value={user.id}><div key={`${user.id}:${path}`}>{children}</div></PortalIdentity.Provider><footer className={s.footer}><span>Event Manager</span><span>Administration workspace</span></footer></main></div>
  </div>;
}
