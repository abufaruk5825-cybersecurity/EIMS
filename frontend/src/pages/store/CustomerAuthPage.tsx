import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { DEFAULT_COUNTRY_ISO } from '../../utils/countries';
import {
  formatPhoneE164,
  validateEmail,
  validatePhone,
  validateStrongPassword,
} from '../../utils/validation';

export function CustomerAuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setAuth = useCustomerAuthStore((s) => s.setAuth);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailErr = validateEmail(email, true);
    if (emailErr !== true) { setError(emailErr); return; }

    if (mode === 'register') {
      if (fullName.trim().length < 2) { setError('Full name is required'); return; }
      const phoneErr = validatePhone(phone, countryIso, false);
      if (phoneErr !== true) { setError(phoneErr); return; }
      const pwErr = validateStrongPassword(password);
      if (pwErr !== true) { setError(pwErr); return; }
    } else if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await storefrontService.register({
              fullName: fullName.trim(),
              email: email.trim().toLowerCase(),
              phone: formatPhoneE164(phone, countryIso),
              password,
            })
          : await storefrontService.login({
              email: email.trim().toLowerCase(),
              password,
            });
      setAuth(res.customer, res.accessToken);
      qc.invalidateQueries({ queryKey: ['store-cart'] });
      navigate('/account/orders', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <h1 className="text-xl font-bold text-[#0a1628]">
        {mode === 'register' ? 'Create Customer Account' : 'Customer Sign In'}
      </h1>
      <p className="mt-1 text-xs text-slate-500">
        {mode === 'register'
          ? 'Register to track orders, save addresses, and check out faster.'
          : 'Sign in to view your online orders and saved delivery addresses.'}
      </p>

      {error && (
        <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        {mode === 'register' && (
          <Input label="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        )}
        <Input label="Email Address" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === 'register' && (
          <PhoneInput
            label="Phone (optional)"
            countryIso={countryIso}
            onCountryChange={setCountryIso}
            value={phone}
            onChange={setPhone}
          />
        )}
        <Input
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" loading={loading} className="w-full justify-center py-2.5">
          {mode === 'register' ? 'Create Account' : 'Sign In'}
        </Button>
      </form>

      <div className="mt-5 text-center text-xs text-slate-600">
        {mode === 'register' ? (
          <>
            Already have an account?{' '}
            <Link to="/account/login" className="font-semibold text-blue-600 hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to EIMS Store?{' '}
            <Link to="/account/register" className="font-semibold text-blue-600 hover:underline">
              Create account
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
