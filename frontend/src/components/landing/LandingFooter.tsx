import { Link } from 'react-router-dom';

export function LandingFooter() {
  return (
    <footer className="border-t border-slate-800 bg-slate-950 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          {/* Brand */}
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-xs font-bold text-white">
                EI
              </span>
              <span className="text-base font-bold tracking-tight text-white">
                EI<span className="text-blue-400">MS</span>
              </span>
            </div>
            <p className="mt-4 max-w-sm text-xs leading-relaxed text-slate-500">
              Electronics Inventory Management System — one platform for
              retail, wholesale and repair operations with a single shared
              inventory ledger.
            </p>
          </div>

          {/* Navigation */}
          <nav aria-label="Footer navigation">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              Navigation
            </h3>
            <ul className="mt-4 space-y-2.5">
              {[
                { label: 'Home', href: '#home' },
                { label: 'Features', href: '#features' },
                { label: 'How It Works', href: '#how-it-works' },
                { label: 'About', href: '#about' },
              ].map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="text-xs text-slate-500 transition-colors hover:text-blue-400"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
              <li>
                <Link
                  to="/login"
                  className="text-xs text-slate-500 transition-colors hover:text-blue-400"
                >
                  Sign In
                </Link>
              </li>
            </ul>
          </nav>

          {/* Solutions */}
          <nav aria-label="Footer solutions">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              Solutions
            </h3>
            <ul className="mt-4 space-y-2.5">
              {[
                'Retail Management',
                'Wholesale Management',
                'Repair Management',
              ].map((label) => (
                <li key={label}>
                  <a
                    href="#solutions"
                    className="text-xs text-slate-500 transition-colors hover:text-blue-400"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 border-t border-slate-800 pt-6 text-center text-[11px] text-slate-600">
          © {new Date().getFullYear()} EIMS — Electronics Inventory Management
          System. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
