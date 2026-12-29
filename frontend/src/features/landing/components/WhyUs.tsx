"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/features/authentication/context/AuthContext";

const ROLE_CONTENT = {
  host: {
    badge: "● Event Host Workspace",
    title: "Plan confidently without budget surprises",
    points: [
      "Pre-event demand surveys with AI Executive Insights",
      "Live green Vendor Budget Allocation bar & over-budget guards",
      "Verified vendor ratings, side-by-side comparisons & chat quotations",
    ],
  },
  partner: {
    badge: "● Vendor & Event Manager Hub",
    title: "Discover public events & close deals faster",
    points: [
      "Browse Event Marketplace leads with clear Compact / Standard / Grand scale badges",
      "Send quotations directly inside chat threads with instant acceptance & updates",
      "Build credibility with Verified Partner badges and host reviews",
    ],
  },
} as const;

export default function WhyUs() {
  const [role, setRole] = useState<"host" | "partner">("host");
  const { isAuthenticated, user } = useAuth();
  const active = ROLE_CONTENT[role];

  const ctaHref = isAuthenticated
    ? user?.user_type === "VENDOR"
      ? "/event-marketplace"
      : "/projects"
    : "/register";

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-24">
      {/* Split Role Switcher Section */}
      <section
        id="why-us"
        data-landing-section="why-us"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
      >
        <div className="lg:col-span-6 landing-reveal landing-reveal-left space-y-4">
          <div className="text-[11px] font-extrabold tracking-[0.16em] uppercase text-[#A84A63]">
            Built for everyone
          </div>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-[#30232A] tracking-tight leading-tight">
            Why Event Manager?
          </h2>
          <p className="text-sm sm:text-[15px] text-[#75666D] leading-relaxed">
            Whether you are hosting a flagship corporate summit or offering premium event services,
            every conversation, quotation, survey, and budget stays connected in one place.
          </p>

          <div className="inline-flex p-1 rounded-full bg-[#F4E5EA] border border-[#E6D0D8]">
            <button
              type="button"
              onClick={() => setRole("host")}
              className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                role === "host"
                  ? "bg-[#762D46] text-white shadow-xs"
                  : "text-[#542037] hover:text-[#30232A]"
              }`}
            >
              For Event Hosts
            </button>
            <button
              type="button"
              onClick={() => setRole("partner")}
              className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                role === "partner"
                  ? "bg-[#762D46] text-white shadow-xs"
                  : "text-[#542037] hover:text-[#30232A]"
              }`}
            >
              For Vendors &amp; Event Managers
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 landing-reveal landing-reveal-right">
          <div
            key={role}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
              e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
            }}
            className="landing-spotlight-card p-7 sm:p-8 rounded-3xl bg-white border border-[#E9DDE1] shadow-[0_14px_34px_rgba(66,24,39,0.06)] space-y-5 transition-all"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#F4E5EA] text-[#762D46]">
                {active.badge}
              </span>
              <span className="text-xs font-semibold text-[#75666D]">All-in-One Suite</span>
            </div>

            <h3 className="text-xl font-extrabold text-[#30232A]">{active.title}</h3>

            <ul className="space-y-2.5 text-sm text-[#5F4F57]">
              {active.points.map((point) => (
                <li key={point} className="flex items-center gap-2.5">
                  <span className="w-5 h-5 shrink-0 rounded-full bg-[#F4E5EA] text-[#762D46] grid place-items-center text-xs font-bold">
                    ✓
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Final Full-Width CTA Banner */}
      <section
        className="landing-reveal landing-reveal-scale relative overflow-hidden rounded-3xl p-8 sm:p-12 text-center text-white shadow-[0_24px_50px_rgba(66,24,39,0.2)]"
        style={{
          background: "linear-gradient(115deg, #381421 0%, #64263D 52%, #8F3B58 100%)",
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 w-72 h-72 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -bottom-24 w-64 h-64 rounded-full border border-white/10"
        />
        <div className="relative z-10 max-w-2xl mx-auto space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-[#F4D2DD] text-[11px] font-bold uppercase tracking-widest">
            Ready to launch?
          </span>
          <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
            Turn your next event idea into reality
          </h2>
          <p className="text-sm sm:text-base text-[#F8E9EE]/85 leading-relaxed">
            Create your free event workspace in seconds — run your first audience survey or browse
            verified vendors right away.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={ctaHref}
              className="px-7 py-3.5 rounded-full text-sm font-bold text-[#421827] bg-[#F8EFF2] hover:bg-white shadow-lg hover:-translate-y-0.5 transition-all"
            >
              {isAuthenticated ? "Open Your Workspace →" : "Get Started Free →"}
            </Link>
            <button
              type="button"
              onClick={scrollToTop}
              className="px-6 py-3.5 rounded-full text-sm font-semibold text-white bg-white/10 border border-white/30 hover:bg-white/20 transition-all cursor-pointer"
            >
              Back to Top ↑
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
