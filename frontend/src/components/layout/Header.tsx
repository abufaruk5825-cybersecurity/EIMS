import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/auth.store';
import { authService } from '../../services/auth.service';

interface HeaderProps {
  onToggleSidebar: () => void;
}

export function Header({ onToggleSidebar }: HeaderProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const [quickSearch, setQuickSearch] = useState('');

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // Ensure client session is cleared even if token already expired
    } finally {
      clearAuth();
      queryClient.clear();
      navigate('/login', { replace: true });
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickSearch.trim();
    navigate(q ? `/app/products/prices?q=${encodeURIComponent(q)}` : '/app/products/prices');
  };

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || '?'
    : '??';

  return (
    <header className="flex h-14 min-w-0 items-center gap-3 border-b border-gray-200 bg-white px-4 sm:px-5">
      {/* Sidebar toggle */}
      <button
        onClick={onToggleSidebar}
        className="shrink-0 rounded p-1 text-gray-500 hover:bg-gray-100"
        aria-label="Toggle sidebar"
      >
        ☰
      </button>

      {/* Search */}
      <form onSubmit={handleSearch} className="relative min-w-0 max-w-sm flex-1">
        <input
          type="search"
          value={quickSearch}
          onChange={(e) => setQuickSearch(e.target.value)}
          placeholder="Search catalog & price lists…"
          className="w-full rounded-md border border-gray-300 bg-gray-50 py-1.5 pl-8 pr-3 text-sm outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
        />
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">
          🔍
        </span>
      </form>

      {/* Right actions */}
      <div className="ml-auto flex items-center gap-2">
        {/* Stock alerts shortcut */}
        <button
          type="button"
          onClick={() => navigate('/app/inventory')}
          title="View stock alerts & inventory"
          aria-label="View stock alerts"
          className="relative rounded border border-gray-200 p-2 text-sm hover:bg-gray-50"
        >
          🔔
        </button>

        {/* User menu */}
        <div className="group relative shrink-0">
          <button className="flex items-center gap-2 rounded border border-gray-200 px-2.5 py-1.5 text-sm hover:bg-gray-50">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
              {initials}
            </div>
            <span className="hidden max-w-[140px] truncate text-gray-700 sm:inline">
              {user?.firstName} {user?.lastName}
            </span>
            <span className="text-gray-400">▾</span>
          </button>

          {/* Dropdown */}
          <div className="absolute right-0 top-full z-50 mt-1 hidden w-48 rounded-lg border border-gray-200 bg-white shadow-lg group-hover:block">
            <div className="border-b border-gray-100 px-4 py-2.5">
              <div className="text-xs font-semibold text-gray-900">
                {user?.firstName} {user?.lastName}
              </div>
              <div className="text-xs text-gray-500">{user?.email}</div>
            </div>
            <button
              onClick={() => navigate('/change-password')}
              className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              Change password
            </button>
            <button
              onClick={handleLogout}
              className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
