"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/features/authentication/context/AuthContext";

const NAV_LINKS = [
  { label: "Home", href: "/#top", spy: "top" },
  { label: "Services", href: "/#services", spy: "services" },
  { label: "Venues & Providers", href: "/#services", spy: "venues" },
  { label: "How It Works", href: "/#how-it-works", spy: "how-it-works" },
  { label: "Why Us", href: "/#why-us", spy: "why-us" },
] as const;

export default function Header() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("top");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isAuthenticated, user } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 24);

      const triggerY = y + 180;
      const sections = document.querySelectorAll<HTMLElement>("[data-landing-section]");
      let current = "top";
      sections.forEach((sec) => {
        if (sec.offsetTop <= triggerY && sec.dataset.landingSection) {
          current = sec.dataset.landingSection;
        }
      });
      setActiveSection(current);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setMobileMenuOpen(false);
    if (href === "/#top") {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (href.startsWith("/#")) {
      e.preventDefault();
      const targetId = href.replace("/#", "");
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full backdrop-blur-md transition-all duration-300 ${
        isScrolled
          ? "bg-white/92 border-b border-[#E2C6D0] shadow-[0_10px_30px_rgba(66,24,39,0.09)]"
          : "bg-white/95 border-b border-[#E9DDE1] shadow-[0_4px_18px_rgba(66,24,39,0.04)]"
      }`}
    >
      <div
        className={`w-full px-5 sm:px-10 lg:px-14 xl:px-20 flex items-center justify-between gap-4 transition-[height] duration-300 ${
          isScrolled ? "h-[64px]" : "h-[76px]"
        }`}
      >
        {/* Brand */}
        <Link
          href="/"
          className="flex items-center gap-3 font-extrabold text-[19px] tracking-tight text-[#30232A] group shrink-0"
        >
          <div
            className="w-10 h-10 rounded-full grid place-items-center text-white font-black text-lg shadow-[0_6px_16px_rgba(118,45,70,0.3)] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-6deg]"
            style={{
              background: "linear-gradient(135deg, #421827 0%, #762D46 52%, #B5546F 100%)",
            }}
          >
            E
          </div>
          <span className="transition-colors group-hover:text-[#762D46]">
            Event Manager
          </span>
        </Link>

        {/* Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-8 text-[14px] font-semibold">
          {NAV_LINKS.map((item) => {
            const isActive = activeSection === item.spy;
            return (
              <a
                key={item.label}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className={`relative py-1 transition-colors duration-200 after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-[-2px] after:h-[2.5px] after:rounded-full after:bg-[#762D46] after:transition-transform after:duration-200 ${
                  isActive
                    ? "text-[#421827] after:scale-x-100"
                    : "text-[#6E5C65] hover:text-[#421827] after:scale-x-0 hover:after:scale-x-100"
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Desktop CTA Buttons */}
        <div className="hidden sm:flex items-center gap-2.5 sm:gap-3 shrink-0">
          {isAuthenticated ? (
            <Link
              href="/profile"
              className="landing-btn-gradient px-5 py-2.5 rounded-full text-[13px] font-bold text-white transition-all hover:-translate-y-0.5"
            >
              My Profile ({user?.first_name || "Account"})
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="px-5 py-2 rounded-full text-[13px] font-bold text-[#421827] bg-white border border-[#D8B9C5] hover:bg-[#F8EFF2] hover:border-[#762D46] transition-all"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="landing-btn-gradient px-5 py-2.5 rounded-full text-[13px] font-bold text-white transition-all hover:-translate-y-0.5"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile Controls */}
        <div className="flex sm:hidden items-center gap-2">
          {isAuthenticated ? (
            <Link
              href="/profile"
              className="landing-btn-gradient px-3.5 py-1.5 text-xs font-bold text-white rounded-full"
            >
              Profile
            </Link>
          ) : (
            <Link
              href="/login"
              className="px-3.5 py-1.5 text-xs font-bold text-[#421827] bg-white border border-[#D8B9C5] rounded-full"
            >
              Login
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="p-2 text-[#421827] rounded-xl hover:bg-[#F8EFF2]"
            aria-label="Toggle navigation"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileMenuOpen && (
        <div className="sm:hidden px-5 py-4 bg-white border-t border-[#E9DDE1] shadow-lg flex flex-col gap-2.5">
          {NAV_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.href}
              onClick={(e) => handleLinkClick(e, item.href)}
              className="text-sm font-semibold text-[#421827] hover:text-[#762D46] py-1.5"
            >
              {item.label}
            </a>
          ))}
          <div className="pt-3 border-t border-[#F4E5EA] flex gap-2">
            {isAuthenticated ? (
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="landing-btn-gradient w-full py-2.5 text-center text-xs font-bold text-white rounded-full"
              >
                My Profile ({user?.first_name || "Account"})
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-1/2 py-2.5 text-center text-xs font-bold text-[#421827] border border-[#D8B9C5] rounded-full"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="landing-btn-gradient w-1/2 py-2.5 text-center text-xs font-bold text-white rounded-full"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
