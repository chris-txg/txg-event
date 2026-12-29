"use client";

import Link from "next/link";
import { useAuth } from "@/features/authentication/context/AuthContext";

export default function Services() {
  const { isAuthenticated } = useAuth();

  const services = [
    {
      title: "Research & Audience Surveys",
      desc: "Validate event ideas before investing. Build public or private surveys (passcode & 6-digit email OTP), collect real demand data, and unlock AI executive insights.",
      cta: "Explore Surveys",
      href: isAuthenticated ? "/surveys" : "/login",
      delay: "0.04s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      title: "Venues & Verified Service Providers",
      desc: "Discover verified venues, hotels, caterers, AV teams, and event suppliers. Compare ratings side by side and request competitive quotations.",
      cta: "Browse Marketplace",
      href: isAuthenticated ? "/vendors" : "/login",
      delay: "0.11s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      title: "Smart Budgets & Event Execution",
      desc: "Track every rupee allocated across vendors with live budget allocation bars, automatic over-budget guards, quotation fit ratings, and post-event summaries.",
      cta: "Open Events",
      href: isAuthenticated ? "/projects" : "/login",
      delay: "0.18s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
      ),
    },
    {
      title: "Event Management Services",
      desc: "Partner with seasoned event managers for end-to-end vendor coordination, scheduling, budgeting, and seamless on-ground event operations.",
      cta: "Find Event Managers",
      href: isAuthenticated ? "/vendors" : "/login",
      delay: "0.25s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      title: "Corporate Workshops & Conferences",
      desc: "Plan professional workshops, seminars, symposiums, and institutional conferences with structured schedules, audience validation, and milestone visibility.",
      cta: "Plan a Conference",
      href: isAuthenticated ? "/projects/new" : "/login",
      delay: "0.32s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      ),
    },
    {
      title: "Direct Chat & Live Quotations",
      desc: "Communicate per event inside acceptance-gated inquiry threads, send or counter quotations, and update agreed budgets instantly upon acceptance.",
      cta: "View Inquiries",
      href: isAuthenticated ? "/inquiries" : "/login",
      delay: "0.39s",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
        </svg>
      ),
    },
  ];

  return (
    <section id="services" data-landing-section="services">
      <div className="landing-reveal flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-9">
        <div>
          <div className="text-[11px] font-extrabold tracking-[0.16em] uppercase text-[#A84A63] mb-1.5">
            What we do
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#30232A] tracking-tight">
            Everything your event needs
          </h2>
          <p className="text-sm text-[#75666D] mt-1">
            Research demand, hire verified partners, negotiate quotations, and manage budgets in one workspace.
          </p>
        </div>

        <Link
          href={isAuthenticated ? "/projects" : "/register"}
          className="self-start sm:self-auto px-4 py-2 rounded-full text-xs font-bold text-[#762D46] bg-[#F4E5EA] hover:bg-[#EBD3DC] transition-colors"
        >
          {isAuthenticated ? "Go to Workspace →" : "Explore all capabilities →"}
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {services.map((item) => (
          <div
            key={item.title}
            style={{ transitionDelay: item.delay }}
            className="landing-spotlight-card landing-reveal group p-6 rounded-2xl bg-white border border-[#E9DDE1] shadow-[0_10px_28px_rgba(66,24,39,0.05)] hover:border-[#D8B9C5] hover:shadow-[0_20px_40px_rgba(66,24,39,0.11)] hover:-translate-y-1.5 transition-all duration-300 flex flex-col justify-between min-h-[225px]"
          >
            <div className="absolute top-0 left-0 right-0 h-[3.5px] bg-gradient-to-r from-[#762D46] to-[#A84A63] scale-x-0 origin-left transition-transform duration-300 group-hover:scale-x-100" />
            <div className="relative z-10">
              <div className="w-11 h-11 rounded-xl bg-[#F8EFF2] text-[#762D46] grid place-items-center mb-4 transition-all duration-300 group-hover:bg-[#762D46] group-hover:text-white group-hover:scale-110 group-hover:rotate-[-4deg]">
                {item.icon}
              </div>
              <h3 className="text-base font-bold text-[#30232A] mb-2 leading-snug">
                {item.title}
              </h3>
              <p className="text-[13px] text-[#75666D] leading-relaxed">
                {item.desc}
              </p>
            </div>

            <Link
              href={item.href}
              className="relative z-10 mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#762D46] hover:text-[#A84A63] group-hover:gap-2.5 transition-all"
            >
              <span>{item.cta}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
