"use client";

import { useEffect, useRef, useState } from "react";

interface MetricDef {
  target: number;
  decimals?: number;
  suffix: string;
  label: string;
}

const METRICS: MetricDef[] = [
  { target: 500, suffix: "+", label: "Verified Vendors & Venues" },
  { target: 12400, suffix: "+", label: "Audience Survey Responses" },
  { target: 98, suffix: "%", label: "Events Delivered On Budget" },
  { target: 4.9, decimals: 1, suffix: "★", label: "Average Partner Rating" },
];

export default function MetricsStrip() {
  const sectionRef = useRef<HTMLElement>(null);
  const [values, setValues] = useState<string[]>(METRICS.map((m) => `0${m.suffix}`));
  const startedRef = useRef(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setValues(
        METRICS.map((m) =>
          (m.decimals ? m.target.toFixed(m.decimals) : m.target.toLocaleString()) + m.suffix
        )
      );
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !startedRef.current) {
            startedRef.current = true;
            const duration = 1200;
            const startTime = performance.now();

            const tick = (now: number) => {
              const t = Math.min(1, (now - startTime) / duration);
              const eased = 1 - Math.pow(1 - t, 3);
              setValues(
                METRICS.map((m) => {
                  const val = m.target * eased;
                  const formatted = m.decimals
                    ? val.toFixed(m.decimals)
                    : Math.round(val).toLocaleString();
                  return `${formatted}${m.suffix}`;
                })
              );
              if (t < 1) {
                requestAnimationFrame(tick);
              }
            };
            requestAnimationFrame(tick);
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
      ref={sectionRef}
      className="landing-reveal grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
    >
      {METRICS.map((item, idx) => (
        <div
          key={item.label}
          className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E9DDE1] shadow-[0_8px_22px_rgba(66,24,39,0.04)] text-center hover:-translate-y-1 transition-transform"
        >
          <div className="text-2xl sm:text-3xl font-black landing-brand-gradient-text tabular-nums">
            {values[idx]}
          </div>
          <p className="text-xs font-semibold text-[#75666D] mt-1">{item.label}</p>
        </div>
      ))}
    </section>
  );
}
