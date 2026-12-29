import ScrollProgress from "@/features/landing/components/ScrollProgress";
import Header from "@/features/landing/components/Header";
import Hero from "@/features/landing/components/Hero";
import MetricsStrip from "@/features/landing/components/MetricsStrip";
import Services from "@/features/landing/components/Services";
import HowItWorks from "@/features/landing/components/HowItWorks";
import WhyUs from "@/features/landing/components/WhyUs";
import Footer from "@/features/landing/components/Footer";
import LandingRevealObserver from "@/features/landing/components/LandingRevealObserver";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FBF7F8] overflow-x-clip">
      {/* Scroll progress indicator along top edge */}
      <ScrollProgress />

      {/* Scroll-triggered reveals & card cursor spotlight */}
      <LandingRevealObserver />

      {/* Dynamic Sticky Light Glass Header */}
      <Header />

      {/* Full-Screen Edge-to-Edge Hero & 6 Event Category Bubbles */}
      <Hero />

      {/* Full-Width Fluid Main Content */}
      <main className="flex-1 w-full px-5 sm:px-10 lg:px-14 xl:px-20 py-14 sm:py-16 space-y-24">
        <MetricsStrip />
        <Services />
        <HowItWorks />
        <WhyUs />
      </main>

      {/* Deep Burgundy Footer */}
      <Footer />
    </div>
  );
}
