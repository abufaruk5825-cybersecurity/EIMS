import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { suppliersService, Supplier } from '../../services/suppliers.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { DEFAULT_COUNTRY_ISO } from '../../utils/countries';
import {
  formatPhoneE164,
  parsePhoneWithCountry,
  validateEmail,
  validateIntegerRange,
  validatePhone,
} from '../../utils/validation';

type Form = {
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  paymentTermDays: string;
};

export function SuppliersPage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('suppliers:create'));
  const canEdit = useAuthStore((s) => s.hasPermission('suppliers:edit'));

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () => suppliersService.getAll({ search, limit: 50 }),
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
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '30',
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
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '30',
    });
  };

  const openCreate = () => {
    setEditing(null);
    setCountryIso(DEFAULT_COUNTRY_ISO);
    setActionError(null);
    createMutation.reset();
    reset({
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: '30',
    });
    setShowCreate(true);
  };

  const openEdit = (supplier: Supplier) => {
    const parsedPhone = parsePhoneWithCountry(supplier.phone);
    setEditing(supplier);
    setCountryIso(parsedPhone.countryIso);
    setActionError(null);
    updateMutation.reset();
    reset({
      name: supplier.name,
      contactPerson: supplier.contactPerson ?? '',
      phone: parsedPhone.national,
      email: supplier.email ?? '',
      address: supplier.address ?? '',
      paymentTermDays: String(supplier.paymentTermDays ?? 30),
    });
    setShowCreate(true);
  };

  const createMutation = useMutation({
    mutationFn: (d: Form) =>
      suppliersService.create({
        name: d.name.trim(),
        contactPerson: d.contactPerson.trim() || undefined,
        phone: formatPhoneE164(d.phone, countryIso),
        email: d.email.trim() || undefined,
        address: d.address.trim() || undefined,
        paymentTermDays: d.paymentTermDays ? Number(d.paymentTermDays) : 30,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      closeModal();
    },
  });

  const updateMutation = useMutation({
    mutationFn: (d: Form) =>
      suppliersService.update(editing!.id, {
        name: d.name.trim(),
        contactPerson: d.contactPerson.trim() || undefined,
        phone: formatPhoneE164(d.phone, countryIso),
        email: d.email.trim() || undefined,
        address: d.address.trim() || undefined,
        paymentTermDays: d.paymentTermDays ? Number(d.paymentTermDays) : 30,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      closeModal();
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => suppliersService.archive(id),
    onSuccess: () => {
      setActionError(null);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const rows = data?.data ?? [];
  const isSaving = isSubmitting || createMutation.isPending || updateMutation.isPending;
  const mutationError = editing ? updateMutation.error : createMutation.error;

  return (
    <div>
      <PageHeader
        title="Suppliers"
        subtitle="Manage your product suppliers and their contact details"
        action={canCreate ? <Button onClick={openCreate}>+ New Supplier</Button> : undefined}
      />
      {actionError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}
      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load suppliers: {loadError.message}
        </div>
      )}
      <div className="mb-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search suppliers…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'Supplier', render: (s) => <span className="font-medium">{s.name}</span> },
          { key: 'contactPerson', header: 'Contact', render: (s) => s.contactPerson || '—' },
          { key: 'phone', header: 'Phone', render: (s) => s.phone || '—' },
          { key: 'email', header: 'Email', render: (s) => s.email || '—' },
          { key: 'paymentTermDays', header: 'Terms', render: (s) => `Net ${s.paymentTermDays}` },
          {
            key: 'status',
            header: 'Status',
            render: (s) => (s.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" />),
          },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (s) => (
              <div className="flex justify-end gap-2">
                {canEdit && (
                  <Button size="sm" variant="secondary" onClick={() => openEdit(s)}>
                    Edit
                  </Button>
                )}
                {s.isActive && canEdit && (
                  <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(s.id)}>
                    Archive
                  </Button>
                )}
              </div>
            ),
          },
        ]}
        data={rows}
        keyFn={(s) => s.id}
        loading={isLoading}
        emptyIcon="🏭"
        emptyTitle="No suppliers registered yet"
        emptyMessage="Add your electronics vendors and distributors to start creating purchase orders."
        emptyAction={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              + New Supplier
            </Button>
          ) : undefined
        }
      />

      <Modal open={showCreate} title={editing ? `Edit Supplier — ${editing.name}` : 'New Supplier'} onClose={closeModal} size="lg">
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
            label="Company name"
            required
            placeholder="e.g. Addis Tech Distributors"
            {...register('name', {
              validate: (v) => {
                const t = v.trim();
                if (!t) return 'Company name is required';
                if (t.length < 2) return 'Company name must be at least 2 characters';
                if (t.length > 120) return 'Company name must be 120 characters or fewer';
                return true;
              },
            })}
            error={errors.name?.message}
          />
          <Input
            label="Contact person"
            placeholder="e.g. Dawit Kebede"
            {...register('contactPerson', {
              maxLength: { value: 80, message: 'Contact person must be 80 characters or fewer' },
            })}
            error={errors.contactPerson?.message}
          />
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
              placeholder="orders@supplier.com"
              {...register('email', {
                validate: (v) => validateEmail(v, false),
              })}
              error={errors.email?.message}
            />
          </div>
          <Input
            label="Address"
            {...register('address', {
              maxLength: { value: 240, message: 'Address must be 240 characters or fewer' },
            })}
            error={errors.address?.message}
          />
          <Input
            label="Payment terms (days)"
            type="number"
            min="0"
            max="365"
            step="1"
            {...register('paymentTermDays', {
              validate: (v) => validateIntegerRange(v, 'Payment terms', 0, 365, true),
            })}
            error={errors.paymentTermDays?.message}
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" loading={isSaving}>
              {editing ? 'Save Changes' : 'Create Supplier'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
