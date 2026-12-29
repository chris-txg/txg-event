"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/features/authentication/context/AuthContext";
import { resolveBffUrl } from "@/lib/api/bff-client";

type CategoryKey =
  | "conferences"
  | "corporate"
  | "workshops"
  | "exhibitions"
  | "social"
  | "weddings";

interface CategoryItem {
  key: CategoryKey;
  line1: string;
  line2: string;
  title: string;
  desc: string;
  bgClass: string;
  iconColorClass: string;
  delay: string;
  icon: React.ReactNode;
}

const CATEGORIES: CategoryItem[] = [
  {
    key: "conferences",
    line1: "Conferences",
    line2: "& Seminars",
    title: "Conferences & Seminars:",
    desc: "Run pre-event audience surveys, compare auditoriums & AV teams, and track budgets in real time.",
    bgClass: "bg-[#F4E5EA]",
    iconColorClass: "text-[#762D46]",
    delay: "0.04s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    key: "corporate",
    line1: "Corporate",
    line2: "Events",
    title: "Corporate Events:",
    desc: "Coordinate town halls, offsites, and annual summits with private domain-verified surveys and vetted vendors.",
    bgClass: "bg-[#FBF1EC]",
    iconColorClass: "text-[#8B3A4B]",
    delay: "0.1s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    key: "workshops",
    line1: "Workshops",
    line2: "& Trainings",
    title: "Workshops & Trainings:",
    desc: "Validate topic demand ahead of time, book training spaces, and collect instant post-session feedback.",
    bgClass: "bg-[#F7E8EF]",
    iconColorClass: "text-[#A84A63]",
    delay: "0.16s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14zm-4 6v-7.5l4-2.222" />
      </svg>
    ),
  },
  {
    key: "exhibitions",
    line1: "Exhibitions",
    line2: "& Trade Shows",
    title: "Exhibitions & Trade Shows:",
    desc: "Manage multiple production, staging, and lighting suppliers under one transparent allocation budget.",
    bgClass: "bg-[#F2E9F0]",
    iconColorClass: "text-[#5D2940]",
    delay: "0.22s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l1.5-5h15L21 9M3 9h18M3 9v10a1 1 0 001 1h16a1 1 0 001-1V9M9 20v-6h6v6" />
      </svg>
    ),
  },
  {
    key: "social",
    line1: "Social",
    line2: "Events",
    title: "Social Events:",
    desc: "Bring parties, concerts, and milestone gatherings together with trusted caterers, decor, and photography.",
    bgClass: "bg-[#F9E8EE]",
    iconColorClass: "text-[#963653]",
    delay: "0.28s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c-2.761 0-5 2.462-5 5.5 0 2.57 1.57 4.72 3.7 5.33L10 15h4l-.7-1.17C15.43 13.22 17 11.07 17 8.5 17 5.462 14.761 3 12 3zm0 12v6m-3-1c1.5-1 4.5-1 6 0" />
      </svg>
    ),
  },
  {
    key: "weddings",
    line1: "Weddings",
    line2: "& Celebrations",
    title: "Weddings & Celebrations:",
    desc: "Compare verified wedding planners, venues, and hospitality teams with clear quotation tracking.",
    bgClass: "bg-[#FAF0E8]",
    iconColorClass: "text-[#762D46]",
    delay: "0.34s",
    icon: (
      <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
        <circle cx="9.5" cy="14" r="4.5" />
        <circle cx="15" cy="14" r="4.5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 9.5L8 7h3l-1.5 2.5z" />
      </svg>
    ),
  },
];

const HERO_TILES = [
  {
    tileClass: "landing-tile-1",
    delay: "0.14s",
    parallaxY: -0.16,
    parallaxX: -0.04,
    category: "social" as CategoryKey,
    imgPath: "/images/landing/hero-concert.jpg",
    alt: "Live concert and summit stage lighting",
    eyebrow: "Live Experiences",
    title: "Mainstage & Keynotes",
  },
  {
    tileClass: "landing-tile-2",
    delay: "0.26s",
    parallaxY: -0.08,
    parallaxX: 0.06,
    category: "conferences" as CategoryKey,
    imgPath: "/images/landing/hero-conference.jpg",
    alt: "Corporate conference auditorium",
    eyebrow: "Corporate",
    title: "Executive Summits",
  },
  {
    tileClass: "landing-tile-3",
    delay: "0.36s",
    parallaxY: 0.06,
    parallaxX: -0.05,
    category: "weddings" as CategoryKey,
    imgPath: "/images/landing/hero-banquet.jpg",
    alt: "Luxury banquet hall and floral centerpieces",
    eyebrow: "Celebrations",
    title: "Luxury Banquets",
  },
  {
    tileClass: "landing-tile-4",
    delay: "0.48s",
    parallaxY: 0.14,
    parallaxX: 0.05,
    category: "corporate" as CategoryKey,
    imgPath: "/images/landing/hero-marquee.jpg",
    alt: "Illuminated outdoor luxury event marquee",
    eyebrow: "Outdoor",
    title: "Evening Galas",
  },
];

export default function Hero() {
  const { isAuthenticated, user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | null>(null);

  const heroSectionRef = useRef<HTMLElement>(null);
  const heroCopyRef = useRef<HTMLDivElement>(null);
  const collageRef = useRef<HTMLDivElement>(null);
  const waveBackRef = useRef<SVGSVGElement>(null);
  const waveFrontRef = useRef<SVGSVGElement>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);

  const primaryCtaHref = isAuthenticated
    ? user?.user_type === "VENDOR"
      ? "/event-marketplace"
      : "/projects"
    : "/register";

  const activeCategory = selectedCategory
    ? CATEGORIES.find((c) => c.key === selectedCategory) ?? null
    : null;

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const scrollY = window.scrollY || window.pageYOffset;
        if (scrollY >= 950) return;

        const clamped = Math.min(scrollY, 600);

        tileRefs.current.forEach((tileEl, idx) => {
          if (!tileEl) return;
          const cfg = HERO_TILES[idx];
          tileEl.style.transform = `translate3d(${(clamped * cfg.parallaxX).toFixed(1)}px, ${(clamped * cfg.parallaxY).toFixed(1)}px, 0)`;
        });

        if (waveBackRef.current) {
          waveBackRef.current.style.transform = `translate3d(${(-clamped * 0.06).toFixed(1)}px, ${(clamped * 0.05).toFixed(1)}px, 0)`;
        }
        if (waveFrontRef.current) {
          waveFrontRef.current.style.transform = `translate3d(${(clamped * 0.05).toFixed(1)}px, ${(clamped * 0.02).toFixed(1)}px, 0)`;
        }
        if (heroCopyRef.current) {
          const offset = clamped * 0.08;
          const opacity = Math.max(0.28, 1 - clamped / 740);
          heroCopyRef.current.style.transform = `translate3d(0, ${(-offset).toFixed(1)}px, 0)`;
          heroCopyRef.current.style.opacity = opacity.toFixed(3);
        }
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!heroSectionRef.current || !collageRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = heroSectionRef.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    const relY = (e.clientY - rect.top) / rect.height - 0.5;
    collageRef.current.style.transform = `rotateY(${(relX * 7).toFixed(2)}deg) rotateX(${(-relY * 6).toFixed(2)}deg)`;
  };

  const handlePointerLeave = () => {
    if (collageRef.current) {
      collageRef.current.style.transform = "rotateY(0deg) rotateX(0deg)";
    }
  };

  const scrollToServices = () => {
    const el = document.getElementById("services");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleCategoryClick = (key: CategoryKey) => {
    setSelectedCategory((prev) => (prev === key ? null : key));
  };

  return (
    <section
      id="top"
      data-landing-section="top"
      ref={heroSectionRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative overflow-hidden min-h-[calc(100vh-76px)] flex flex-col justify-between"
      style={{
        background:
          "radial-gradient(circle at 12% 18%, #FFF7F2 0%, rgba(255,247,242,0) 42%), radial-gradient(circle at 52% 28%, #F8E6EE 0%, rgba(248,230,238,0) 52%), linear-gradient(125deg, #FFFDFD 0%, #FCF4F7 52%, #F6E6EC 100%)",
      }}
    >
      {/* Ambient Floating Soft Rose Orbs */}
      <div
        aria-hidden="true"
        className="landing-orb-float pointer-events-none absolute -top-24 left-[36%] w-[340px] h-[340px] rounded-full opacity-45 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(168,74,99,0.22) 0%, rgba(244,229,234,0) 70%)",
        }}
      />
      <div
        aria-hidden="true"
        className="landing-orb-float pointer-events-none absolute top-28 -left-24 w-[280px] h-[280px] rounded-full opacity-45 blur-3xl"
        style={{
          animationDelay: "-4s",
          background:
            "radial-gradient(circle, rgba(226,184,158,0.28) 0%, rgba(255,247,242,0) 70%)",
        }}
      />

      {/* Parallax Organic Wave Layers along bottom */}
      <svg
        ref={waveBackRef}
        aria-hidden="true"
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 w-[108%] -ml-[4%] h-[180px] sm:h-[225px] z-0 will-change-transform"
      >
        <path
          d="M0,120 C240,210 490,45 780,125 C1060,200 1270,95 1440,65 L1440,240 L0,240 Z"
          fill="#F5E4EB"
          opacity="0.68"
        />
      </svg>
      <svg
        ref={waveFrontRef}
        aria-hidden="true"
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 w-[108%] -ml-[4%] h-[165px] sm:h-[210px] z-0 will-change-transform"
      >
        <path
          d="M0,155 C300,90 560,225 890,150 C1150,92 1320,165 1440,130 L1440,240 L0,240 Z"
          fill="#FBF7F8"
          opacity="0.94"
        />
      </svg>

      {/* Full-Width Edge-to-Edge Hero Content */}
      <div className="relative z-10 w-full flex-1 flex flex-col justify-between pt-8 sm:pt-12 lg:pt-10 pb-8 lg:pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-4 items-center w-full my-auto">
          {/* Left Column: Eyebrow, Headline, Subtitle, CTAs */}
          <div
            ref={heroCopyRef}
            className="lg:col-span-6 pl-5 sm:pl-10 lg:pl-14 xl:pl-20 pr-5 sm:pr-10 lg:pr-6 space-y-6 text-left will-change-transform"
          >
            <div
              className="landing-hero-enter inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/90 border border-[#E2C6D0] shadow-[0_4px_14px_rgba(118,45,70,0.07)]"
              style={{ animationDelay: "0.05s" }}
            >
              <svg className="w-4 h-4 text-[#A84A63] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.92 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.08-1.01L12 2z" />
              </svg>
              <span className="text-[11px] sm:text-[12px] font-extrabold tracking-[0.09em] uppercase text-[#762D46]">
                A Smarter Way to Bring Events to Life
              </span>
            </div>

            <h1
              className="landing-hero-enter text-[38px] sm:text-[50px] xl:text-[62px] 2xl:text-[68px] font-black leading-[1.06] tracking-[-0.035em] text-[#30232A]"
              style={{ animationDelay: "0.15s" }}
            >
              One Platform. Every Event.
              <span className="block landing-brand-gradient-text mt-1">
                From Research to Reality.
              </span>
            </h1>

            <p
              className="landing-hero-enter text-[15px] sm:text-[17px] xl:text-[18px] text-[#5F4F57] leading-[1.65] max-w-[600px]"
              style={{ animationDelay: "0.26s" }}
            >
              Research your event idea, understand your audience, discover trusted service providers,
              and manage your event from planning to execution — all in one place.
            </p>

            <div
              className="landing-hero-enter flex flex-wrap items-center gap-3.5 pt-2"
              style={{ animationDelay: "0.36s" }}
            >
              <Link
                href={primaryCtaHref}
                className="landing-btn-gradient inline-flex items-center gap-2.5 px-8 py-4 rounded-full text-[15px] font-bold text-white transition-all hover:-translate-y-0.5"
              >
                <span>{isAuthenticated ? "Open Workspace" : "Get Started"}</span>
                <span aria-hidden="true" className="text-lg leading-none">
                  →
                </span>
              </Link>

              <button
                type="button"
                onClick={scrollToServices}
                className="inline-flex items-center justify-center px-8 py-4 rounded-full text-[15px] font-bold text-[#30232A] bg-white/95 border-[1.5px] border-[#421827]/75 hover:bg-[#F8EFF2] hover:border-[#762D46] hover:text-[#762D46] transition-all hover:-translate-y-0.5 shadow-[0_6px_18px_rgba(66,24,39,0.06)] cursor-pointer"
              >
                Explore Our Services
              </button>
            </div>
          </div>

          {/* Right Column: Flush-Right 4-Photo Geometric Diagonal Collage */}
          <div className="lg:col-span-6 px-5 sm:px-10 lg:px-0 landing-collage-stage">
            <div
              ref={collageRef}
              className="landing-collage-grid drop-shadow-[0_24px_38px_rgba(66,24,39,0.18)]"
            >
              {HERO_TILES.map((tile, idx) => (
                <div
                  key={tile.title}
                  ref={(el) => {
                    tileRefs.current[idx] = el;
                  }}
                  onClick={() => handleCategoryClick(tile.category)}
                  className={`landing-collage-tile landing-tile-enter ${tile.tileClass}`}
                  style={{ animationDelay: tile.delay }}
                >
                  <img src={resolveBffUrl(tile.imgPath)} alt={tile.alt} />
                  <div className="landing-tile-caption">
                    <span className="landing-tile-eyebrow">{tile.eyebrow}</span>
                    <span className="landing-tile-title">{tile.title}</span>
                    <span className="landing-tile-rule" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 6 Interactive Event Category Bubbles (No bubble selected by default) */}
        <div className="relative z-10 w-full px-5 sm:px-10 lg:px-14 xl:px-20 mt-10 sm:mt-12 pt-4 pb-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 sm:gap-4 text-center">
            {CATEGORIES.map((cat) => {
              const isSelected = selectedCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => handleCategoryClick(cat.key)}
                  className={`landing-cat-btn landing-reveal landing-reveal-scale group flex flex-col items-center gap-3 cursor-pointer focus:outline-none ${
                    isSelected ? "active" : ""
                  }`}
                  style={{ transitionDelay: cat.delay }}
                >
                  <div
                    className={`landing-cat-circle w-[76px] h-[76px] rounded-full ${cat.bgClass} ${cat.iconColorClass} border-2 border-transparent grid place-items-center transition-all duration-300 shadow-xs`}
                  >
                    {cat.icon}
                  </div>
                  <span className="landing-cat-label text-[13px] font-bold leading-snug text-[#30232A] transition-colors">
                    {cat.line1}
                    <br />
                    {cat.line2}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Interactive Category Spotlight Bar (appears only when user clicks a bubble) */}
          {activeCategory && (
            <div className="mt-6 max-w-2xl mx-auto px-5 py-3.5 rounded-2xl bg-white/95 border border-[#E9DDE1] shadow-[0_10px_26px_rgba(66,24,39,0.06)] flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left transition-all duration-300">
              <div className="text-xs sm:text-[13px] text-[#5F4F57]">
                <strong className="text-[#762D46]">{activeCategory.title}</strong>{" "}
                <span>{activeCategory.desc}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  href={primaryCtaHref}
                  className="text-xs font-bold text-[#762D46] hover:text-[#421827] inline-flex items-center gap-1"
                >
                  Plan this event <span>→</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  aria-label="Close spotlight"
                  className="w-6 h-6 rounded-full bg-[#F8EFF2] hover:bg-[#F4E5EA] text-[#762D46] text-xs font-bold grid place-items-center cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
