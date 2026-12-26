interface Feature {
  title: string;
  description: string;
  status: 'live' | 'building';
  icon: React.ReactNode;
}

const iconProps = {
  className: 'h-5 w-5',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

const features: Feature[] = [
  {
    title: 'Smart inventory ledger',
    description:
      'An append-only stock movement ledger records every receipt, sale, return, and repair-parts draw with full traceability.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M12 2L2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5M2 12l10 5 10-5" />
      </svg>
    ),
  },
  {
    title: 'Product & barcode catalog',
    description:
      'One catalog with categories, brands, variants, SKUs, and barcodes — shared across retail, wholesale, and repair.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
        <circle cx="7" cy="7" r="1.2" />
      </svg>
    ),
  },
  {
    title: 'Suppliers & purchasing',
    description:
      'Manage supplier records with purchase orders and goods receiving planned so stock increases only on verified receipt.',
    status: 'building',
    icon: (
      <svg {...iconProps}>
        <path d="M3 21h18M5 21V9l7-4 7 4v12M9 13h6M9 17h6" />
      </svg>
    ),
  },
  {
    title: 'Retail sales & POS API',
    description:
      'Atomic retail checkout, voids, and returns backed by row-level stock locking; dedicated counter UI in progress.',
    status: 'building',
    icon: (
      <svg {...iconProps}>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.7 13.4a2 2 0 002 1.6h9.7a2 2 0 002-1.6L23 6H6" />
      </svg>
    ),
  },
  {
    title: 'Wholesale order workflow',
    description:
      'Quotations to confirmed sales orders, stock reservations, invoicing, payments, credit notes, and receivables.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
        <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
      </svg>
    ),
  },
  {
    title: 'Repair & warranty tracking',
    description:
      'Job cards from intake to collection, diagnosis, technician assignment, spare-parts consumption, and warranty checks.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
      </svg>
    ),
  },
  {
    title: 'Live reports & audit log',
    description:
      'Dashboard KPIs, sales, wholesale, repair, inventory, and immutable audit reports calculated from real database rows.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M18 20V10M12 20V4M6 20v-6" />
      </svg>
    ),
  },
  {
    title: 'User roles & security',
    description:
      'Argon2id password hashing, rotating refresh tokens, account lockout, and RBAC permission guards on every endpoint.',
    status: 'live',
    icon: (
      <svg {...iconProps}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
];

function StatusBadge({ status }: { status: Feature['status'] }) {
  return status === 'live' ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
      <span className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-hidden="true" />
      Available
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-yellow-300 bg-yellow-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
      <span className="h-1.5 w-1.5 rounded-full bg-yellow-500" aria-hidden="true" />
      In progress
    </span>
  );
}

export function Features() {
  return (
    <section
      id="features"
      className="relative scroll-mt-16 overflow-hidden border-y border-slate-200/80 bg-gradient-to-b from-[#f3f6fc] via-[#f8fafd] to-[#eef3fb] py-20 lg:py-28"
    >
      <div
        className="pointer-events-none absolute inset-0 eims-grid-light opacity-70"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-64 w-[40rem] -translate-x-1/2 rounded-full bg-blue-200/35 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-yellow-300/80 bg-yellow-50 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-800">
            Key Capabilities
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#0a1628] sm:text-4xl">
            Built for your counter, warehouse, and workshop
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Every capability below reflects the actual EIMS Release 1 platform —
            honest module status shown on each card with zero inflated promises.
          </p>
        </div>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <article
              key={f.title}
              className="group relative flex flex-col rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-xl hover:shadow-blue-950/10"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#0a1628] to-blue-800 text-yellow-400 shadow-md shadow-blue-950/15 transition-transform duration-300 group-hover:scale-105">
                  {f.icon}
                </div>
                <StatusBadge status={f.status} />
              </div>
              <h3 className="mt-5 text-[15px] font-bold leading-snug text-[#0a1628]">
                {f.title}
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                {f.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
