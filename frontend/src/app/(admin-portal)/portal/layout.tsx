import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PortalShell, PortalLoading } from '@/admin-portal/components/PortalShell';

export const metadata: Metadata = { title: 'Admin Portal | Event Manager', robots: { index: false, follow: false } };
export const instant = false;
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PortalLoading />}><PortalShell>{children}</PortalShell></Suspense>;
}
