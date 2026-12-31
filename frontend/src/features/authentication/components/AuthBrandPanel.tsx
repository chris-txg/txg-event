'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck2, Store, ShieldCheck } from 'lucide-react';

const PILLARS = [
  {
    title: 'Event & Audience Suite',
    subtitle: 'Verified corporate & personal event tools',
    accent: '#34D399',
    iconBg: 'from-[#1E8E73]/40 to-[#0F5142]/40 border-[#6EE7B7]/40 text-[#86F2C9]',
    Icon: CalendarCheck2,
  },
  {
    title: 'Curated Marketplace',
    subtitle: 'Trusted vendors across all event categories',
    accent: '#F5C368',
    iconBg: 'from-[#E5A93C]/40 to-[#9E6514]/40 border-[#FFE6A3]/40 text-[#FFE8AD]',
    Icon: Store,
  },
  {
    title: 'Enterprise Security',
    subtitle: 'Strict role access & immutable audit logging',
    accent: '#F48F86',
    iconBg: 'from-[#D95D52]/40 to-[#762D46]/45 border-[#FBC4BC]/40 text-[#FFD0C9]',
    Icon: ShieldCheck,
  },
] as const;

export function AuthBrandPanel() {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [activePillar, setActivePillar] = useState(0);
  const isHoveredRef = useRef(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      if (!isHoveredRef.current) {
        setActivePillar((prev) => (prev + 1) % PILLARS.length);
      }
    }, 3200);

    return () => window.clearInterval(timer);
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const px = x / rect.width - 0.5;
    const py = y / rect.height - 0.5;

    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    el.style.transform = `perspective(1000px) rotateX(${(-py * 4.2).toFixed(2)}deg) rotateY(${(px * 4.2).toFixed(2)}deg)`;
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="services-reveal-2 auth-beam-shell lg:col-span-5 flex flex-col"
    >
      <section className="auth-brand-card flex-1 relative overflow-hidden p-7 sm:p-9 text-white flex flex-col justify-between lg:min-h-[580px]">
        {/* Interactive Pointer Spotlight */}
        <div aria-hidden="true" className="auth-brand-spotlight" />

        {/* Subtle Luminous Topographic Lines */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 auth-dark-topo" />

        {/* Drifting Ambient Orbs */}
        <div
          aria-hidden="true"
          className="landing-orb-float pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-[#E5A93C]/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="landing-orb-float pointer-events-none absolute -bottom-20 -left-14 w-64 h-64 rounded-full bg-[#9C4287]/38 blur-3xl"
          style={{ animationDelay: '-4s' }}
        />

        {/* Rotating Constellation Orbital Rings */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 w-64 h-64 opacity-40"
          viewBox="0 0 240 240"
          fill="none"
        >
          <g className="auth-orbit-slow">
            <circle
              cx="120"
              cy="120"
              r="102"
              stroke="#FFE6B0"
              strokeOpacity="0.55"
              strokeWidth="1"
              strokeDasharray="5 9"
            />
            <circle cx="222" cy="120" r="3.5" fill="#FFE6A3" />
            <circle cx="48" cy="48" r="2.5" fill="#F8B7AD" />
          </g>
          <g className="auth-orbit-rev">
            <circle cx="120" cy="120" r="68" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1" />
            <circle cx="120" cy="52" r="3" fill="#6EE7B7" />
          </g>
          <circle
            cx="120"
            cy="120"
            r="36"
            stroke="#F8B7AD"
            strokeOpacity="0.30"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        </svg>

        {/* Brand Header & Expressive Typography */}
        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FFFDFB] to-[#F7E6EC] text-[#421827] grid place-items-center font-editorial font-bold text-xl shadow-md ring-2 ring-white/25 group-hover:scale-105 group-hover:rotate-3 transition-transform">
              E
            </div>
            <span className="font-extrabold text-white text-xl tracking-tight">
              Event Manager
            </span>
          </Link>

          <div className="mt-7 space-y-3.5">
            <div className="auth-shiny-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/12 text-[#FFF0CE] text-[11px] font-bold tracking-wide backdrop-blur-md border border-[#E5A93C]/45">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C] animate-pulse" />
              <span>Next-Gen Event Intelligence</span>
            </div>

            <h1 className="font-editorial text-4xl sm:text-[42px] font-bold tracking-[-0.02em] leading-[1.06] text-white">
              One Platform.
              <br />
              <span className="italic auth-hero-gold-shimmer">Every Event.</span>
            </h1>

            <p className="text-xs sm:text-[13.5px] text-[#FBE6EC]/85 leading-relaxed">
              Connect with verified vendors, manage budgets, automate workflows, and bring your
              event vision to life.
            </p>
          </div>
        </div>

        {/* 3 Dynamic Interactive 2-Tier Glass Pillar Cards */}
        <div className="relative z-10 my-6 space-y-2.5 pt-5 border-t border-white/12">
          {PILLARS.map(({ title, subtitle, accent, iconBg, Icon }, idx) => (
            <div
              key={title}
              onMouseEnter={() => {
                isHoveredRef.current = true;
                setActivePillar(idx);
              }}
              onMouseLeave={() => {
                isHoveredRef.current = false;
              }}
              style={{ ['--accent' as string]: accent }}
              className={`auth-pillar-card rounded-2xl px-4 py-3 flex items-center gap-3.5 cursor-default ${
                activePillar === idx ? 'auth-pillar-active' : ''
              }`}
            >
              <span
                className={`w-9 h-9 rounded-xl bg-gradient-to-br border flex items-center justify-center shrink-0 shadow-xs ${iconBg}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-bold text-white leading-tight">
                  {title}
                </p>
                <p className="text-[11px] text-[#F4D5DF]/80 mt-0.5 leading-snug">{subtitle}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="relative z-10 pt-4 border-t border-white/12 flex items-center justify-between gap-2 text-[11px] text-white/65">
          <span>© 2026 Event Manager. All rights reserved.</span>
          <span className="inline-flex items-center gap-1.5 text-[#F6DAE4] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
            <span>Secure</span>
          </span>
        </div>
      </section>
    </div>
  );
}
