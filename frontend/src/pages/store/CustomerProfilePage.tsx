import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CustomerAddress, storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { Badge } from '../../components/ui/Badge';
import { DEFAULT_COUNTRY_ISO } from '../../utils/countries';
import { formatPhoneE164, validatePhone } from '../../utils/validation';

interface AddressDraft {
  label: string;
  recipientName: string;
  countryIso: string;
  phone: string;
  region: string;
  city: string;
  subCity: string;
  streetAddress: string;
  notes: string;
  isDefault: boolean;
}

const emptyAddress = (defaultName = '', defaultPhone = ''): AddressDraft => ({
  label: 'Home',
  recipientName: defaultName,
  countryIso: DEFAULT_COUNTRY_ISO,
  phone: defaultPhone,
  region: 'Addis Ababa',
  city: 'Addis Ababa',
  subCity: '',
  streetAddress: '',
  notes: '',
  isDefault: false,
});

export function CustomerProfilePage() {
  const qc = useQueryClient();
  const isAuthenticated = useCustomerAuthStore((s) => s.isAuthenticated);
  const isInitializing = useCustomerAuthStore((s) => s.isInitializing);
  const accessToken = useCustomerAuthStore((s) => s.accessToken);
  const setAuth = useCustomerAuthStore((s) => s.setAuth);

  const [fullName, setFullName] = useState('');
  const [profileCountryIso, setProfileCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [phone, setPhone] = useState('');
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [draft, setDraft] = useState<AddressDraft>(emptyAddress());
  const [addrMsg, setAddrMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: profile, isLoading, error } = useQuery({
    queryKey: ['customer-profile'],
    queryFn: storefrontService.getProfile,
    enabled: isAuthenticated && !isInitializing,
  });

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone ?? '');
    }
  }, [profile]);

  const updateProfileMutation = useMutation({
    mutationFn: () => {
      const formatted = phone.trim() ? formatPhoneE164(phone, profileCountryIso) ?? phone.trim() : '';
      return storefrontService.updateProfile({
        fullName: fullName.trim(),
        phone: formatted,
      });
    },
    onSuccess: (updated) => {
      if (accessToken) {
        setAuth(
          {
            id: updated.id,
            customerId: updated.customerId,
            email: updated.email,
            fullName: updated.fullName,
            phone: updated.phone ?? null,
            isEmailVerified: updated.isEmailVerified,
          },
          accessToken,
        );
      }
      qc.invalidateQueries({ queryKey: ['customer-profile'] });
      setProfileMsg({ type: 'ok', text: 'Profile updated successfully.' });
    },
    onError: (err: Error) => setProfileMsg({ type: 'err', text: err.message }),
  });

  const saveAddressMutation = useMutation({
    mutationFn: () => {
      const formattedPhone = formatPhoneE164(draft.phone, draft.countryIso) ?? draft.phone.trim();
      const payload = {
        label: draft.label.trim() || undefined,
        recipientName: draft.recipientName.trim(),
        phone: formattedPhone,
        region: draft.region.trim(),
        city: draft.city.trim(),
        subCity: draft.subCity.trim() || undefined,
        streetAddress: draft.streetAddress.trim(),
        notes: draft.notes.trim() || undefined,
        isDefault: draft.isDefault,
      };
      return editingAddressId
        ? storefrontService.updateAddress(editingAddressId, payload)
        : storefrontService.createAddress(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-profile'] });
      qc.invalidateQueries({ queryKey: ['customer-addresses'] });
      setShowAddressForm(false);
      setEditingAddressId(null);
      setAddrMsg({ type: 'ok', text: 'Delivery address saved.' });
    },
    onError: (err: Error) => setAddrMsg({ type: 'err', text: err.message }),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => storefrontService.updateAddress(id, { isDefault: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-profile'] });
      qc.invalidateQueries({ queryKey: ['customer-addresses'] });
    },
  });

  const deleteAddressMutation = useMutation({
    mutationFn: (id: string) => storefrontService.deleteAddress(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-profile'] });
      qc.invalidateQueries({ queryKey: ['customer-addresses'] });
      setAddrMsg({ type: 'ok', text: 'Address removed.' });
    },
    onError: (err: Error) => setAddrMsg({ type: 'err', text: err.message }),
  });

  if (isInitializing) return <div className="py-12 text-center text-sm text-slate-500">Restoring session…</div>;
  if (!isAuthenticated) return <Navigate to="/account/login" replace />;

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setProfileMsg({ type: 'err', text: 'Full name must be at least 2 characters.' });
      return;
    }
    if (phone.trim()) {
      const check = validatePhone(phone, profileCountryIso, false);
      if (check !== true) {
        setProfileMsg({ type: 'err', text: check });
        return;
      }
    }
    setProfileMsg(null);
    updateProfileMutation.mutate();
  };

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.recipientName.trim().length < 2) {
      setAddrMsg({ type: 'err', text: 'Recipient name is required.' });
      return;
    }
    const phoneCheck = validatePhone(draft.phone, draft.countryIso, true);
    if (phoneCheck !== true) {
      setAddrMsg({ type: 'err', text: phoneCheck });
      return;
    }
    if (!draft.region.trim() || !draft.city.trim() || draft.streetAddress.trim().length < 3) {
      setAddrMsg({ type: 'err', text: 'Region, city, and street address are required.' });
      return;
    }
    setAddrMsg(null);
    saveAddressMutation.mutate();
  };

  const startEditAddress = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setDraft({
      label: addr.label ?? '',
      recipientName: addr.recipientName,
      countryIso: DEFAULT_COUNTRY_ISO,
      phone: addr.phone,
      region: addr.region,
      city: addr.city,
      subCity: addr.subCity ?? '',
      streetAddress: addr.streetAddress,
      notes: addr.notes ?? '',
      isDefault: addr.isDefault,
    });
    setAddrMsg(null);
    setShowAddressForm(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0a1628]">My Profile &amp; Addresses</h1>
        <p className="text-sm text-slate-500">Update your contact details and manage saved delivery locations.</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
      ) : (
        <>
          <form onSubmit={handleProfileSubmit} noValidate className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-[#0a1628]">Profile Information</h2>
            {profileMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  profileMsg.type === 'ok'
                    ? 'border border-green-200 bg-green-50 text-green-700'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {profileMsg.text}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Full Name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input label="Email Address (read-only)" value={profile?.email ?? ''} disabled />
            </div>
            <div className="max-w-sm">
              <PhoneInput
                label="Phone Number"
                countryIso={profileCountryIso}
                onCountryChange={setProfileCountryIso}
                value={phone}
                onChange={setPhone}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={updateProfileMutation.isPending}>
                Save Profile
              </Button>
            </div>
          </form>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0a1628]">Saved Delivery Addresses</h2>
              {!showAddressForm && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingAddressId(null);
                    setDraft(emptyAddress(profile?.fullName ?? '', profile?.phone ?? ''));
                    setAddrMsg(null);
                    setShowAddressForm(true);
                  }}
                >
                  + Add Address
                </Button>
              )}
            </div>

            {addrMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  addrMsg.type === 'ok'
                    ? 'border border-green-200 bg-green-50 text-green-700'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {addrMsg.text}
              </div>
            )}

            {showAddressForm && (
              <form
                onSubmit={handleAddressSubmit}
                noValidate
                className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
              >
                <div className="text-sm font-semibold text-blue-900">
                  {editingAddressId ? 'Edit Address' : 'New Delivery Address'}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Label (optional)"
                    value={draft.label}
                    onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                    placeholder="Home, Office…"
                  />
                  <Input
                    label="Recipient Name"
                    required
                    value={draft.recipientName}
                    onChange={(e) => setDraft((d) => ({ ...d, recipientName: e.target.value }))}
                  />
                  <PhoneInput
                    label="Phone Number"
                    required
                    countryIso={draft.countryIso}
                    onCountryChange={(iso) => setDraft((d) => ({ ...d, countryIso: iso }))}
                    value={draft.phone}
                    onChange={(v) => setDraft((d) => ({ ...d, phone: v }))}
                  />
                  <Input
                    label="Region"
                    required
                    value={draft.region}
                    onChange={(e) => setDraft((d) => ({ ...d, region: e.target.value }))}
                  />
                  <Input
                    label="City"
                    required
                    value={draft.city}
                    onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
                  />
                  <Input
                    label="Sub-City (optional)"
                    value={draft.subCity}
                    onChange={(e) => setDraft((d) => ({ ...d, subCity: e.target.value }))}
                  />
                </div>
                <Input
                  label="Street / Landmark / House #"
                  required
                  value={draft.streetAddress}
                  onChange={(e) => setDraft((d) => ({ ...d, streetAddress: e.target.value }))}
                />
                <Input
                  label="Delivery Notes (optional)"
                  value={draft.notes}
                  onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                />
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.isDefault}
                    onChange={(e) => setDraft((d) => ({ ...d, isDefault: e.target.checked }))}
                  />
                  Set as default delivery address
                </label>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setShowAddressForm(false);
                      setEditingAddressId(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" loading={saveAddressMutation.isPending}>
                    Save Address
                  </Button>
                </div>
              </form>
            )}

            {(profile?.addresses ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
                No saved delivery addresses yet. Add one to speed up checkout.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(profile?.addresses ?? []).map((addr) => (
                  <div key={addr.id} className="rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{addr.label || 'Delivery Address'}</span>
                      {addr.isDefault && <Badge label="Default" color="blue" />}
                    </div>
                    <div className="mt-1.5 font-medium text-slate-800">{addr.recipientName}</div>
                    <div className="text-slate-600">{addr.phone}</div>
                    <div className="mt-1 text-slate-600">
                      {[addr.streetAddress, addr.subCity, addr.city, addr.region].filter(Boolean).join(', ')}
                    </div>
                    {addr.notes && <div className="mt-1 text-slate-400">Note: {addr.notes}</div>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => startEditAddress(addr)}>
                        Edit
                      </Button>
                      {!addr.isDefault && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={setDefaultMutation.isPending}
                          onClick={() => setDefaultMutation.mutate(addr.id)}
                        >
                          Set Default
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="danger"
                        loading={deleteAddressMutation.isPending}
                        onClick={() => deleteAddressMutation.mutate(addr.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
