import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AuthBrandPanel } from '@/features/authentication/components/AuthBrandPanel';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-page-bg min-h-screen flex flex-col justify-center items-center px-4 sm:px-6 py-8 sm:py-12 overflow-x-hidden">
      {/* Continuous Full-Viewport Topographic Waves Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full max-w-[1080px] space-y-4">
        {/* Top Back Navigation Pill */}
        <div className="services-reveal-1">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 hover:bg-white border border-[#E6D6DE] hover:border-[#762D46] text-xs font-bold text-[#762D46] shadow-xs backdrop-blur-md transition-all group"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
            <span>Back to Home</span>
          </Link>
        </div>

        {/* Balanced 12-Column Centered Composition (5/12 Brand Showcase + 7/12 Auth Form) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-stretch">
          <AuthBrandPanel />

          <div className="services-reveal-3 lg:col-span-7 flex flex-col justify-center">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
