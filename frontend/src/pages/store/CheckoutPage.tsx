import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CustomerAddress, storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { DEFAULT_COUNTRY_ISO } from '../../utils/countries';
import { formatPhoneE164, validateEmail, validatePhone } from '../../utils/validation';

export function CheckoutPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const customer = useCustomerAuthStore((s) => s.customer);
  const isAuthenticated = useCustomerAuthStore((s) => s.isAuthenticated);

  // Stable idempotency key per checkout form mount prevents duplicate orders on retries
  const idempotencyKey = useMemo(
    () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ck-${Date.now()}-${Math.random()}`),
    [],
  );

  const [deliveryMethod, setDeliveryMethod] = useState<'DELIVERY' | 'STORE_PICKUP'>('DELIVERY');
  const [paymentMethod, setPaymentMethod] = useState<'CHAPA' | 'BANK_TRANSFER' | 'CASH_ON_DELIVERY'>('CASH_ON_DELIVERY');
  const [fullName, setFullName] = useState(customer?.fullName ?? '');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [region, setRegion] = useState('Addis Ababa');
  const [city, setCity] = useState('Addis Ababa');
  const [subCity, setSubCity] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [addressInitialized, setAddressInitialized] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: meta } = useQuery({ queryKey: ['store-meta'], queryFn: storefrontService.getMeta });
  const { data: cart, isLoading } = useQuery({ queryKey: ['store-cart'], queryFn: storefrontService.getCart });
  const { data: savedAddresses } = useQuery({
    queryKey: ['customer-addresses'],
    queryFn: storefrontService.listAddresses,
    enabled: isAuthenticated,
  });

  const applySavedAddress = (addr: CustomerAddress) => {
    setSelectedAddressId(addr.id);
    setFullName(addr.recipientName);
    setPhone(addr.phone);
    setRegion(addr.region);
    setCity(addr.city);
    setSubCity(addr.subCity ?? '');
    setStreetAddress(addr.streetAddress);
    if (addr.notes) setNotes(addr.notes);
  };

  useEffect(() => {
    if (!addressInitialized && savedAddresses && savedAddresses.length > 0) {
      const def = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
      applySavedAddress(def);
      setAddressInitialized(true);
    }
  }, [addressInitialized, savedAddresses]);

  const currency = meta?.store.currency || 'ETB';
  const deliveryFee =
    deliveryMethod === 'DELIVERY' ? parseFloat(meta?.store.defaultDeliveryFee || '0') : 0;
  const subtotal = parseFloat(cart?.subtotal || '0');
  const total = subtotal + deliveryFee;

  const checkoutMutation = useMutation({
    mutationFn: () => {
      const formattedPhone = formatPhoneE164(phone, countryIso) ?? phone.trim();
      return storefrontService.checkout(
        {
          deliveryMethod,
          paymentMethod,
          guestName: fullName.trim(),
          guestEmail: email.trim() || undefined,
          guestPhone: formattedPhone,
          shippingAddress:
            deliveryMethod === 'DELIVERY'
              ? {
                  recipientName: fullName.trim(),
                  phone: formattedPhone,
                  region: region.trim(),
                  city: city.trim(),
                  subCity: subCity.trim() || undefined,
                  streetAddress: streetAddress.trim(),
                  notes: notes.trim() || undefined,
                }
              : undefined,
          customerNotes: notes.trim() || undefined,
        },
        idempotencyKey,
        isAuthenticated,
      );
    },
    onSuccess: async (order) => {
      qc.invalidateQueries({ queryKey: ['store-cart'] });
      qc.invalidateQueries({ queryKey: ['store-products'] });
      if (order.paymentMethod === 'CHAPA' && order.trackingCode) {
        try {
          const pay = await storefrontService.initiateChapa(order.orderNumber, order.trackingCode);
          window.location.href = pay.checkoutUrl;
          return;
        } catch {
          // Proceed to confirmation page where user can retry payment or view status
        }
      }
      navigate(
        `/order-confirmation/${order.orderNumber}?code=${encodeURIComponent(order.trackingCode || '')}`,
        { replace: true },
      );
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) { setErrorMsg('Full name is required'); return; }
    const phoneCheck = validatePhone(phone, countryIso, true);
    if (phoneCheck !== true) { setErrorMsg(phoneCheck); return; }
    const emailCheck = validateEmail(email, paymentMethod === 'CHAPA');
    if (emailCheck !== true) { setErrorMsg(emailCheck); return; }
    if (deliveryMethod === 'DELIVERY') {
      if (!region.trim() || !city.trim() || streetAddress.trim().length < 3) {
        setErrorMsg('Enter your region, city, and street address for delivery.');
        return;
      }
    }
    setErrorMsg(null);
    checkoutMutation.mutate();
  };

  if (isLoading) return <div className="h-60 animate-pulse rounded-2xl bg-white" />;

  return (
    <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-8">
        <h1 className="text-2xl font-bold text-[#0a1628]">Checkout</h1>
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-[#0a1628]">1. Contact Information</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <PhoneInput
              label="Phone Number"
              required
              countryIso={countryIso}
              onCountryChange={setCountryIso}
              value={phone}
              onChange={setPhone}
            />
          </div>
          <Input
            label={paymentMethod === 'CHAPA' ? 'Email Address (required for Chapa)' : 'Email Address (optional)'}
            type="email"
            required={paymentMethod === 'CHAPA'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-[#0a1628]">2. Delivery Method</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(['DELIVERY', 'STORE_PICKUP'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDeliveryMethod(m)}
                className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                  deliveryMethod === m ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-slate-200'
                }`}
              >
                <div className="font-bold">{m === 'DELIVERY' ? 'Home / Office Delivery' : 'Store Pickup'}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {m === 'DELIVERY' ? `${currency} ${deliveryFee.toFixed(2)} delivery fee` : 'Free pickup at our branch'}
                </div>
              </button>
            ))}
          </div>

          {deliveryMethod === 'DELIVERY' && (
            <div className="space-y-4">
              {isAuthenticated && (savedAddresses ?? []).length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Saved Addresses</span>
                    <Link to="/account/profile" className="text-blue-600 hover:underline">
                      Manage addresses
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(savedAddresses ?? []).map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                          selectedAddressId === addr.id
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="font-bold">
                          {addr.label || 'Saved Address'} {addr.isDefault ? '(Default)' : ''}
                        </div>
                        <div className="mt-0.5 text-slate-600">
                          {addr.recipientName} · {addr.phone}
                        </div>
                        <div className="truncate text-slate-500">
                          {[addr.streetAddress, addr.subCity, addr.city, addr.region].filter(Boolean).join(', ')}
                        </div>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedAddressId('new')}
                      className={`rounded-lg border border-dashed p-3 text-left text-xs transition-colors ${
                        selectedAddressId === 'new'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-300 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      <div className="font-bold">+ Use a new address</div>
                      <div className="mt-0.5 text-slate-500">Enter a different delivery location below</div>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input label="Region" required value={region} onChange={(e) => setRegion(e.target.value)} />
                <Input label="City" required value={city} onChange={(e) => setCity(e.target.value)} />
                <Input label="Sub-City (optional)" value={subCity} onChange={(e) => setSubCity(e.target.value)} />
                <Input label="Street / Landmark / House #" required value={streetAddress} onChange={(e) => setStreetAddress(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-[#0a1628]">3. Payment Method</h2>
          <div className="space-y-2">
            {[
              { id: 'CHAPA', label: 'Chapa (Telebirr, CBE Birr, Amole, Card, M-Pesa)', desc: 'Secure online checkout via verified gateway' },
              { id: 'BANK_TRANSFER', label: 'Bank Transfer', desc: 'Transfer and upload your payment slip after placing the order' },
              { id: 'CASH_ON_DELIVERY', label: 'Cash on Delivery / Pickup', desc: 'Pay in cash when you receive your order' },
            ].map((opt) => (
              <label
                key={opt.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm ${
                  paymentMethod === opt.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === opt.id}
                  onChange={() => setPaymentMethod(opt.id as typeof paymentMethod)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">{opt.label}</div>
                  <div className="text-xs text-slate-500">{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>
          {paymentMethod === 'BANK_TRANSFER' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900">
              <div className="font-bold">Bank Transfer Instructions</div>
              <p className="mt-1 whitespace-pre-line">
                {meta?.store.bankTransferInstructions ||
                  'Transfer the exact order total and upload your payment receipt from your order page.'}
              </p>
            </div>
          )}
          <Input label="Order Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      <div className="lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-[#0a1628]">Order Summary</h2>
          <div className="mt-4 max-h-60 space-y-2 overflow-y-auto border-b border-slate-100 pb-4 text-xs">
            {(cart?.items ?? []).map((item) => (
              <div key={item.variantId} className="flex justify-between gap-2">
                <span className="truncate">
                  <strong>{item.quantity}×</strong> {item.productName}
                </span>
                <span className="shrink-0 font-semibold">
                  {currency} {item.lineTotal}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{currency} {subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery</span>
              <span>{currency} {deliveryFee.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-blue-700">
              <span>Total</span>
              <span>{currency} {total.toFixed(2)}</span>
            </div>
          </div>
          <Button
            type="submit"
            loading={checkoutMutation.isPending}
            disabled={(cart?.items?.length ?? 0) === 0 || meta?.store.enabled === false}
            className="mt-5 w-full justify-center py-2.5"
          >
            Place Order · {currency} {total.toFixed(2)}
          </Button>
        </div>
      </div>
    </form>
  );
}
