"use client";

import { useEffect } from "react";

export default function LandingRevealObserver() {
  useEffect(() => {
    const reveals = Array.from(document.querySelectorAll<HTMLElement>(".landing-reveal"));
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      reveals.forEach((el) => el.classList.add("landing-in-view"));
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("landing-in-view");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: "0px 0px -36px 0px" }
      );

      reveals.forEach((el) => observer.observe(el));

      return () => observer.disconnect();
    }
  }, []);

  useEffect(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".landing-spotlight-card"));
    const handlers: Array<{ el: HTMLElement; fn: (e: PointerEvent) => void }> = [];

    cards.forEach((card) => {
      const fn = (e: PointerEvent) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
      };
      card.addEventListener("pointermove", fn);
      handlers.push({ el: card, fn });
    });

    return () => {
      handlers.forEach(({ el, fn }) => el.removeEventListener("pointermove", fn));
    };
  }, []);

  return null;
}
