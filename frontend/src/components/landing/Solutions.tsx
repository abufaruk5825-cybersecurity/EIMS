interface Solution {
  icon: string;
  title: string;
  accent: string;
  points: string[];
}

const solutions: Solution[] = [
  {
    icon: '🛒',
    title: 'Retail Management',
    accent: 'from-blue-500 to-blue-700',
    points: [
      'Point of Sale',
      'Sales and invoicing',
      'Customer management',
    ],
  },
  {
    icon: '📦',
    title: 'Wholesale Management',
    accent: 'from-cyan-500 to-blue-700',
    points: [
      'Bulk orders',
      'Wholesale pricing',
      'Customer accounts',
    ],
  },
  {
    icon: '🔧',
    title: 'Repair Management',
    accent: 'from-indigo-500 to-blue-800',
    points: [
      'Repair registration',
      'Technician assignment',
      'Repair tracking',
      'Spare-parts management',
    ],
  },
];

export function Solutions() {
  return (
    <section id="solutions" className="scroll-mt-16 bg-white py-20 lg:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
            Business Solutions
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Three operations. One platform.
          </h2>
          <p className="mt-4 text-base text-slate-600">
            Retail, wholesale and repair share one product catalog, one
            inventory ledger and one customer base — so stock is never counted
            twice and never sold twice.
          </p>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {solutions.map((s) => (
            <article
              key={s.title}
              className="group rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-900/5"
            >
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${s.accent} text-xl shadow-md`}
                aria-hidden="true"
              >
                {s.icon}
              </div>
              <h3 className="mt-5 text-lg font-semibold text-slate-900">
                {s.title}
              </h3>
              <ul className="mt-4 space-y-2.5">
                {s.points.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-sm text-slate-600">
                    <span
                      className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-700"
                      aria-hidden="true"
                    >
                      ✓
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
