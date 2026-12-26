import { Link } from 'react-router-dom';

export function FinalCta() {
  return (
    <section className="relative bg-white pb-20 pt-4 lg:pb-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a1628] via-[#0f254a] to-[#173a74] px-6 py-16 text-center shadow-2xl shadow-blue-950/25 sm:px-14 lg:py-20">
          {/* Decorative glow & grid */}
          <div
            className="pointer-events-none absolute inset-0 eims-grid-dark opacity-60"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-blue-500/35 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-20 -right-12 h-64 w-64 rounded-full bg-yellow-400/20 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative mx-auto max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-yellow-400/35 bg-yellow-400/10 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-yellow-300">
              Enterprise Operations
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.7rem] lg:leading-tight">
              Take Control of Your Electronics Business.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-blue-100/90">
              Bring retail, wholesale, inventory, and repair workflows together
              inside one secure, role-based management system.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-8 py-4 text-sm font-bold text-[#0a1628] shadow-lg shadow-black/30 transition-all duration-200 hover:-translate-y-0.5 hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 sm:w-auto"
              >
                Get Started
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center rounded-xl border border-white/30 bg-white/10 px-8 py-4 text-sm font-semibold text-white backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-white/60 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:w-auto"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
