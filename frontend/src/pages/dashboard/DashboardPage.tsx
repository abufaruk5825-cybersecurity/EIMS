import { useAuthStore } from '../../store/auth.store';

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">
          Good day, {user?.firstName} 👋
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          EIMS Dashboard — phase 4 foundation complete. Feature modules will be
          implemented in Phase 5.
        </p>
      </div>

      {/* Status cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Backend
          </div>
          <div className="mt-2 text-lg font-bold text-green-600">
            ✓ Running
          </div>
          <div className="mt-1 text-xs text-gray-400">
            NestJS API on :3000
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Database
          </div>
          <div className="mt-2 text-lg font-bold text-blue-600">
            ⏳ Pending migration
          </div>
          <div className="mt-1 text-xs text-gray-400">
            PostgreSQL eims_dev
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Auth
          </div>
          <div className="mt-2 text-lg font-bold text-green-600">
            ✓ Authenticated
          </div>
          <div className="mt-1 text-xs text-gray-400">
            {user?.email}
          </div>
        </div>
      </div>

      {/* Roles */}
      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-3 text-sm font-semibold text-gray-700">
          Your roles and permissions
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.roles.map((role) => (
            <span
              key={role}
              className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700"
            >
              {role}
            </span>
          ))}
        </div>
        <div className="mt-3 text-xs text-gray-500">
          {user?.permissions.length ?? 0} permissions assigned
        </div>
      </div>
    </div>
  );
}
