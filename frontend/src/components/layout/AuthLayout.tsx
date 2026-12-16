interface AuthLayoutProps {
  children: React.ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="mb-8 text-center">
          <div className="text-3xl font-bold text-white">
            EI<span className="text-blue-400">MS</span>
          </div>
          <div className="mt-1 text-sm text-slate-400">
            Electronics Management System
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
