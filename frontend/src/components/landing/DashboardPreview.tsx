/**
 * Static, honest preview of the EIMS application shell.
 * Deliberately contains NO business figures — every metric area is rendered
 * as a neutral placeholder so nothing can be mistaken for real results.
 */
export function DashboardPreview() {
  return (
    <div className="relative">
      {/* Browser chrome */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
          <div className="ml-4 hidden flex-1 items-center rounded-md bg-white px-3 py-1 text-[11px] text-slate-400 ring-1 ring-slate-200 sm:flex">
            eims.app/dashboard
          </div>
        </div>

        <div className="flex">
          {/* Mini sidebar */}
          <div className="hidden w-36 flex-col gap-1 bg-slate-800 p-3 sm:flex">
            <div className="mb-2 text-xs font-bold text-white">
              EI<span className="text-blue-400">MS</span>
            </div>
            {[
              '⬛ Dashboard',
              '🛒 Retail POS',
              '📦 Wholesale',
              '🔧 Repair',
              '📊 Inventory',
              '📈 Reports',
            ].map((item) => (
              <div
                key={item}
                className="truncate rounded px-2 py-1.5 text-[11px] text-slate-400"
              >
                {item}
              </div>
            ))}
          </div>

          {/* Dashboard body — placeholders only */}
          <div className="flex-1 bg-slate-50 p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="h-3 w-32 rounded bg-slate-200" />
              <div className="h-7 w-24 rounded bg-blue-600/90" />
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {['Retail', 'Wholesale', 'Repair', 'Stock'].map((label) => (
                <div
                  key={label}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {label}
                  </div>
                  <div className="mt-2 h-5 w-16 rounded bg-slate-200" />
                  <div className="mt-2 h-2 w-24 rounded bg-slate-100" />
                </div>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
              {/* Movement ledger card — the architectural core */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Stock movement ledger
                  </div>
                  <div className="flex gap-1">
                    <span className="rounded bg-green-100 px-1.5 py-0.5 text-[9px] font-semibold text-green-700">
                      Receipt
                    </span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">
                      Sale
                    </span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">
                      Repair
                    </span>
                  </div>
                </div>
                <div className="space-y-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="h-6 flex-1 rounded bg-slate-100" />
                      <div className="h-6 w-10 rounded bg-slate-100" />
                      <div className="h-6 w-14 rounded bg-slate-100" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Job queue card */}
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="mb-3 text-[11px] font-semibold text-slate-600">
                  Repair jobs
                </div>
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="h-6 flex-1 rounded bg-slate-100" />
                      <div className="h-4 w-16 rounded bg-amber-100" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating inventory badge */}
      <div className="eims-float absolute -right-3 -top-5 hidden rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg sm:block">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          One shared inventory
        </div>
        <div className="mt-0.5 text-xs font-semibold text-slate-700">
          Retail · Wholesale · Repair
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-400">
        Interface preview — live figures appear once your branch data is connected.
      </p>
    </div>
  );
}
