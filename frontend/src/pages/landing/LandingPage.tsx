import { LandingNav } from '../../components/landing/LandingNav';
import { Hero } from '../../components/landing/Hero';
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
    <div className="bg-white">
      <LandingNav />
      <main>
        <Hero />
        <Solutions />
        <Features />
        <HowItWorks />
        <section id="dashboard" className="scroll-mt-16 bg-slate-50 py-20 lg:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
                Dashboard Preview
              </span>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                One workspace for every operation
              </h2>
              <p className="mt-4 text-base text-slate-600">
                Retail, wholesale and repair live side by side over the same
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
