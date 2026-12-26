import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { authService } from '../../services/auth.service';
import { useAuthStore } from '../../store/auth.store';
import { ApiError } from '../../services/api';
import { validateStrongPassword } from '../../utils/validation';

interface ChangePasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const clearMustChangePassword = useAuthStore((s) => s.clearMustChangePassword);
  const clearAuth = useAuthStore((s) => s.clearAuth);

  const [serverError, setServerError] = useState<string | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const currentId = useId();
  const newId = useId();
  const confirmId = useId();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordForm>({
    mode: 'onTouched',
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPasswordValue = watch('newPassword');
  const isForced = Boolean(user?.mustChangePassword);

  const onSubmit = async (data: ChangePasswordForm) => {
    setServerError(null);
    try {
      await authService.changePassword(data.currentPassword, data.newPassword);
      clearMustChangePassword();
      navigate('/app', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Failed to update password. Please try again.');
      }
    }
  };

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // ignore logout network errors
    } finally {
      clearAuth();
      queryClient.clear();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800 p-8 shadow-xl">
      <h1 className="mb-2 text-xl font-semibold text-white">Change password</h1>
      <p className="mb-6 text-sm text-slate-400">
        {isForced
          ? 'For security, you must set a new password before accessing EIMS.'
          : 'Choose a strong password to protect your account.'}
      </p>

      {serverError && (
        <div className="mb-4 rounded-lg bg-red-900/40 px-4 py-3 text-sm text-red-300">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="mb-4">
          <label htmlFor={currentId} className="mb-1.5 block text-xs font-semibold text-slate-300">
            Current password *
          </label>
          <div className="relative">
            <input
              id={currentId}
              type={showCurrent ? 'text' : 'password'}
              autoComplete="current-password"
              aria-invalid={Boolean(errors.currentPassword)}
              {...register('currentPassword', {
                required: 'Current password is required',
              })}
              className="w-full rounded-lg border border-slate-600 bg-slate-700 py-2.5 pl-3 pr-10 text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="Enter current password"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((p) => !p)}
              aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-white"
            >
              <EyeIcon visible={showCurrent} />
            </button>
          </div>
          {errors.currentPassword && (
            <p className="mt-1 text-xs text-red-400">{errors.currentPassword.message}</p>
          )}
        </div>

        <div className="mb-4">
          <label htmlFor={newId} className="mb-1.5 block text-xs font-semibold text-slate-300">
            New password *
          </label>
          <div className="relative">
            <input
              id={newId}
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.newPassword)}
              {...register('newPassword', {
                validate: (v) => {
                  const res = validateStrongPassword(v);
                  if (res !== true) return res;
                  return true;
                },
              })}
              className="w-full rounded-lg border border-slate-600 bg-slate-700 py-2.5 pl-3 pr-10 text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
            />
            <button
              type="button"
              onClick={() => setShowNew((p) => !p)}
              aria-label={showNew ? 'Hide new password' : 'Show new password'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-white"
            >
              <EyeIcon visible={showNew} />
            </button>
          </div>
          {errors.newPassword && (
            <p className="mt-1 text-xs text-red-400">{errors.newPassword.message}</p>
          )}
        </div>

        <div className="mb-6">
          <label htmlFor={confirmId} className="mb-1.5 block text-xs font-semibold text-slate-300">
            Confirm new password *
          </label>
          <div className="relative">
            <input
              id={confirmId}
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
              {...register('confirmPassword', {
                validate: (v) => {
                  if (!v) return 'Please confirm your new password';
                  if (v !== newPasswordValue) return 'Passwords do not match';
                  return true;
                },
              })}
              className="w-full rounded-lg border border-slate-600 bg-slate-700 py-2.5 pl-3 pr-10 text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="Re-enter new password"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((p) => !p)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-white"
            >
              <EyeIcon visible={showConfirm} />
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="mt-1 text-xs text-red-400">{errors.confirmPassword.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? 'Updating password…' : 'Update password'}
        </button>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          {!isForced ? (
            <button
              type="button"
              onClick={() => navigate('/app')}
              className="hover:text-white"
            >
              ← Back to dashboard
            </button>
          ) : (
            <span>Signed in as {user?.email}</span>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="text-red-400 hover:text-red-300"
          >
            Sign out
          </button>
        </div>
      </form>
    </div>
  );
}
