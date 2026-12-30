import { ReactNode, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCustomerAuthStore } from '../../store/customerAuth.store';
import { refreshCustomerToken, storefrontService } from '../../services/storefront.service';
import { ErrorBoundary } from '../ui/ErrorBoundary';

export function StoreLayout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const customer = useCustomerAuthStore((s) => s.customer);
  const isAuthenticated = useCustomerAuthStore((s) => s.isAuthenticated);
  const clearAuth = useCustomerAuthStore((s) => s.clearAuth);

  // Silent customer session restore (completely independent from staff auth)
  useEffect(() => {
    const state = useCustomerAuthStore.getState();
    if (state.isAuthenticated && !state.accessToken) {
      void refreshCustomerToken().catch(() => {
        // clears customer auth only
      });
    }
  }, []);

  const { data: cart } = useQuery({
    queryKey: ['store-cart'],
    queryFn: storefrontService.getCart,
    staleTime: 10_000,
  });

  const handleLogout = async () => {
    try {
      await storefrontService.logout();
    } catch {
      // ignore network error
    } finally {
      clearAuth();
      qc.invalidateQueries({ queryKey: ['store-cart'] });
      navigate('/shop');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-[#0a1628] text-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/shop" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <span>
                EI<span className="text-blue-400">MS</span>
              </span>
              <span className="rounded bg-yellow-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
                Store
              </span>
            </Link>
            <nav className="hidden items-center gap-5 text-sm text-slate-300 md:flex">
              <Link to="/shop" className="transition-colors hover:text-white">
                Products
              </Link>
              <Link to="/track" className="transition-colors hover:text-white">
                Track Order
              </Link>
              <Link to="/" className="transition-colors hover:text-white">
                Home
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/cart"
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <span>Cart</span>
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-yellow-400 px-1 text-[10px] font-bold text-[#0a1628]">
                {cart?.itemCount ?? 0}
              </span>
            </Link>

            {isAuthenticated && customer ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/account/orders"
                  className="hidden rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 sm:inline-block"
                >
                  My Orders
                </Link>
                <Link
                  to="/account/profile"
                  className="hidden rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 sm:inline-block"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                to="/account/login"
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <ErrorBoundary
          scope="store"
          title="Storefront view error"
          homeHref="/shop"
          homeLabel="Back to Store"
          resetKey={location.pathname}
        >
          {children}
        </ErrorBoundary>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>EIMS Online Electronics Store · Powered by live inventory</span>
          <div className="flex items-center gap-4">
            <Link to="/track" className="hover:text-blue-600">
              Track Order
            </Link>
            <Link to="/login" className="hover:text-blue-600">
              Staff Portal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
