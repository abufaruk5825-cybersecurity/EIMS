import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { useSilentRefresh } from './hooks/useSilentRefresh';
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';
import { LandingPage } from './pages/landing/LandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';

// Lazy-load authenticated application pages to keep initial bundle small
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProductsPage = lazy(() => import('./pages/products/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const PriceListsPage = lazy(() => import('./pages/products/PriceListsPage').then((m) => ({ default: m.PriceListsPage })));
const SuppliersPage = lazy(() => import('./pages/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const PurchasingPage = lazy(() => import('./pages/purchasing/PurchasingPage').then((m) => ({ default: m.PurchasingPage })));
const CustomersPage = lazy(() => import('./pages/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const InventoryPage = lazy(() => import('./pages/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const StockCountsPage = lazy(() => import('./pages/inventory/StockCountsPage').then((m) => ({ default: m.StockCountsPage })));
const StockTransfersPage = lazy(() => import('./pages/inventory/StockTransfersPage').then((m) => ({ default: m.StockTransfersPage })));
const SalesPage = lazy(() => import('./pages/sales/SalesPage').then((m) => ({ default: m.SalesPage })));
const POSPage = lazy(() => import('./pages/pos/POSPage').then((m) => ({ default: m.POSPage })));
const WholesalePage = lazy(() => import('./pages/wholesale/WholesalePage').then((m) => ({ default: m.WholesalePage })));
const RepairPage = lazy(() => import('./pages/repair/RepairPage').then((m) => ({ default: m.RepairPage })));
const SalesReportPage = lazy(() => import('./pages/reports/SalesReportPage').then((m) => ({ default: m.SalesReportPage })));
const AuditLogPage = lazy(() => import('./pages/reports/AuditLogPage').then((m) => ({ default: m.AuditLogPage })));
const UsersPage = lazy(() => import('./pages/admin/UsersPage').then((m) => ({ default: m.UsersPage })));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const OnlineOrdersPage = lazy(() => import('./pages/online-orders/OnlineOrdersPage').then((m) => ({ default: m.OnlineOrdersPage })));
const OnlineCustomersPage = lazy(() => import('./pages/online-customers/OnlineCustomersPage').then((m) => ({ default: m.OnlineCustomersPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

// Lazy-load public customer-facing online store pages (separate auth realm)
const StoreLayout = lazy(() => import('./components/store/StoreLayout').then((m) => ({ default: m.StoreLayout })));
const ShopCatalogPage = lazy(() => import('./pages/store/ShopCatalogPage').then((m) => ({ default: m.ShopCatalogPage })));
const ProductDetailPage = lazy(() => import('./pages/store/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })));
const CartPage = lazy(() => import('./pages/store/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./pages/store/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const OrderConfirmationPage = lazy(() => import('./pages/store/OrderConfirmationPage').then((m) => ({ default: m.OrderConfirmationPage })));
const OrderTrackingPage = lazy(() => import('./pages/store/OrderTrackingPage').then((m) => ({ default: m.OrderTrackingPage })));
const CustomerAuthPage = lazy(() => import('./pages/store/CustomerAuthPage').then((m) => ({ default: m.CustomerAuthPage })));
const CustomerOrdersPage = lazy(() => import('./pages/store/CustomerOrdersPage').then((m) => ({ default: m.CustomerOrdersPage })));
const CustomerProfilePage = lazy(() => import('./pages/store/CustomerProfilePage').then((m) => ({ default: m.CustomerProfilePage })));

function PageLoader() {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-sm text-gray-400">
      Loading page…
    </div>
  );
}

function SessionLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 text-sm text-slate-300">
      <div className="flex items-center gap-3">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-blue-400" />
        <span>Restoring session…</span>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const mustChangePassword = useAuthStore((s) => Boolean(s.user?.mustChangePassword));

  if (isInitializing) {
    return <SessionLoader />;
  }
  if (!isAuthenticated || !accessToken) return <Navigate to="/login" replace />;
  if (mustChangePassword) return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}

function RequireAuthAllowPasswordChange({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isInitializing = useAuthStore((s) => s.isInitializing);

  if (isInitializing) {
    return <SessionLoader />;
  }
  if (!isAuthenticated || !accessToken) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireGuest({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const mustChangePassword = useAuthStore((s) => Boolean(s.user?.mustChangePassword));

  if (isInitializing) {
    return <SessionLoader />;
  }
  if (isAuthenticated && accessToken) {
    return <Navigate to={mustChangePassword ? '/change-password' : '/app'} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  useSilentRefresh();

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      {/* Public customer-facing Online Store (never uses staff auth guards) */}
      <Route
        path="/shop"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><ShopCatalogPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/products/:slug"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><ProductDetailPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/cart"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CartPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/checkout"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CheckoutPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/order-confirmation/:orderNumber"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><OrderConfirmationPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/track"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><OrderTrackingPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/account/login"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CustomerAuthPage mode="login" /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/account/register"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CustomerAuthPage mode="register" /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/account/orders"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CustomerOrdersPage /></StoreLayout>
          </Suspense>
        }
      />
      <Route
        path="/account/profile"
        element={
          <Suspense fallback={<PageLoader />}>
            <StoreLayout><CustomerProfilePage /></StoreLayout>
          </Suspense>
        }
      />

      <Route path="/login" element={
        <RequireGuest>
          <AuthLayout><LoginPage /></AuthLayout>
        </RequireGuest>
      } />

      <Route path="/change-password" element={
        <RequireAuthAllowPasswordChange>
          <AuthLayout><ChangePasswordPage /></AuthLayout>
        </RequireAuthAllowPasswordChange>
      } />

      <Route path="/app/*" element={
        <RequireAuth>
          <AppLayout>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                {/* Operations */}
                <Route path="pos" element={<POSPage />} />
                <Route path="pos/sales" element={<SalesPage />} />
                <Route path="online-orders" element={<OnlineOrdersPage />} />
                <Route path="online-customers" element={<OnlineCustomersPage />} />
                <Route path="wholesale" element={<WholesalePage />} />
                <Route path="repair" element={<RepairPage />} />
                {/* Inventory */}
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="inventory/counts" element={<StockCountsPage />} />
                <Route path="inventory/transfers" element={<StockTransfersPage />} />
                {/* Purchasing */}
                <Route path="purchasing" element={<PurchasingPage />} />
                <Route path="suppliers" element={<SuppliersPage />} />
                {/* Catalog */}
                <Route path="products" element={<ProductsPage />} />
                <Route path="products/prices" element={<PriceListsPage />} />
                <Route path="customers" element={<CustomersPage />} />
                {/* Reports */}
                <Route path="reports/sales" element={<SalesReportPage />} />
                <Route path="reports/audit" element={<AuditLogPage />} />
                {/* Admin */}
                <Route path="admin/users" element={<UsersPage />} />
                <Route path="admin/settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </AppLayout>
        </RequireAuth>
      } />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
