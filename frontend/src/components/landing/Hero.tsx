import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';

interface HeroSlide {
  id: string;
  image: string;
  alt: string;
  eyebrow: string;
  headlineStart: string;
  headlineAccent: string;
  description: string;
  tabLabel: string;
  tabSub: string;
}

const SLIDE_INTERVAL_MS = 6500;

const slides: HeroSlide[] = [
  {
    id: 'retail',
    image: '/assets/hero-retail.jpg',
    alt: 'Modern electronics lineup including curved monitor, laptop, smartphones, tablet with stylus, mirrorless camera, headphones, earbuds, smartwatch, smart speaker, gaming controller, portable SSD, and USB-C charger',
    eyebrow: 'Electronics Retail & Catalog',
    headlineStart: 'Run Your Entire Electronics Business From',
    headlineAccent: 'One Platform.',
    description:
      'Unify counter POS sales, product variants, barcodes, and live stock tracking across every device category in your store.',
    tabLabel: 'Retail & POS',
    tabSub: 'Devices, catalog & sales',
  },
  {
    id: 'wholesale',
    image: '/assets/hero-wholesale.jpg',
    alt: 'Modern electronics showroom opening into a stocked wholesale warehouse with laptops, monitors, tablets, smartphones, audio gear, routers, and boxed inventory',
    eyebrow: 'Wholesale & Distribution',
    headlineStart: 'Streamline Bulk Orders, Pricing &',
    headlineAccent: 'Stock Control.',
    description:
      'Move smoothly from quotation to confirmed sales order, reserved inventory, invoicing, and customer credit tracking — all on one ledger.',
    tabLabel: 'Wholesale',
    tabSub: 'Orders, tiers & warehouse',
  },
  {
    id: 'repair',
    image: '/assets/hero-repair.jpg',
    alt: 'Professional electronics repair service workbench with stereo microscope, soldering station, multimeter, laptop motherboard, disassembled smartphone, replacement screens, and spare parts',
    eyebrow: 'Repair & Service Operations',
    headlineStart: 'Manage Every Repair Job & Spare Part With',
    headlineAccent: 'Precision.',
    description:
      'Track device intake, diagnostics, technician assignments, reserved spare parts, invoicing, and warranty status from start to collection.',
    tabLabel: 'Repair & Service',
    tabSub: 'Job cards & spare parts',
  },
];

export function Hero() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActive((prev) => (prev + 1) % slides.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const current = slides[active];
  const goPrev = () => setActive((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActive((prev) => (prev + 1) % slides.length);

  return (
    <section
      id="home"
      aria-label="EIMS platform showcase"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-[#0a1628] text-white"
    >
      {/* Full-bleed crossfading local photography */}
      <div className="absolute inset-0">
        {slides.map((slide, idx) => {
          const isActive = idx === active;
          return (
            <div
              key={slide.id}
              aria-hidden={!isActive}
              className={clsx(
                'absolute inset-0 transition-opacity duration-1000 ease-in-out',
                isActive ? 'opacity-100' : 'opacity-0',
              )}
            >
              <img
                src={slide.image}
                alt={slide.alt}
                loading={idx === 0 ? 'eager' : 'lazy'}
                className={clsx(
                  'h-full w-full object-cover object-center',
                  isActive && 'eims-kenburns',
                )}
              />
            </div>
          );
        })}

        {/* Directional dark navy & royal blue overlays for crisp text contrast */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(100deg, rgba(10,22,40,0.92) 0%, rgba(10,22,40,0.78) 42%, rgba(15,35,75,0.45) 75%, rgba(10,22,40,0.58) 100%)',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(10,22,40,0.65) 0%, transparent 25%, transparent 68%, rgba(10,22,40,0.95) 100%)',
          }}
          aria-hidden="true"
        />
        {/* Subtle blue & yellow ambient accents */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(800px 420px at 8% 18%, rgba(37,99,235,0.32), transparent 60%), radial-gradient(600px 320px at 88% 82%, rgba(250,204,21,0.12), transparent 60%)',
          }}
          aria-hidden="true"
        />
      </div>

      {/* Top spacer for fixed navbar */}
      <div className="h-20 lg:h-24" aria-hidden="true" />

      {/* Foreground Hero Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="max-w-3xl" key={current.id}>
          <div className="eims-fade-up">
            <span className="inline-flex items-center gap-2.5 rounded-full border border-yellow-400/40 bg-[#0a1628]/70 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-yellow-300 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-yellow-400" aria-hidden="true" />
              {current.eyebrow}
            </span>
          </div>

          <h1 className="eims-fade-up eims-delay-1 mt-6 text-4xl font-bold leading-[1.08] tracking-tight text-white drop-shadow-sm sm:text-5xl lg:text-6xl xl:text-[4rem]">
            {current.headlineStart}{' '}
            <span className="bg-gradient-to-r from-yellow-300 via-yellow-400 to-amber-300 bg-clip-text text-transparent">
              {current.headlineAccent}
            </span>
          </h1>

          <p className="eims-fade-up eims-delay-2 mt-6 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg lg:text-xl">
            {current.description}
          </p>

          <div className="eims-fade-up eims-delay-3 mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-yellow-400 px-8 py-4 text-sm font-bold text-[#0a1628] shadow-lg shadow-black/40 transition-all duration-200 hover:-translate-y-0.5 hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200"
            >
              Get Started
              <span aria-hidden="true">→</span>
            </Link>
            <a
              href="#solutions"
              className="inline-flex items-center justify-center rounded-xl border border-white/30 bg-white/10 px-8 py-4 text-sm font-semibold text-white backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-yellow-300/60 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              Explore Solutions
            </a>
            <a
              href="#dashboard"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-blue-200 transition-colors hover:text-yellow-300"
            >
              View interface preview
              <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
      </div>

      {/* Bottom Interactive Slide Bar */}
      <div className="relative z-10 border-t border-white/10 bg-[#0a1628]/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          {/* 3 operation selector tabs */}
          <div className="grid flex-1 grid-cols-3 gap-3 sm:gap-6" role="tablist" aria-label="Hero slides">
            {slides.map((slide, idx) => {
              const isActive = idx === active;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActive(idx)}
                  className="group relative pb-1 pt-2 text-left transition-colors focus:outline-none"
                >
                  {/* Top indicator track */}
                  <span className="absolute inset-x-0 top-0 h-[2px] overflow-hidden rounded-full bg-white/15">
                    {isActive && (
                      <span
                        key={`${slide.id}-${paused ? 'paused' : 'run'}`}
                        className="eims-progress block h-full w-full bg-yellow-400"
                        style={paused ? { animationPlayState: 'paused' } : undefined}
                      />
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={clsx(
                        'font-mono text-[11px] font-bold',
                        isActive ? 'text-yellow-400' : 'text-slate-400 group-hover:text-blue-300',
                      )}
                    >
                      0{idx + 1}
                    </span>
                    <span
                      className={clsx(
                        'truncate text-xs font-semibold sm:text-sm',
                        isActive ? 'text-white' : 'text-slate-300 group-hover:text-white',
                      )}
                    >
                      {slide.tabLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 hidden truncate text-[11px] text-slate-400 sm:block">
                    {slide.tabSub}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Prev / Next controls */}
          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white transition-colors hover:border-yellow-400/60 hover:bg-white/15"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white transition-colors hover:border-yellow-400/60 hover:bg-white/15"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
