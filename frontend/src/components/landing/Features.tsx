interface Feature {
  icon: string;
  title: string;
  description: string;
  /** live = implemented in the current foundation; building = approved Release 1 scope in active development */
  status: 'live' | 'building';
}

const features: Feature[] = [
  {
    icon: '📊',
    title: 'Smart inventory management',
    description:
      'A single append-only stock ledger records every receipt, sale, return and repair-parts consumption with full traceability.',
    status: 'building',
  },
  {
    icon: '🏷',
    title: 'Product and barcode management',
    description:
      'One catalog with categories, brands, variants, SKUs and multiple barcodes — shared by all three operations.',
    status: 'building',
  },
  {
    icon: '🏭',
    title: 'Supplier and purchasing management',
    description:
      'Purchase orders, goods receiving and supplier records — stock increases only when goods are physically accepted.',
    status: 'building',
  },
  {
    icon: '🛒',
    title: 'Sales and POS',
    description:
      'Fast counter checkout with barcode scanning, payment recording and receipts for everyday retail.',
    status: 'building',
  },
  {
    icon: '📦',
    title: 'Wholesale order management',
    description:
      'Quotation to sales order to invoice — with wholesale price tiers and customer accounts.',
    status: 'building',
  },
  {
    icon: '🔧',
    title: 'Repair and warranty tracking',
    description:
      'Job cards from intake to collection, technician assignment, parts consumption and warranty follow-up.',
    status: 'building',
  },
  {
    icon: '📈',
    title: 'Reports and analytics',
    description:
      'Stock, sales, repair revenue and audit reports calculated from real backend data — never hardcoded figures.',
    status: 'building',
  },
  {
    icon: '🔐',
    title: 'User roles and security',
    description:
      'Secure sign-in, hashed passwords, rotating sessions and role-based permissions enforced on every endpoint.',
    status: 'live',
  },
];

function StatusBadge({ status }: { status: Feature['status'] }) {
  return status === 'live' ? (
    <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-green-700">
      Live foundation
    </span>
  ) : (
    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
      In development
    </span>
  );
}

export function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-16 bg-gradient-to-b from-slate-50 to-white py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
            Key Features
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Everything your counter, warehouse and workshop need
          </h2>
          <p className="mt-4 text-base text-slate-600">
            Each capability below is part of the approved Release 1 scope and
            is being built against it — status shown per feature, no inflated
            promises.
          </p>
        </div>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <article
              key={f.title}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-lg"
                  aria-hidden="true"
                >
                  {f.icon}
                </div>
                <StatusBadge status={f.status} />
              </div>
              <h3 className="mt-4 text-sm font-semibold leading-snug text-slate-900">
                {f.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {f.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
