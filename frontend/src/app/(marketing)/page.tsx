import ScrollProgress from "@/features/landing/components/ScrollProgress";
import Header from "@/features/landing/components/Header";
import Hero from "@/features/landing/components/Hero";
// import MetricsStrip from "@/features/landing/components/MetricsStrip";
import Services from "@/features/landing/components/Services";
import HowItWorks from "@/features/landing/components/HowItWorks";
import WhyUs from "@/features/landing/components/WhyUs";
import Footer from "@/features/landing/components/Footer";
import LandingRevealObserver from "@/features/landing/components/LandingRevealObserver";

export default function HomePage() {
  return (
    <div className="relative min-h-screen flex flex-col landing-canvas-bg overflow-x-clip">
      {/* Continuous Champagne Deco Arcs Background Texture (Balanced Strength) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 landing-pattern-deco"
      />

      {/* Scroll progress indicator along top edge */}
      <ScrollProgress />

      {/* Scroll-triggered reveals & card cursor spotlight */}
      <LandingRevealObserver />

      {/* Dynamic Sticky Light Glass Header */}
      <Header />

      {/* Full-Screen Edge-to-Edge Hero & 6 Event Category Bubbles */}
      <div className="relative z-10">
        <Hero />
      </div>

      {/* Full-Width Fluid Main Content */}
      <main className="relative z-10 flex-1 w-full px-5 sm:px-10 lg:px-14 xl:px-20 py-14 sm:py-16 space-y-24">
        {/* <MetricsStrip /> */}
        <Services />
        <HowItWorks />
        <WhyUs />
      </main>

      {/* Deep Burgundy Footer */}
      <div className="relative z-10">
        <Footer />
      </div>
    </div>
  );
}
