import { Link } from 'react-router-dom';

const pillars = [
  {
    title: 'One inventory ledger',
    text: 'Every stock change is recorded as a traceable movement — never duplicated per operation.',
    accent: 'bg-blue-600',
  },
  {
    title: 'Role-based access',
    text: 'Cashiers, technicians, purchasers, and managers each see only what their role permits.',
    accent: 'bg-yellow-400',
  },
  {
    title: 'Immutable history',
    text: 'Finalized sales, invoices, and audit entries are protected — corrections are logged explicitly.',
    accent: 'bg-[#0a1628]',
  },
  {
    title: 'Live reporting',
    text: 'Every dashboard card and report is computed directly from database records.',
    accent: 'bg-blue-500',
  },
];

export function About() {
  return (
    <section
      id="about"
      className="relative scroll-mt-16 overflow-hidden border-y border-slate-200/80 bg-gradient-to-br from-[#f3f6fc] via-white to-[#eef3fb] py-20 lg:py-28"
    >
      <div
        className="pointer-events-none absolute -left-24 top-12 h-72 w-72 rounded-full bg-blue-200/40 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-24 bottom-8 h-64 w-64 rounded-full bg-yellow-200/40 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700 shadow-sm">
            About EIMS
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#0a1628] sm:text-4xl">
            Built for the way electronics businesses really work
          </h2>
          <p className="mt-5 text-base leading-relaxed text-slate-600">
            EIMS exists because most electronics businesses run retail,
            wholesale, and repair side by side — yet typical software forces
            them into separate tools with conflicting stock lists. EIMS keeps
            one shared catalog, one inventory ledger, one customer base, and one
            audit trail behind all three operations.
          </p>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            The platform is engineered in structured phases with strong security
            defaults: Argon2id password hashing, rotating refresh tokens,
            role-based access guards, and append-only audit logging on every
            sensitive action.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {pillars.map((c) => (
            <div
              key={c.title}
              className="group overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg"
            >
              <span className={`block h-1 w-10 rounded-full ${c.accent}`} aria-hidden="true" />
              <h3 className="mt-4 text-[15px] font-bold text-[#0a1628]">
                {c.title}
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                {c.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" className="relative scroll-mt-16 bg-white py-20 lg:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-8 rounded-3xl border border-slate-200 bg-gradient-to-br from-[#f8fafd] to-[#eef3fb] p-8 shadow-sm sm:p-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-yellow-300 bg-yellow-50 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-800">
              Contact &amp; Access
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#0a1628]">
              Ready to access your workspace?
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Verified public contact channels will be published here at launch.
              Authorized staff can sign in directly to manage retail, wholesale,
              inventory, and repair operations.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:justify-end">
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-xl bg-[#0a1628] px-7 py-3.5 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-800"
            >
              Sign In
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-xl border border-blue-200 bg-white px-7 py-3.5 text-sm font-semibold text-blue-700 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:bg-blue-50"
            >
              Get Started
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
