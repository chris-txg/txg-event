"use client";

import { useEffect, useState } from "react";

export default function ScrollProgress() {
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (totalHeight > 0) {
        const progress = (window.scrollY / totalHeight) * 100;
        setScrollProgress(Math.min(100, Math.max(0, progress)));
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 h-[3.5px] z-50 pointer-events-none transition-[width] duration-75 ease-out"
      style={{
        width: `${scrollProgress}%`,
        background: "linear-gradient(90deg, #421827 0%, #762D46 45%, #C66D86 100%)",
        boxShadow: "0 0 12px rgba(168, 74, 99, 0.55)",
      }}
    />
  );
}
