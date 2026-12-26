import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';

const links = [
  { label: 'Home', href: '#home' },
  { label: 'Solutions', href: '#solutions' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'About', href: '#about' },
  { label: 'Contact', href: '#contact' },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={clsx(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300',
        scrolled
          ? 'border-b border-slate-200/80 bg-white/95 shadow-sm shadow-slate-900/5 backdrop-blur-md'
          : 'border-b border-white/10 bg-[#0a1628]/45 backdrop-blur-md',
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:h-[72px] lg:px-8">
        {/* Brand */}
        <a href="#home" className="flex items-center gap-2.5" aria-label="EIMS home">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-900 text-sm font-bold text-white shadow-md shadow-blue-950/30 ring-1 ring-white/20">
            EI
            <span
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-yellow-400"
              aria-hidden="true"
            />
          </span>
          <span
            className={clsx(
              'text-lg font-bold tracking-tight transition-colors',
              scrolled ? 'text-[#0a1628]' : 'text-white',
            )}
          >
            EI
            <span className={scrolled ? 'text-blue-600' : 'text-yellow-400'}>
              MS
            </span>
          </span>
        </a>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Main navigation">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={clsx(
                'text-sm font-medium transition-colors',
                scrolled
                  ? 'text-slate-600 hover:text-blue-700'
                  : 'text-slate-200 hover:text-yellow-300',
              )}
            >
              {l.label}
            </a>
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          <Link
            to="/shop"
            className={clsx(
              'rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              scrolled
                ? 'border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border border-white/25 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            Shop Online
          </Link>
          <Link
            to="/login"
            className={clsx(
              'rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              scrolled
                ? 'text-slate-700 hover:bg-slate-100'
                : 'text-white hover:bg-white/10',
            )}
          >
            Staff Sign In
          </Link>
          <Link
            to="/login"
            className={clsx(
              'rounded-lg px-5 py-2.5 text-sm font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5',
              scrolled
                ? 'bg-blue-700 text-white hover:bg-blue-800 shadow-blue-900/20'
                : 'bg-yellow-400 text-[#0a1628] hover:bg-yellow-300 shadow-black/25',
            )}
          >
            Get Started
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label="Toggle navigation menu"
          className={clsx(
            'rounded-lg p-2 transition-colors lg:hidden',
            scrolled
              ? 'text-slate-700 hover:bg-slate-100'
              : 'text-white hover:bg-white/10',
          )}
        >
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {/* Mobile menu */}
      <div
        id="mobile-menu"
        className={clsx(
          'overflow-hidden border-t border-slate-200 bg-white shadow-lg transition-[max-height] duration-300 lg:hidden',
          open ? 'max-h-[420px]' : 'max-h-0',
        )}
      >
        <nav className="flex flex-col gap-1 px-4 py-4" aria-label="Mobile navigation">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
            >
              {l.label}
            </a>
          ))}
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-4">
            <Link
              to="/shop"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-blue-50 px-4 py-2.5 text-center text-sm font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
            >
              Shop Online
            </Link>
            <div className="flex gap-3">
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Staff Sign In
              </Link>
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg bg-blue-700 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-blue-800"
              >
                Get Started
              </Link>
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}
