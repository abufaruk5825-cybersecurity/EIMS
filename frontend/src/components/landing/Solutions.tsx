interface Solution {
  title: string;
  eyebrow: string;
  image: string;
  imageAlt: string;
  accentBar: string;
  badgeClass: string;
  description: string;
  points: string[];
}

const solutions: Solution[] = [
  {
    eyebrow: '01 · Storefront',
    title: 'Retail Management',
    image: '/assets/hero-retail.jpg',
    imageAlt: 'Consumer electronics lineup including laptop, monitor, smartphones, tablet, camera, and audio devices',
    accentBar: 'from-blue-600 to-blue-400',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description:
      'Run fast, accurate counter operations backed directly by your live warehouse inventory.',
    points: [
      'Point of Sale & receipts',
      'Returns & void audit trail',
      'Walk-in & account customers',
    ],
  },
  {
    eyebrow: '02 · Distribution',
    title: 'Wholesale Management',
    image: '/assets/hero-wholesale.jpg',
    imageAlt: 'Electronics showroom and stocked wholesale warehouse shelves',
    accentBar: 'from-[#0a1628] to-blue-700',
    badgeClass: 'bg-slate-100 text-[#0a1628] border-slate-200',
    description:
      'Handle bulk buyers with structured quotes, stock reservations, and credit-aware invoicing.',
    points: [
      'Quotations to sales orders',
      'Wholesale price tiers',
      'Receivables & credit tracking',
    ],
  },
  {
    eyebrow: '03 · Workshop',
    title: 'Repair Management',
    image: '/assets/hero-repair.jpg',
    imageAlt: 'Electronics repair workbench with microscope, laptop motherboard, smartphone, and spare parts',
    accentBar: 'from-yellow-500 to-amber-400',
    badgeClass: 'bg-yellow-50 text-amber-800 border-yellow-200',
    description:
      'Control device intake through collection while drawing spare parts from the same stock ledger.',
    points: [
      'Job cards & diagnostics',
      'Technician assignment & status',
      'Spare-parts reservation & warranty',
    ],
  },
];

export function Solutions() {
  return (
    <section
      id="solutions"
      className="relative scroll-mt-16 overflow-hidden bg-white py-20 lg:py-28"
    >
      {/* Subtle decorative surface accents */}
      <div
        className="pointer-events-none absolute inset-0 eims-dots-light opacity-60"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-100/70 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-yellow-100/60 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700">
            <span className="h-1.5 w-1.5 rounded-full bg-yellow-500" aria-hidden="true" />
            Business Solutions
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#0a1628] sm:text-4xl">
            Three operations. One shared ledger.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Retail, wholesale, and repair share one product catalog, one
            inventory ledger, and one customer base — so stock is never counted
            twice and never sold twice.
          </p>
        </div>

        <div className="mt-14 grid gap-7 md:grid-cols-3">
          {solutions.map((s) => (
            <article
              key={s.title}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-blue-300 hover:shadow-2xl hover:shadow-blue-950/10"
            >
              {/* Top color bar */}
              <div className={`h-1.5 w-full bg-gradient-to-r ${s.accentBar}`} />

              {/* Local electronics image header */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                <img
                  src={s.image}
                  alt={s.imageAlt}
                  loading="lazy"
                  className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a1628]/60 via-transparent to-transparent"
                  aria-hidden="true"
                />
                <span
                  className={`absolute left-4 top-4 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider shadow-sm backdrop-blur-sm ${s.badgeClass}`}
                >
                  {s.eyebrow}
                </span>
              </div>

              <div className="flex flex-1 flex-col p-6">
                <h3 className="text-lg font-bold text-[#0a1628]">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {s.description}
                </p>
                <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5">
                  {s.points.map((p) => (
                    <li
                      key={p}
                      className="flex items-start gap-2.5 text-sm font-medium text-slate-700"
                    >
                      <span
                        className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
