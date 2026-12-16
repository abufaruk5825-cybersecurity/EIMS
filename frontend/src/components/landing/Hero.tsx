import { Link } from 'react-router-dom';
import { DashboardPreview } from './DashboardPreview';

export function Hero() {
  return (
    <section id="home" className="relative overflow-hidden bg-slate-900 pt-16">
      {/* Deep navy gradient */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(1100px 500px at 15% -10%, rgba(37,99,235,0.35), transparent 60%), radial-gradient(900px 420px at 90% 0%, rgba(29,78,216,0.28), transparent 55%)',
        }}
        aria-hidden="true"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:pb-24 lg:pt-24">
        {/* Copy */}
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
            Release 1 — retail, wholesale &amp; repair in one platform
          </span>

          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
            Manage Your Electronics Business{' '}
            <span className="bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent">
              Smarter.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
            One intelligent platform to manage electronics retail, wholesale
            operations, inventory and repair services with confidence.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              to="/login"
              className="rounded-lg bg-blue-600 px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/40 transition-colors hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            >
              Get Started
            </Link>
            <a
              href="#features"
              className="rounded-lg border border-slate-600 px-7 py-3 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              Explore Features
            </a>
          </div>

          <p className="mt-6 text-xs text-slate-500">
            Secure sign-in required for all business modules — your data never
            appears on this public page.
          </p>
        </div>

        {/* Preview */}
        <div className="lg:pl-4">
          <DashboardPreview />
        </div>
      </div>
    </section>
  );
}
