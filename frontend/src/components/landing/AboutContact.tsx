import { Link } from 'react-router-dom';

export function About() {
  return (
    <section id="about" className="scroll-mt-16 bg-white py-20 lg:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
            About EIMS
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Built for the way electronics businesses really work
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            EIMS exists because most electronics businesses run retail,
            wholesale and repair side by side — yet typical software forces
            them into separate tools with separate stock lists. EIMS keeps one
            shared catalog, one inventory ledger, one customer base and one
            audit trail behind all three operations.
          </p>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            The platform is being delivered in reviewed phases: business
            discovery and architecture are approved, the engineering
            foundation — secure authentication, role-based permissions and the
            immutable audit trail — is live, and the operational modules are
            in active development for Release 1.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              title: 'One inventory ledger',
              text: 'Every stock change is recorded as a traceable movement — no duplicate records per operation.',
            },
            {
              title: 'Role-based access',
              text: 'Cashiers, technicians, purchasers and managers each see only what their role permits.',
            },
            {
              title: 'Immutable history',
              text: 'Finalized sales, invoices and audit entries are never edited — corrections are documented.',
            },
            {
              title: 'Honest reporting',
              text: 'Every report is computed from real backend data, with figures never invented.',
            },
          ].map((c) => (
            <div
              key={c.title}
              className="rounded-xl border border-slate-200 bg-slate-50 p-5"
            >
              <h3 className="text-sm font-semibold text-slate-900">{c.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{c.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" className="scroll-mt-16 bg-slate-50 py-20 lg:py-24">
      <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
        <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
          Contact
        </span>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
          Talk to the EIMS team
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base text-slate-600">
          Verified contact channels — support email and phone — will be
          published here at launch. Until then, the project team coordinates
          access directly with participating businesses.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/login"
            className="rounded-lg bg-blue-600 px-7 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            Sign In
          </Link>
          <Link
            to="/login"
            className="rounded-lg border border-slate-300 bg-white px-7 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-400"
          >
            Get Started
          </Link>
        </div>
      </div>
    </section>
  );
}
