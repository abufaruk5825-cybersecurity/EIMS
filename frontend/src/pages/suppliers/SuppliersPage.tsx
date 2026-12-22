import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { suppliersService } from '../../services/suppliers.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { useForm } from 'react-hook-form';

type Form = { name: string; contactPerson: string; phone: string; email: string; address: string; paymentTermDays: string };

export function SuppliersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () => suppliersService.getAll({ search, limit: 50 }),
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>();

  const createMutation = useMutation({
    mutationFn: (d: Form) => suppliersService.create({ name: d.name, contactPerson: d.contactPerson || undefined, phone: d.phone || undefined, email: d.email || undefined, address: d.address || undefined, paymentTermDays: d.paymentTermDays ? Number(d.paymentTermDays) : 30 }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); setShowCreate(false); reset(); },
  });
  const archiveMutation = useMutation({
    mutationFn: (id: string) => suppliersService.archive(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['suppliers'] }),
  });

  const rows = data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Suppliers"
        subtitle="Manage your product suppliers and their contact details"
        action={<Button onClick={() => setShowCreate(true)}>+ New Supplier</Button>}
      />
      <div className="mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search suppliers…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'Supplier', render: (s) => <span className="font-medium">{s.name}</span> },
          { key: 'contactPerson', header: 'Contact', render: (s) => s.contactPerson || '—' },
          { key: 'phone', header: 'Phone', render: (s) => s.phone || '—' },
          { key: 'email', header: 'Email', render: (s) => s.email || '—' },
          { key: 'paymentTermDays', header: 'Terms', render: (s) => `Net ${s.paymentTermDays}` },
          { key: 'status', header: 'Status', render: (s) => s.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" /> },
          { key: 'actions', header: '', render: (s) => (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled>Edit</Button>
              {s.isActive && <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(s.id)}>Archive</Button>}
            </div>
          )},
        ]}
        data={rows}
        keyFn={(s) => s.id}
        loading={isLoading}
        emptyMessage="No suppliers yet. Add your first supplier."
      />

      <Modal open={showCreate} title="New Supplier" onClose={() => { setShowCreate(false); reset(); }}>
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <Input label="Company name" required {...register('name', { required: 'Name is required' })} error={errors.name?.message} />
          <Input label="Contact person" {...register('contactPerson')} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Phone" {...register('phone')} />
            <Input label="Email" type="email" {...register('email')} />
          </div>
          <Input label="Address" {...register('address')} />
          <Input label="Payment terms (days)" type="number" {...register('paymentTermDays')} placeholder="30" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => { setShowCreate(false); reset(); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting}>Create Supplier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
