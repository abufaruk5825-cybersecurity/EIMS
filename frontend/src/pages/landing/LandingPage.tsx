import { LandingNav } from '../../components/landing/LandingNav';
import { Hero } from '../../components/landing/Hero';
import { MarqueeSection } from '../../components/landing/MarqueeSection';
import { Solutions } from '../../components/landing/Solutions';
import { Features } from '../../components/landing/Features';
import { HowItWorks } from '../../components/landing/HowItWorks';
import { DashboardPreview } from '../../components/landing/DashboardPreview';
import { About, Contact } from '../../components/landing/AboutContact';
import { FinalCta } from '../../components/landing/FinalCta';
import { LandingFooter } from '../../components/landing/LandingFooter';

/**
 * Public marketing landing page.
 * Fully unauthenticated — contains no business data and no access to app modules.
 */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <LandingNav />
      <main>
        <Hero />
        <MarqueeSection />
        <Solutions />
        <Features />
        <HowItWorks />
        <section
          id="dashboard"
          className="relative scroll-mt-16 overflow-hidden bg-white py-20 lg:py-28"
        >
          <div
            className="pointer-events-none absolute -top-20 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-blue-100/70 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute bottom-10 right-0 h-64 w-64 rounded-full bg-yellow-100/60 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700">
                <span className="h-1.5 w-1.5 rounded-full bg-yellow-500" aria-hidden="true" />
                Interface Preview
              </span>
              <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#0a1628] sm:text-4xl">
                One workspace for every operation
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Retail, wholesale, and repair live side by side over the same
                inventory ledger — secured behind sign-in.
              </p>
            </div>
            <div className="mt-14">
              <DashboardPreview />
            </div>
          </div>
        </section>
        <About />
        <Contact />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
