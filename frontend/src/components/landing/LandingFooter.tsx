import { Link } from 'react-router-dom';

export function LandingFooter() {
  return (
    <footer className="relative bg-[#060e1b] text-slate-300">
      {/* Crisp blue-to-yellow accent top line */}
      <div
        className="h-[3px] w-full bg-gradient-to-r from-blue-700 via-blue-400 to-yellow-400"
        aria-hidden="true"
      />

      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          {/* Brand */}
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-900 text-xs font-bold text-white ring-1 ring-white/15">
                EI
                <span
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#060e1b] bg-yellow-400"
                  aria-hidden="true"
                />
              </span>
              <span className="text-lg font-bold tracking-tight text-white">
                EI<span className="text-yellow-400">MS</span>
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-400">
              Electronics Inventory Management System — one platform for retail,
              wholesale, and repair operations sharing a single inventory
              ledger.
            </p>
          </div>

          {/* Navigation */}
          <nav aria-label="Footer navigation">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-yellow-400">
              Navigation
            </h3>
            <ul className="mt-4 space-y-2.5">
              {[
                { label: 'Home', href: '#home' },
                { label: 'Solutions', href: '#solutions' },
                { label: 'Features', href: '#features' },
                { label: 'How It Works', href: '#how-it-works' },
                { label: 'About', href: '#about' },
              ].map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="text-sm text-slate-400 transition-colors hover:text-yellow-300"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
              <li>
                <Link
                  to="/login"
                  className="text-sm text-slate-400 transition-colors hover:text-yellow-300"
                >
                  Sign In
                </Link>
              </li>
            </ul>
          </nav>

          {/* Solutions */}
          <nav aria-label="Footer solutions">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-yellow-400">
              Solutions
            </h3>
            <ul className="mt-4 space-y-2.5">
              {[
                'Retail Management',
                'Wholesale Management',
                'Repair Management',
                'Inventory & Audit',
              ].map((label) => (
                <li key={label}>
                  <a
                    href="#solutions"
                    className="text-sm text-slate-400 transition-colors hover:text-yellow-300"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row">
          <span>
            © {new Date().getFullYear()} EIMS — Electronics Inventory Management
            System. All rights reserved.
          </span>
          <span className="text-slate-400">
            Retail · Wholesale · Repair
          </span>
        </div>
      </div>
    </footer>
  );
}
