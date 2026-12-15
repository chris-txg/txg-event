import React from 'react';
import { DashboardShell } from '@/components/layout/DashboardShell';

export const instant = false;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
