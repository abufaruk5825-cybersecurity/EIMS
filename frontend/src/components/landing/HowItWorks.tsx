const steps = [
  {
    n: '01',
    title: 'Receive & catalog stock',
    text: 'Organize products, variants, and barcodes under suppliers and warehouses with traceable opening and purchase entries.',
  },
  {
    n: '02',
    title: 'Track the shared ledger',
    text: 'Every movement lands in one append-only ledger with live balances, reservations, counts, and low-stock flags.',
  },
  {
    n: '03',
    title: 'Sell retail or wholesale',
    text: 'Handle counter POS transactions or quotation-to-invoice wholesale orders using separate pricing tiers and accounts.',
  },
  {
    n: '04',
    title: 'Run repair workflows',
    text: 'Log device intake, assign technicians, reserve and consume spare parts from the same inventory, and track warranties.',
  },
  {
    n: '05',
    title: 'Review live performance',
    text: 'Inspect sales, wholesale receivables, repair activity, inventory valuation, and audit logs from real database rows.',
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="relative scroll-mt-16 overflow-hidden bg-[#0a1628] py-20 text-white lg:py-28"
    >
      {/* Atmospheric navy, blue, and subtle yellow backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(900px 420px at 10% 10%, rgba(37,99,235,0.28), transparent 60%), radial-gradient(700px 360px at 90% 90%, rgba(250,204,21,0.12), transparent 60%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 eims-grid-dark opacity-70"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-yellow-400/35 bg-yellow-400/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-yellow-300">
            How It Works
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            One connected workflow, start to finish
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            Every operation moves stock, revenue, and accountability through the
            same reliable foundation.
          </p>
        </div>

        <ol className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.n} className="relative">
              {i < steps.length - 1 && (
                <span
                  className="absolute left-full top-9 hidden h-[2px] w-5 bg-gradient-to-r from-yellow-400/60 to-blue-500/40 lg:block"
                  aria-hidden="true"
                />
              )}
              <div className="group h-full rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-yellow-400/50 hover:bg-white/[0.07]">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-yellow-400 font-mono text-xs font-extrabold text-[#0a1628] shadow-md shadow-black/30">
                  {s.n}
                </span>
                <h3 className="mt-5 text-[15px] font-bold text-white">
                  {s.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
                  {s.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
