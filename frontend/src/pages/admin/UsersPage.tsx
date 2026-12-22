import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersService, User } from '../../services/users.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { useForm } from 'react-hook-form';

type Form = { email: string; password: string; firstName: string; lastName: string; phone: string };

export function UsersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<User | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);

  const { data, isLoading } = useQuery({ queryKey: ['users', search], queryFn: () => usersService.getUsers({ search, limit: 50 }) });
  const { data: rolesData } = useQuery({ queryKey: ['roles'], queryFn: usersService.getRoles });
  const roles = rolesData?.data ?? [];

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>();

  const createMutation = useMutation({
    mutationFn: (d: Form) => usersService.createUser({ ...d, roleNames: selectedRoles }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setShowCreate(false); reset(); setSelectedRoles([]); },
  });
  const deactivateMutation = useMutation({
    mutationFn: (id: string) => usersService.deactivate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
  const activateMutation = useMutation({
    mutationFn: (id: string) => usersService.activate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <div>
      <PageHeader title="Users & Roles" subtitle="Manage system users and their role assignments"
        action={<Button onClick={() => setShowCreate(true)}>+ New User</Button>} />
      <div className="mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'User', render: (u) => <div><div className="font-medium">{u.firstName} {u.lastName}</div><div className="text-xs text-gray-400">{u.email}</div></div> },
          { key: 'roles', header: 'Roles', render: (u) => <div className="flex flex-wrap gap-1">{u.userRoles.map((ur) => <Badge key={ur.role.id} label={ur.role.name} color="blue" />)}</div> },
          { key: 'lastLogin', header: 'Last Login', render: (u) => u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : '—' },
          { key: 'status', header: 'Status', render: (u) => u.isActive ? <Badge label="Active" color="green" /> : <Badge label="Inactive" color="gray" /> },
          { key: 'actions', header: '', render: (u) => (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setSelected(u)}>Roles</Button>
              {u.isActive
                ? <Button size="sm" variant="danger" onClick={() => deactivateMutation.mutate(u.id)}>Deactivate</Button>
                : <Button size="sm" variant="secondary" onClick={() => activateMutation.mutate(u.id)}>Activate</Button>}
            </div>
          )},
        ]}
        data={data?.data ?? []}
        keyFn={(u) => u.id}
        loading={isLoading}
        emptyMessage="No users yet."
      />

      <Modal open={showCreate} title="Create User" onClose={() => { setShowCreate(false); reset(); setSelectedRoles([]); }}>
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="First name" required {...register('firstName', { required: 'Required' })} error={errors.firstName?.message} />
            <Input label="Last name" required {...register('lastName', { required: 'Required' })} error={errors.lastName?.message} />
          </div>
          <Input label="Email address" type="email" required {...register('email', { required: 'Required' })} error={errors.email?.message} />
          <Input label="Temporary password" type="password" required {...register('password', { required: 'Required', minLength: { value: 8, message: 'Min 8 chars' } })} error={errors.password?.message} />
          <Input label="Phone" {...register('phone')} />
          <div>
            <div className="mb-1 text-xs font-semibold text-gray-700">Assign roles</div>
            <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 p-3">
              {roles.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={selectedRoles.includes(r.name)}
                    onChange={(e) => setSelectedRoles(e.target.checked ? [...selectedRoles, r.name] : selectedRoles.filter((n) => n !== r.name))}
                    className="rounded" />
                  {r.name}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => { setShowCreate(false); reset(); setSelectedRoles([]); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting}>Create User</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!selected} title={`Roles — ${selected?.firstName} ${selected?.lastName}`} onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {selected.userRoles.map((ur) => <Badge key={ur.role.id} label={ur.role.name} color="blue" />)}
            </div>
            <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
              To change roles, use the assign-roles endpoint in Swagger.
            </div>
            <div className="flex justify-end"><Button variant="secondary" onClick={() => setSelected(null)}>Close</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
