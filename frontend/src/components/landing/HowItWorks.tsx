const steps = [
  {
    n: '01',
    title: 'Purchase products',
    text: 'Raise purchase orders against your suppliers and receive goods — stock grows only on verified receipt.',
  },
  {
    n: '02',
    title: 'Manage inventory',
    text: 'Every movement lands in one shared ledger with balances, counts and low-stock visibility.',
  },
  {
    n: '03',
    title: 'Sell through retail or wholesale',
    text: 'Ring up POS sales at the counter or run quotation-to-invoice wholesale orders on separate price tiers.',
  },
  {
    n: '04',
    title: 'Manage repair services',
    text: 'Register devices, assign technicians, consume spare parts from the same inventory and bill the job.',
  },
  {
    n: '05',
    title: 'Analyze business performance',
    text: 'Review stock, sales, repair and margin reports generated from your real transaction data.',
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-slate-900 py-20 lg:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-400">
            How It Works
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            From purchase to profit
          </h2>
          <p className="mt-4 text-base text-slate-400">
            One continuous workflow across all three operations — powered by the
            shared inventory ledger.
          </p>
        </div>

        <ol className="mt-14 grid gap-6 md:grid-cols-3 lg:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.n} className="relative">
              {/* Connector */}
              {i < steps.length - 1 && (
                <span
                  className="absolute left-full top-6 hidden h-px w-6 bg-blue-800 lg:block"
                  aria-hidden="true"
                />
              )}
              <div className="h-full rounded-xl border border-slate-700/70 bg-slate-800/70 p-5 transition-colors duration-300 hover:border-blue-500/50">
                <span className="font-mono text-xs font-bold text-blue-400">
                  {s.n}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-white">
                  {s.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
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
