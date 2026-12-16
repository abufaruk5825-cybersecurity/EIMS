import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { useSilentRefresh } from './hooks/useSilentRefresh';
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';
import { LandingPage } from './pages/landing/LandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { ComingSoonPage } from './pages/ComingSoonPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RequireGuest({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  useSilentRefresh();

  return (
    <Routes>
      {/* ── Public landing page (unauthenticated, no business data) ────── */}
      <Route path="/" element={<LandingPage />} />

      {/* ── Auth routes ───────────────────────────────────────────────── */}
      <Route
        path="/login"
        element={
          <RequireGuest>
            <AuthLayout>
              <LoginPage />
            </AuthLayout>
          </RequireGuest>
        }
      />

      {/* ── Protected application (separate from the public site) ─────── */}
      <Route
        path="/app/*"
        element={
          <RequireAuth>
            <AppLayout>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="*" element={<ComingSoonPage />} />
              </Routes>
            </AppLayout>
          </RequireAuth>
        }
      />

      {/* ── Unknown paths land on the public landing page ──────────────── */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
