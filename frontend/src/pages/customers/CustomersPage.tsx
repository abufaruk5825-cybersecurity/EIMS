import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customersService } from '../../services/customers.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { useForm } from 'react-hook-form';

type Form = { name: string; type: string; phone: string; email: string; address: string; priceTier: string; creditLimit: string; paymentTermDays: string };

const typeOpts = [{ value: 'RETAIL', label: 'Retail' }, { value: 'WHOLESALE', label: 'Wholesale' }, { value: 'BOTH', label: 'Both' }];
const tierOpts = [{ value: 'RETAIL', label: 'Retail' }, { value: 'WHOLESALE', label: 'Wholesale' }, { value: 'TIER_1', label: 'Tier 1' }, { value: 'TIER_2', label: 'Tier 2' }];

export function CustomersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['customers', search, typeFilter],
    queryFn: () => customersService.getAll({ search, type: typeFilter || undefined, limit: 50 }),
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({ defaultValues: { type: 'RETAIL', priceTier: 'RETAIL', paymentTermDays: '0', creditLimit: '0.00' } });

  const createMutation = useMutation({
    mutationFn: (d: Form) => customersService.create({ name: d.name, type: d.type, phone: d.phone || undefined, email: d.email || undefined, address: d.address || undefined, priceTier: d.priceTier, creditLimit: d.creditLimit || '0', paymentTermDays: Number(d.paymentTermDays) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['customers'] }); setShowCreate(false); reset(); },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => customersService.archive(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['customers'] }),
  });

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Retail and wholesale customer accounts"
        action={<Button onClick={() => setShowCreate(true)}>+ New Customer</Button>}
      />
      <div className="mb-4 flex gap-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customers…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500">
          <option value="">All types</option>
          {typeOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'Customer', render: (c) => <span className="font-medium">{c.name}</span> },
          { key: 'type', header: 'Type', render: (c) => <Badge label={c.type} color={c.type === 'WHOLESALE' ? 'blue' : c.type === 'BOTH' ? 'cyan' : 'gray'} /> },
          { key: 'phone', header: 'Phone', render: (c) => c.phone || '—' },
          { key: 'email', header: 'Email', render: (c) => c.email || '—' },
          { key: 'creditLimit', header: 'Credit Limit', render: (c) => `$${parseFloat(c.creditLimit).toFixed(2)}` },
          { key: 'status', header: 'Status', render: (c) => c.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" /> },
          { key: 'actions', header: '', render: (c) => (
            <div className="flex gap-2">
              {c.isActive && <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(c.id)}>Archive</Button>}
            </div>
          )},
        ]}
        data={data?.data ?? []}
        keyFn={(c) => c.id}
        loading={isLoading}
        emptyMessage="No customers yet."
      />
      <Modal open={showCreate} title="New Customer" onClose={() => { setShowCreate(false); reset(); }}>
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <Input label="Full name / Business name" required {...register('name', { required: 'Required' })} error={errors.name?.message} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Customer type" options={typeOpts} {...register('type')} />
            <Select label="Price tier" options={tierOpts} {...register('priceTier')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Phone" {...register('phone')} />
            <Input label="Email" type="email" {...register('email')} />
          </div>
          <Input label="Address" {...register('address')} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Credit limit ($)" type="number" step="0.01" {...register('creditLimit')} />
            <Input label="Payment terms (days)" type="number" {...register('paymentTermDays')} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => { setShowCreate(false); reset(); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting}>Create Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
