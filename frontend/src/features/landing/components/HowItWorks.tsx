"use client";

import { useEffect, useRef, useState } from "react";

const STEPS = [
  {
    num: "01",
    title: "Research",
    desc: "Survey your audience and confirm real demand before committing budget.",
    delay: "0.08s",
  },
  {
    num: "02",
    title: "Plan",
    desc: "Set your event scope, target budget, privacy visibility, and key milestones.",
    delay: "0.20s",
  },
  {
    num: "03",
    title: "Discover",
    desc: "Find verified vendors & event managers, chat directly, and lock agreed quotations.",
    delay: "0.32s",
  },
  {
    num: "04",
    title: "Execute",
    desc: "Deliver your event smoothly, rate your team, and review final spend savings.",
    delay: "0.44s",
  },
];

export default function HowItWorks() {
  const sectionRef = useRef<HTMLElement>(null);
  const [lineVisible, setLineVisible] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setLineVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.2 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="how-it-works"
      data-landing-section="how-it-works"
      ref={sectionRef}
      className="landing-reveal relative p-7 sm:p-10 rounded-3xl bg-gradient-to-br from-white via-[#FFFDFD] to-[#F8EEF2] border border-[#E9DDE1] shadow-[0_14px_36px_rgba(66,24,39,0.05)] overflow-hidden"
    >
      <div className="mb-9">
        <div className="text-[11px] font-extrabold tracking-[0.16em] uppercase text-[#A84A63] mb-1.5">
          Simple process
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#30232A] tracking-tight">
          How Event Manager works
        </h2>
      </div>

      {/* Self-Drawing Horizontal Connector Line on Desktop */}
      <div className="hidden lg:block relative mb-6 mx-8 h-[3px] rounded-full bg-[#EFE0E6] overflow-hidden">
        <div
          className={`h-full w-full rounded-full bg-gradient-to-r from-[#421827] via-[#762D46] to-[#C66D86] origin-left transition-transform duration-[1200ms] ease-out ${
            lineVisible ? "scale-x-100" : "scale-x-0"
          }`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {STEPS.map((step) => (
          <div
            key={step.num}
            style={{ transitionDelay: step.delay }}
            className="landing-reveal group p-4 rounded-2xl hover:bg-[#F6E9EE]/80 hover:-translate-y-1 transition-all duration-300 flex items-start gap-3.5"
          >
            <div className="w-10 h-10 shrink-0 rounded-xl bg-[#F4E5EA] text-[#762D46] font-black text-sm grid place-items-center shadow-xs transition-all duration-200 group-hover:bg-[#762D46] group-hover:text-white group-hover:scale-105 group-hover:rotate-[-4deg]">
              {step.num}
            </div>
            <div>
              <h3 className="text-base font-bold text-[#30232A] mb-1">{step.title}</h3>
              <p className="text-xs text-[#75666D] leading-relaxed">{step.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
