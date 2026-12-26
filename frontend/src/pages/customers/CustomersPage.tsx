import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { customersService, Customer } from '../../services/customers.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { CURRENCY_OPTIONS, formatCurrency } from '../../utils/currency';
import { DEFAULT_COUNTRY_ISO } from '../../utils/countries';
import {
  formatPhoneE164,
  parsePhoneWithCountry,
  validateEmail,
  validateIntegerRange,
  validateNonNegativeDecimal,
  validatePhone,
} from '../../utils/validation';

type Form = {
  name: string;
  type: string;
  phone: string;
  email: string;
  address: string;
  priceTier: string;
  creditLimit: string;
  creditCurrency: string;
  paymentTermDays: string;
};

const typeOpts = [
  { value: 'RETAIL', label: 'Retail' },
  { value: 'WHOLESALE', label: 'Wholesale' },
  { value: 'BOTH', label: 'Both' },
];
const tierOpts = [
  { value: 'RETAIL', label: 'Retail' },
  { value: 'WHOLESALE', label: 'Wholesale' },
  { value: 'TIER_1', label: 'Tier 1' },
  { value: 'TIER_2', label: 'Tier 2' },
];

export function CustomersPage() {
  const qc = useQueryClient();
  const canEdit = useAuthStore((s) => s.hasPermission('customers:edit'));
  const canCredit = useAuthStore((s) => s.hasPermission('customers:credit'));
  const canCreate = useAuthStore((s) => s.hasPermission('customers:create'));

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creditCustomer, setCreditCustomer] = useState<Customer | null>(null);
  const [etbLimit, setEtbLimit] = useState('0.00');
  const [etbTerms, setEtbTerms] = useState('0');
  const [usdLimit, setUsdLimit] = useState('0.00');
  const [usdTerms, setUsdTerms] = useState('0');
  const [creditError, setCreditError] = useState<string | null>(null);
  const [creditSaved, setCreditSaved] = useState<string | null>(null);

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['customers', search, typeFilter],
    queryFn: () => customersService.getAll({ search: search || undefined, type: typeFilter || undefined, limit: 50 }),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    mode: 'onTouched',
    defaultValues: {
      name: '',
      type: 'RETAIL',
      priceTier: 'RETAIL',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '0',
      creditLimit: '0.00',
      creditCurrency: '',
    },
  });

  const closeModal = () => {
    setShowCreate(false);
    setEditing(null);
    setActionError(null);
    setCountryIso(DEFAULT_COUNTRY_ISO);
    createMutation.reset();
    updateMutation.reset();
    reset({
      name: '',
      type: 'RETAIL',
      priceTier: 'RETAIL',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '0',
      creditLimit: '0.00',
      creditCurrency: '',
    });
  };

  const openCreate = () => {
    setEditing(null);
    setCountryIso(DEFAULT_COUNTRY_ISO);
    setActionError(null);
    createMutation.reset();
    reset({
      name: '',
      type: 'RETAIL',
      priceTier: 'RETAIL',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '0',
      creditLimit: '0.00',
      creditCurrency: 'ETB',
    });
    setShowCreate(true);
  };

  const openEdit = (customer: Customer) => {
    const parsedPhone = parsePhoneWithCountry(customer.phone);
    setEditing(customer);
    setCountryIso(parsedPhone.countryIso);
    setActionError(null);
    updateMutation.reset();
    reset({
      name: customer.name,
      type: customer.type,
      priceTier: customer.priceTier,
      phone: parsedPhone.national,
      email: customer.email ?? '',
      address: customer.address ?? '',
      creditLimit: String(customer.creditLimit ?? '0.00'),
      creditCurrency: customer.creditCurrency ?? '',
      paymentTermDays: String(customer.paymentTermDays ?? 0),
    });
    setShowCreate(true);
  };

  const createMutation = useMutation({
    mutationFn: (d: Form) =>
      customersService.create({
        name: d.name.trim(),
        type: d.type,
        phone: formatPhoneE164(d.phone, countryIso),
        email: d.email.trim() || undefined,
        address: d.address.trim() || undefined,
        priceTier: d.priceTier,
        creditLimit: d.creditLimit.trim() || '0',
        ...(d.creditCurrency === 'ETB' || d.creditCurrency === 'USD'
          ? { creditCurrency: d.creditCurrency }
          : {}),
        paymentTermDays: Number(d.paymentTermDays || 0),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      closeModal();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (d: Form) => {
      const target = editing!;
      await customersService.update(target.id, {
        name: d.name.trim(),
        type: d.type,
        phone: formatPhoneE164(d.phone, countryIso),
        email: d.email.trim() || undefined,
        address: d.address.trim() || undefined,
        priceTier: d.priceTier,
      });
      if (canCredit) {
        const nextLimit = d.creditLimit.trim() || '0';
        const nextTerms = Number(d.paymentTermDays || 0);
        const nextCurrency =
          d.creditCurrency === 'ETB' || d.creditCurrency === 'USD'
            ? d.creditCurrency
            : undefined;
        if (
          parseFloat(nextLimit) !== parseFloat(target.creditLimit) ||
          nextTerms !== target.paymentTermDays ||
          (nextCurrency ?? null) !== (target.creditCurrency ?? null)
        ) {
          await customersService.updateCredit(target.id, {
            creditLimit: nextLimit,
            ...(nextCurrency ? { creditCurrency: nextCurrency } : {}),
            paymentTermDays: nextTerms,
          });
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      closeModal();
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => customersService.archive(id),
    onSuccess: () => {
      setActionError(null);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const openCreditLimits = (customer: Customer) => {
    const etb = customer.creditLimits?.find((cl) => cl.currency === 'ETB');
    const usd = customer.creditLimits?.find((cl) => cl.currency === 'USD');
    setCreditCustomer(customer);
    setEtbLimit(etb ? String(etb.creditLimit) : '0.00');
    setEtbTerms(etb ? String(etb.paymentTermDays) : '0');
    setUsdLimit(usd ? String(usd.creditLimit) : '0.00');
    setUsdTerms(usd ? String(usd.paymentTermDays) : '0');
    setCreditError(null);
    setCreditSaved(null);
  };

  const creditLimitMutation = useMutation({
    mutationFn: async (payload: {
      customerId: string;
      currency: 'ETB' | 'USD';
      creditLimit: string;
      paymentTermDays: number;
    }) =>
      customersService.upsertCreditLimit(payload.customerId, {
        currency: payload.currency,
        creditLimit: payload.creditLimit,
        paymentTermDays: payload.paymentTermDays,
      }),
    onSuccess: (res, vars) => {
      setCreditError(null);
      setCreditSaved(`${vars.currency} credit limit saved (${formatCurrency(res.data.creditLimit, vars.currency)}).`);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => {
      setCreditSaved(null);
      setCreditError(err.message);
    },
  });

  const saveCurrencyLimit = (currency: 'ETB' | 'USD') => {
    if (!creditCustomer) return;
    const rawLimit = currency === 'ETB' ? etbLimit : usdLimit;
    const rawTerms = currency === 'ETB' ? etbTerms : usdTerms;
    const limitErr = validateNonNegativeDecimal(rawLimit, `${currency} credit limit`, { allowZero: true });
    if (limitErr !== true) {
      setCreditSaved(null);
      setCreditError(limitErr);
      return;
    }
    const termsErr = validateIntegerRange(rawTerms, `${currency} payment terms`, 0, 365, true);
    if (termsErr !== true) {
      setCreditSaved(null);
      setCreditError(termsErr);
      return;
    }
    creditLimitMutation.mutate({
      customerId: creditCustomer.id,
      currency,
      creditLimit: rawLimit.trim(),
      paymentTermDays: Number(rawTerms || 0),
    });
  };

  const isSaving = isSubmitting || createMutation.isPending || updateMutation.isPending;
  const mutationError = editing ? updateMutation.error : createMutation.error;

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Retail and wholesale customer accounts"
        action={canCreate ? <Button onClick={openCreate}>+ New Customer</Button> : undefined}
      />
      {actionError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}
      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load customers: {loadError.message}
        </div>
      )}
      <div className="mb-4 flex gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customers…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All types</option>
          {typeOpts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'Customer', render: (c) => <span className="font-medium">{c.name}</span> },
          {
            key: 'type',
            header: 'Type',
            render: (c) => (
              <Badge
                label={c.type}
                color={c.type === 'WHOLESALE' ? 'blue' : c.type === 'BOTH' ? 'cyan' : 'gray'}
              />
            ),
          },
          { key: 'phone', header: 'Phone', render: (c) => c.phone || '—' },
          { key: 'email', header: 'Email', render: (c) => c.email || '—' },
          {
            key: 'creditLimit',
            header: 'Credit Limit',
            render: (c) =>
              c.creditLimits && c.creditLimits.length > 0
                ? c.creditLimits.map((cl) => formatCurrency(cl.creditLimit, cl.currency)).join(' · ')
                : formatCurrency(c.creditLimit, c.creditCurrency),
          },
          {
            key: 'status',
            header: 'Status',
            render: (c) => (c.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" />),
          },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (c) => (
              <div className="flex justify-end gap-2">
                {canCredit && !c.isWalkIn && (
                  <Button size="sm" variant="secondary" onClick={() => openCreditLimits(c)}>
                    Credit Limits
                  </Button>
                )}
                {canEdit && !c.isWalkIn && (
                  <Button size="sm" variant="secondary" onClick={() => openEdit(c)}>
                    Edit
                  </Button>
                )}
                {c.isActive && canEdit && !c.isWalkIn && (
                  <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(c.id)}>
                    Archive
                  </Button>
                )}
              </div>
            ),
          },
        ]}
        data={data?.data ?? []}
        keyFn={(c) => c.id}
        loading={isLoading}
        emptyIcon="👤"
        emptyTitle="No customers registered yet"
        emptyMessage="Register retail, wholesale, or repair customers to track sales, credit limits, and service history."
        emptyAction={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              + Register Customer
            </Button>
          ) : undefined
        }
      />
      <Modal open={showCreate} title={editing ? `Edit Customer — ${editing.name}` : 'New Customer'} onClose={closeModal} size="lg">
        <form
          onSubmit={handleSubmit((d) => (editing ? updateMutation.mutate(d) : createMutation.mutate(d)))}
          noValidate
          className="space-y-4"
        >
          {mutationError && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {mutationError.message}
            </div>
          )}
          <Input
            label="Full name / Business name"
            required
            placeholder="e.g. Abebe Electronics"
            {...register('name', {
              validate: (v) => {
                const t = v.trim();
                if (!t) return 'Full name or business name is required';
                if (t.length < 2) return 'Name must be at least 2 characters';
                if (t.length > 120) return 'Name must be 120 characters or fewer';
                return true;
              },
            })}
            error={errors.name?.message}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Customer type" options={typeOpts} {...register('type')} />
            <Select label="Price tier" options={tierOpts} {...register('priceTier')} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Controller
              name="phone"
              control={control}
              rules={{
                validate: (v) => validatePhone(v, countryIso, !editing),
              }}
              render={({ field }) => (
                <PhoneInput
                  label="Phone"
                  required={!editing}
                  countryIso={countryIso}
                  onCountryChange={(iso) => {
                    setCountryIso(iso);
                    if (field.value) void trigger('phone');
                  }}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  error={errors.phone?.message}
                />
              )}
            />
            <Input
              label="Email"
              type="email"
              placeholder="name@example.com"
              {...register('email', {
                validate: (v) => validateEmail(v, false),
              })}
              error={errors.email?.message}
            />
          </div>
          <Input
            label="Address"
            placeholder="City, sub-city, street"
            {...register('address', {
              maxLength: { value: 240, message: 'Address must be 240 characters or fewer' },
            })}
            error={errors.address?.message}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Credit limit"
              type="number"
              step="0.01"
              min="0"
              disabled={!!editing && !canCredit}
              {...register('creditLimit', {
                validate: (v) => validateNonNegativeDecimal(v, 'Credit limit', { allowZero: true }),
              })}
              error={errors.creditLimit?.message}
            />
            <Select
              label="Credit currency"
              disabled={!!editing && !canCredit}
              options={[
                { value: '', label: 'Currency not classified' },
                ...CURRENCY_OPTIONS,
              ]}
              {...register('creditCurrency')}
            />
            <Input
              label="Payment terms (days)"
              type="number"
              min="0"
              max="365"
              step="1"
              disabled={!!editing && !canCredit}
              {...register('paymentTermDays', {
                validate: (v) => validateIntegerRange(v, 'Payment terms', 0, 365, true),
              })}
              error={errors.paymentTermDays?.message}
            />
          </div>
          {editing && !canCredit && (
            <p className="text-xs text-gray-500">
              Credit limit and payment terms require the <span className="font-mono">customers:credit</span> permission.
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" loading={isSaving}>
              {editing ? 'Save Changes' : 'Create Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!creditCustomer}
        title={creditCustomer ? `Per-Currency Credit Limits — ${creditCustomer.name}` : 'Credit Limits'}
        onClose={() => {
          setCreditCustomer(null);
          setCreditError(null);
          setCreditSaved(null);
        }}
        size="lg"
      >
        {creditCustomer && (
          <div className="space-y-4">
            <p className="text-xs text-gray-500">
              Manage independent ETB and USD credit limits and payment terms. Legacy single-currency fields are preserved untouched.
            </p>
            {creditCustomer.creditLimit && Number(creditCustomer.creditLimit) > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
                Legacy credit limit (preserved):{' '}
                <span className="font-semibold">
                  {formatCurrency(creditCustomer.creditLimit, creditCustomer.creditCurrency)}
                </span>{' '}
                ({creditCustomer.paymentTermDays} days)
              </div>
            )}
            {creditError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{creditError}</div>
            )}
            {creditSaved && (
              <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{creditSaved}</div>
            )}

            <div className="rounded-xl border border-gray-200 p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">ETB Credit Limit (Ethiopian Birr)</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                <Input
                  label="ETB Credit limit"
                  type="number"
                  min="0"
                  step="0.01"
                  value={etbLimit}
                  onChange={(e) => setEtbLimit(e.target.value)}
                />
                <Input
                  label="ETB Payment terms (days)"
                  type="number"
                  min="0"
                  max="365"
                  step="1"
                  value={etbTerms}
                  onChange={(e) => setEtbTerms(e.target.value)}
                />
                <Button
                  type="button"
                  loading={creditLimitMutation.isPending && creditLimitMutation.variables?.currency === 'ETB'}
                  onClick={() => saveCurrencyLimit('ETB')}
                >
                  Save ETB Limit
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">USD Credit Limit (US Dollar)</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                <Input
                  label="USD Credit limit"
                  type="number"
                  min="0"
                  step="0.01"
                  value={usdLimit}
                  onChange={(e) => setUsdLimit(e.target.value)}
                />
                <Input
                  label="USD Payment terms (days)"
                  type="number"
                  min="0"
                  max="365"
                  step="1"
                  value={usdTerms}
                  onChange={(e) => setUsdTerms(e.target.value)}
                />
                <Button
                  type="button"
                  loading={creditLimitMutation.isPending && creditLimitMutation.variables?.currency === 'USD'}
                  onClick={() => saveCurrencyLimit('USD')}
                >
                  Save USD Limit
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button variant="secondary" type="button" onClick={() => setCreditCustomer(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
