import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { useSilentRefresh } from './hooks/useSilentRefresh';
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';
import { LandingPage } from './pages/landing/LandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { ProductsPage } from './pages/products/ProductsPage';
import { SuppliersPage } from './pages/suppliers/SuppliersPage';
import { CustomersPage } from './pages/customers/CustomersPage';
import { InventoryPage } from './pages/inventory/InventoryPage';
import { SalesPage } from './pages/sales/SalesPage';
import { POSPage } from './pages/pos/POSPage';
import { WholesalePage } from './pages/wholesale/WholesalePage';
import { RepairPage } from './pages/repair/RepairPage';
import { SalesReportPage } from './pages/reports/SalesReportPage';
import { AuditLogPage } from './pages/reports/AuditLogPage';
import { UsersPage } from './pages/admin/UsersPage';
import { SettingsPage } from './pages/admin/SettingsPage';
import { ComingSoonPage } from './pages/ComingSoonPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireGuest({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export default function App() {
  useSilentRefresh();

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route path="/login" element={
        <RequireGuest>
          <AuthLayout><LoginPage /></AuthLayout>
        </RequireGuest>
      } />

      <Route path="/app/*" element={
        <RequireAuth>
          <AppLayout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              {/* Operations */}
              <Route path="pos" element={<POSPage />} />
              <Route path="pos/sales" element={<SalesPage />} />
              <Route path="wholesale" element={<WholesalePage />} />
              <Route path="repair" element={<RepairPage />} />
              {/* Inventory */}
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="inventory/counts" element={<ComingSoonPage />} />
              {/* Purchasing */}
              <Route path="purchasing" element={<ComingSoonPage />} />
              <Route path="suppliers" element={<SuppliersPage />} />
              {/* Catalog */}
              <Route path="products" element={<ProductsPage />} />
              <Route path="products/prices" element={<ComingSoonPage />} />
              <Route path="customers" element={<CustomersPage />} />
              {/* Reports */}
              <Route path="reports/sales" element={<SalesReportPage />} />
              <Route path="reports/audit" element={<AuditLogPage />} />
              {/* Admin */}
              <Route path="admin/users" element={<UsersPage />} />
              <Route path="admin/settings" element={<SettingsPage />} />
              <Route path="*" element={<ComingSoonPage />} />
            </Routes>
          </AppLayout>
        </RequireAuth>
      } />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
