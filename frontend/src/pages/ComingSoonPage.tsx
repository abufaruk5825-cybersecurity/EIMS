import { useLocation } from 'react-router-dom';

/**
 * Authenticated placeholder for modules approved in Release 1 but not yet
 * implemented. Honest by design: states clearly that the module is upcoming
 * rather than rendering fake data or dead controls.
 */
export function ComingSoonPage() {
  const { pathname } = useLocation();
  const moduleName = pathname.replace('/app/', '').split('/')[0] || 'module';

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-20 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl">
        🚧
      </div>
      <h1 className="mt-5 text-lg font-bold capitalize text-gray-900">
        {moduleName.replace('-', ' ')} module
      </h1>
      <p className="mt-2 max-w-md text-sm text-gray-600">
        This module is approved for Release 1 and scheduled in the current
        build phase. It is intentionally not shown with placeholder business
        data.
      </p>
      <div className="mt-6 rounded-lg bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700">
        Coming in Phase 5 — catalog, purchasing, sales, wholesale and repair
        modules
      </div>
    </div>
  );
}
