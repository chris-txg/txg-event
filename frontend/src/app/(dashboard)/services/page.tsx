'use client';

import React from 'react';
import Link from 'next/link';
import {
  ClipboardList,
  Sparkles,
  ArrowRight,
  Lock,
  Megaphone,
  Palette,
  ShieldCheck,
  Store,
  FolderKanban,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { PartnerDashboard } from '@/features/vendors/components/PartnerDashboard';

interface ActiveServiceItem {
  title: string;
  description: string;
  icon: LucideIcon;
  href: string;
  badge: string;
  glowColor: string;
  shadowColor: string;
  cardClass: string;
  topBarClass: string;
  watermarkClass: string;
  iconBoxClass: string;
  titleHoverClass: string;
  dividerClass: string;
  ctaTextClass: string;
  ctaArrowClass: string;
}

interface UpcomingServiceItem {
  title: string;
  description: string;
  icon: LucideIcon;
  badge: string;
  cardClass: string;
  iconBoxClass: string;
  badgeClass: string;
  titleClass: string;
  descriptionClass: string;
  footerClass: string;
  lockClass: string;
}

const ACTIVE_SERVICES: ActiveServiceItem[] = [
  {
    title: 'Research & Audience Surveys',
    description:
      'Run targeted audience intelligence, survey campaigns, market viability checks, and AI executive insights.',
    icon: ClipboardList,
    href: '/surveys',
    badge: 'Available Now',
    glowColor: 'rgba(156, 66, 135, 0.14)',
    shadowColor: 'rgba(91, 35, 96, 0.24)',
    cardClass:
      'bg-gradient-to-b from-white via-white to-[#FCF7FD] border-[#EADAEF] hover:border-[#9C4287]',
    topBarClass: 'bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D46FA6]',
    watermarkClass: 'text-[#9C4287]',
    iconBoxClass:
      'bg-gradient-to-br from-[#F4E6F8] to-[#E6CCF0] text-[#5B2360] ring-1 ring-[#DEC0E9] group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white group-hover:ring-[#9C4287]',
    titleHoverClass: 'group-hover:text-[#5B2360]',
    dividerClass: 'border-[#F1E6F5]',
    ctaTextClass: 'text-[#6F2D76] group-hover:text-[#5B2360]',
    ctaArrowClass:
      'bg-[#F4E6F8] text-[#6F2D76] group-hover:bg-gradient-to-r group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white',
  },
  {
    title: 'Vendor Marketplace & Hiring',
    description:
      'Discover verified venues, caterers, AV teams, send inquiries, and track vendor budgets per project.',
    icon: Store,
    href: '/vendors',
    badge: 'Available Now',
    glowColor: 'rgba(217, 93, 82, 0.14)',
    shadowColor: 'rgba(200, 75, 88, 0.24)',
    cardClass:
      'bg-gradient-to-b from-white via-white to-[#FFF8F5] border-[#F3DDD8] hover:border-[#D95D52]',
    topBarClass: 'bg-gradient-to-r from-[#B83E52] via-[#D95D52] to-[#E5A93C]',
    watermarkClass: 'text-[#D95D52]',
    iconBoxClass:
      'bg-gradient-to-br from-[#FDEEE9] to-[#FAD8CD] text-[#C2453B] ring-1 ring-[#F4C4B6] group-hover:from-[#C84B58] group-hover:to-[#E58A3C] group-hover:text-white group-hover:ring-[#D95D52]',
    titleHoverClass: 'group-hover:text-[#B8403A]',
    dividerClass: 'border-[#F7E7E2]',
    ctaTextClass: 'text-[#C2453B] group-hover:text-[#A3332C]',
    ctaArrowClass:
      'bg-[#FDEEE9] text-[#C2453B] group-hover:bg-gradient-to-r group-hover:from-[#C84B58] group-hover:to-[#E58A3C] group-hover:text-white',
  },
  {
    title: 'Event Projects Workspace',
    description:
      'Create and manage event projects, upload documents, and coordinate surveys and vendors in one place.',
    icon: FolderKanban,
    href: '/projects',
    badge: 'Available Now',
    glowColor: 'rgba(118, 45, 70, 0.14)',
    shadowColor: 'rgba(118, 45, 70, 0.24)',
    cardClass:
      'bg-gradient-to-b from-white via-white to-[#FDF6F8] border-[#ECD9E0] hover:border-[#762D46]',
    topBarClass: 'bg-gradient-to-r from-[#421827] via-[#762D46] to-[#1E8E73]',
    watermarkClass: 'text-[#762D46]',
    iconBoxClass:
      'bg-gradient-to-br from-[#FAF0F4] to-[#EED5DF] text-[#762D46] ring-1 ring-[#E4C2CF] group-hover:from-[#542037] group-hover:to-[#8E3554] group-hover:text-white group-hover:ring-[#762D46]',
    titleHoverClass: 'group-hover:text-[#762D46]',
    dividerClass: 'border-[#F4E7EC]',
    ctaTextClass: 'text-[#762D46] group-hover:text-[#4D1B2D]',
    ctaArrowClass:
      'bg-[#FAF0F4] text-[#762D46] group-hover:bg-gradient-to-r group-hover:from-[#542037] group-hover:to-[#8E3554] group-hover:text-white',
  },
];

const UPCOMING_SERVICES: UpcomingServiceItem[] = [
  {
    title: 'Brand Activation & PR',
    description:
      'Multi-channel promotional marketing, media outreach, influencer partnerships, and on-site activations.',
    icon: Megaphone,
    badge: 'Coming Soon',
    cardClass:
      'bg-gradient-to-br from-white/95 to-[#FDF5EA]/85 border-[#E8C9A6] hover:border-[#D9A263]',
    iconBoxClass: 'bg-[#FCEFD8] text-[#B87324] border border-[#F3D9B0]',
    badgeClass: 'bg-[#FEF5E7] text-[#9E6520] border-[#F1D5AA]',
    titleClass: 'text-[#4A3229]',
    descriptionClass: 'text-[#7D6860]',
    footerClass: 'border-[#F3E2CD] text-[#A37B54]',
    lockClass: 'text-[#C79B6B]',
  },
  {
    title: 'Creative Stage & AV Design',
    description:
      'Audio-visual staging, acoustics, lighting choreography, and immersive digital stage installations.',
    icon: Palette,
    badge: 'Coming Soon',
    cardClass:
      'bg-gradient-to-br from-white/95 to-[#F9F0FB]/85 border-[#DEC5E6] hover:border-[#B681C4]',
    iconBoxClass: 'bg-[#F3E2F8] text-[#8A3B7A] border border-[#E2C2EB]',
    badgeClass: 'bg-[#F7ECFA] text-[#7D3670] border-[#E2C4EA]',
    titleClass: 'text-[#412847]',
    descriptionClass: 'text-[#76637B]',
    footerClass: 'border-[#ECDAF2] text-[#93689E]',
    lockClass: 'text-[#B48AC0]',
  },
  {
    title: 'Event Security & Protocol',
    description:
      'VIP handling protocols, crowd security, perimeter protection, and emergency management plans.',
    icon: ShieldCheck,
    badge: 'Coming Soon',
    cardClass:
      'bg-gradient-to-br from-white/95 to-[#EDF8F5]/85 border-[#B9E2D7] hover:border-[#5FB39E]',
    iconBoxClass: 'bg-[#DEF3ED] text-[#177760] border border-[#B5E2D6]',
    badgeClass: 'bg-[#E9F7F3] text-[#17725C] border-[#BFE6DC]',
    titleClass: 'text-[#1F3F38]',
    descriptionClass: 'text-[#5E7872]',
    footerClass: 'border-[#D6EFE8] text-[#4D887A]',
    lockClass: 'text-[#75AE9F]',
  },
];

export default function ServicesPage() {
  const { user } = useAuth();
  if (!user) return null;
  if (isPartnerAccount(user)) return <PartnerDashboard user={user} />;

  const handleCardMouseMove = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-5 sm:p-8 lg:p-9 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 max-w-6xl mx-auto space-y-9">
        {/* 1. Vibrant Analogous Header Banner */}
        <section className="services-reveal-1 services-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-9 py-7 sm:py-8 text-white shadow-xl">
          {/* Warm Champagne Gold, Orchid & Coral Ambient Orbs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 right-10 w-72 h-72 rounded-full bg-[#E5A93C]/28 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/4 w-72 h-72 rounded-full bg-[#9C4287]/35 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-12 w-52 h-52 rounded-full bg-[#D95D52]/30 blur-3xl"
          />

          {/* Decorative Spinning Champagne Gold Geometric Rings */}
          <svg
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute right-8 top-1/2 -translate-y-1/2 w-44 h-44"
            viewBox="0 0 200 200"
            fill="none"
          >
            <g className="partner-orbit-cw">
              <circle
                cx="100"
                cy="100"
                r="84"
                stroke="#E5A93C"
                strokeOpacity="0.28"
                strokeWidth="1.4"
                strokeDasharray="5 7"
              />
              <circle cx="164" cy="48" r="5" fill="#E5A93C" fillOpacity="0.65" />
            </g>
            <g className="partner-orbit-ccw">
              <circle
                cx="100"
                cy="100"
                r="56"
                stroke="#F8D2DB"
                strokeOpacity="0.26"
                strokeWidth="1.2"
                strokeDasharray="26 10 8 10"
              />
              <circle cx="38" cy="144" r="4" fill="#F6B8CC" fillOpacity="0.55" />
            </g>
            <circle cx="100" cy="100" r="24" fill="#E5A93C" fillOpacity="0.18" />
          </svg>

          <div className="relative max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
              <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Enterprise Event Solutions</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Event Management Services
            </h1>

            <p className="text-sm text-[#FBE6EC] leading-relaxed">
              Select a specialized service domain to plan, orchestrate, and assess your global
              events.
            </p>
          </div>
        </section>

        {/* 2. Available Now — 3 Active Workspace Modules */}
        <section className="services-reveal-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1E8E73] ring-4 ring-[#1E8E73]/15" />
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#68555E]">
                Available Now
              </h2>
            </div>
            <span className="text-xs font-medium text-[#8B7680]">
              {ACTIVE_SERVICES.length} active workspaces
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {ACTIVE_SERVICES.map((svc) => {
              const Icon = svc.icon;
              return (
                <Link
                  key={svc.title}
                  href={svc.href}
                  onMouseMove={handleCardMouseMove}
                  style={
                    {
                      '--glow-color': svc.glowColor,
                      '--shadow-color': svc.shadowColor,
                    } as React.CSSProperties
                  }
                  className={`services-active-card group rounded-3xl border shadow-sm flex flex-col justify-between ${svc.cardClass}`}
                >
                  {/* Signature Top Gradient Accent Bar */}
                  <div className={`h-2 w-full ${svc.topBarClass}`} />

                  {/* Subtle Corner Watermark */}
                  <Icon
                    aria-hidden="true"
                    strokeWidth={1.3}
                    className={`services-card-watermark pointer-events-none absolute -right-5 -bottom-4 w-32 h-32 opacity-[0.06] ${svc.watermarkClass}`}
                  />

                  <div className="relative p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-5">
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-sm ${svc.iconBoxClass}`}
                        >
                          <Icon className="w-6 h-6" />
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E73]" />
                          {svc.badge}
                        </span>
                      </div>

                      <h3
                        className={`text-lg font-extrabold text-[#24131A] transition-colors tracking-tight ${svc.titleHoverClass}`}
                      >
                        {svc.title}
                      </h3>
                      <p className="text-sm text-[#68555E] leading-relaxed mt-2">
                        {svc.description}
                      </p>
                    </div>

                    <div
                      className={`mt-7 pt-4 border-t flex items-center justify-between ${svc.dividerClass}`}
                    >
                      <span className={`text-sm font-bold transition-colors ${svc.ctaTextClass}`}>
                        Launch Module
                      </span>
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${svc.ctaArrowClass}`}
                      >
                        <ArrowRight className="w-4 h-4 transform group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 3. Upcoming Capabilities — Soft Pastel Analogous Cards */}
        <section className="services-reveal-3 space-y-4 pt-1">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-bold uppercase tracking-widest text-[#8B7680] shrink-0">
              Upcoming Capabilities
            </h2>
            <div className="h-px flex-1 bg-gradient-to-r from-[#E4CED6] via-[#E5A93C]/35 to-transparent" />
            <span className="text-xs font-medium text-[#9A858F] shrink-0">In development</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {UPCOMING_SERVICES.map((svc) => {
              const Icon = svc.icon;
              return (
                <div
                  key={svc.title}
                  className={`services-upcoming-card rounded-3xl p-6 border border-dashed flex flex-col justify-between ${svc.cardClass}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center ${svc.iconBoxClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border ${svc.badgeClass}`}
                      >
                        <Lock className="w-3 h-3" />
                        {svc.badge}
                      </span>
                    </div>

                    <h3 className={`text-base font-bold ${svc.titleClass}`}>{svc.title}</h3>
                    <p className={`text-xs sm:text-sm leading-relaxed mt-1.5 ${svc.descriptionClass}`}>
                      {svc.description}
                    </p>
                  </div>

                  <div
                    className={`mt-6 pt-3.5 border-t flex items-center justify-between text-xs font-medium ${svc.footerClass}`}
                  >
                    <span>Under Development</span>
                    <Lock className={`w-3.5 h-3.5 ${svc.lockClass}`} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
