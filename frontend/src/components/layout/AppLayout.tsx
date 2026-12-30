import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ErrorBoundary } from '../ui/ErrorBoundary';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Sidebar */}
      <Sidebar collapsed={sidebarCollapsed} />

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onToggleSidebar={() => setSidebarCollapsed((v) => !v)} />
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <ErrorBoundary
            scope="workspace"
            title="This view encountered an error"
            homeHref="/app"
            homeLabel="Back to Dashboard"
            resetKey={location.pathname}
          >
            {children}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
