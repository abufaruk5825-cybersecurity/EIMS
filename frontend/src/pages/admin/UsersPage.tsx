import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { usersService, User } from '../../services/users.service';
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
  validateEmail,
  validatePhone,
  validateStrongPassword,
} from '../../utils/validation';

type Form = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
};

export function UsersPage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('users:create'));
  const canEdit = useAuthStore((s) => s.hasPermission('users:edit'));
  const canAssignRoles = useAuthStore((s) => s.hasPermission('users:assign-roles'));

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<User | null>(null);
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editRoleError, setEditRoleError] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['users', search],
    queryFn: () => usersService.getUsers({ search, limit: 50 }),
  });
  const { data: rolesData } = useQuery({ queryKey: ['roles'], queryFn: usersService.getRoles });
  const roles = rolesData?.data ?? [];

  const {
    register,
    control,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    mode: 'onTouched',
    defaultValues: { email: '', password: '', firstName: '', lastName: '', phone: '' },
  });

  const closeCreate = () => {
    setShowCreate(false);
    setCountryIso(DEFAULT_COUNTRY_ISO);
    setSelectedRoles([]);
    setRoleError(null);
    createMutation.reset();
    reset();
  };

  const createMutation = useMutation({
    mutationFn: (d: Form) =>
      usersService.createUser({
        email: d.email.trim().toLowerCase(),
        password: d.password,
        firstName: d.firstName.trim(),
        lastName: d.lastName.trim(),
        phone: formatPhoneE164(d.phone, countryIso),
        roleNames: selectedRoles,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      closeCreate();
    },
  });
  const deactivateMutation = useMutation({
    mutationFn: (id: string) => usersService.deactivate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
  const activateMutation = useMutation({
    mutationFn: (id: string) => usersService.activate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
  const assignRolesMutation = useMutation({
    mutationFn: () => usersService.assignRoles(selected!.id, editRoles),
    onSuccess: () => {
      setEditRoleError(null);
      qc.invalidateQueries({ queryKey: ['users'] });
      setSelected(null);
    },
    onError: (err: Error) => setEditRoleError(err.message),
  });

  const onSubmit = (d: Form) => {
    if (selectedRoles.length === 0) {
      setRoleError('Assign at least one role to this user');
      return;
    }
    setRoleError(null);
    createMutation.mutate(d);
  };

  return (
    <div>
      <PageHeader
        title="Users & Roles"
        subtitle="Manage system users and their role assignments"
        action={canCreate ? <Button onClick={() => setShowCreate(true)}>+ New User</Button> : undefined}
      />
      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load users: {loadError.message}
        </div>
      )}
      <div className="mb-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
      </div>
      <DataTable
        columns={[
          {
            key: 'name',
            header: 'User',
            render: (u) => (
              <div>
                <div className="font-medium">
                  {u.firstName} {u.lastName}
                </div>
                <div className="text-xs text-gray-400">{u.email}</div>
              </div>
            ),
          },
          {
            key: 'roles',
            header: 'Roles',
            render: (u) => (
              <div className="flex flex-wrap gap-1">
                {u.userRoles.map((ur) => (
                  <Badge key={ur.role.id} label={ur.role.name} color="blue" />
                ))}
              </div>
            ),
          },
          {
            key: 'lastLogin',
            header: 'Last Login',
            render: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : '—'),
          },
          {
            key: 'status',
            header: 'Status',
            render: (u) => (u.isActive ? <Badge label="Active" color="green" /> : <Badge label="Inactive" color="gray" />),
          },
          {
            key: 'actions',
            header: '',
            render: (u) => (
              <div className="flex gap-2">
                {canAssignRoles && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditRoleError(null);
                      setEditRoles(u.userRoles.map((ur) => ur.role.name));
                      setSelected(u);
                    }}
                  >
                    Roles
                  </Button>
                )}
                {canEdit && (
                  u.isActive ? (
                    <Button size="sm" variant="danger" onClick={() => deactivateMutation.mutate(u.id)}>
                      Deactivate
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => activateMutation.mutate(u.id)}>
                      Activate
                    </Button>
                  )
                )}
              </div>
            ),
          },
        ]}
        data={data?.data ?? []}
        keyFn={(u) => u.id}
        loading={isLoading}
        emptyIcon="👥"
        emptyTitle="No users found"
        emptyMessage="Create staff user accounts and assign role-based permissions for each department."
        emptyAction={
          canCreate ? (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              + New User
            </Button>
          ) : undefined
        }
      />

      <Modal open={showCreate} title="Create User" onClose={closeCreate} size="lg">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {createMutation.error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {createMutation.error.message}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="First name"
              required
              {...register('firstName', {
                validate: (v) => {
                  const t = v.trim();
                  if (!t) return 'First name is required';
                  if (t.length > 60) return 'First name must be 60 characters or fewer';
                  return true;
                },
              })}
              error={errors.firstName?.message}
            />
            <Input
              label="Last name"
              required
              {...register('lastName', {
                validate: (v) => {
                  const t = v.trim();
                  if (!t) return 'Last name is required';
                  if (t.length > 60) return 'Last name must be 60 characters or fewer';
                  return true;
                },
              })}
              error={errors.lastName?.message}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Email address"
              type="email"
              required
              placeholder="staff@company.com"
              {...register('email', {
                validate: (v) => validateEmail(v, true),
              })}
              error={errors.email?.message}
            />
            <Controller
              name="phone"
              control={control}
              rules={{
                validate: (v) => validatePhone(v, countryIso, false),
              }}
              render={({ field }) => (
                <PhoneInput
                  label="Phone (optional)"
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
          </div>
          <Input
            label="Temporary password"
            type="password"
            required
            hint="Min 8 characters with uppercase, lowercase, number, and symbol"
            {...register('password', {
              validate: validateStrongPassword,
            })}
            error={errors.password?.message}
          />
          <div>
            <div className="mb-1 text-xs font-semibold text-gray-700">
              Assign roles<span className="ml-0.5 text-red-500">*</span>
            </div>
            <div
              className={`flex flex-wrap gap-2 rounded-lg border p-3 ${
                roleError ? 'border-red-400' : 'border-gray-200'
              }`}
            >
              {roles.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedRoles.includes(r.name)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...selectedRoles, r.name]
                        : selectedRoles.filter((n) => n !== r.name);
                      setSelectedRoles(next);
                      if (next.length > 0) setRoleError(null);
                    }}
                    className="rounded"
                  />
                  {r.name}
                </label>
              ))}
            </div>
            {roleError && <p className="mt-1 text-xs text-red-500">{roleError}</p>}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={closeCreate}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting || createMutation.isPending}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!selected}
        title={`Roles — ${selected?.firstName} ${selected?.lastName}`}
        onClose={() => {
          setEditRoleError(null);
          setSelected(null);
        }}
      >
        {selected && (
          <div className="space-y-4">
            {editRoleError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {editRoleError}
              </div>
            )}
            <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 p-3">
              {roles.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={editRoles.includes(r.name)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...editRoles, r.name]
                        : editRoles.filter((n) => n !== r.name);
                      setEditRoles(next);
                      if (next.length > 0) setEditRoleError(null);
                    }}
                    className="rounded"
                  />
                  {r.name}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button
                loading={assignRolesMutation.isPending}
                onClick={() => {
                  if (editRoles.length === 0) {
                    setEditRoleError('Select at least one role');
                    return;
                  }
                  assignRolesMutation.mutate();
                }}
              >
                Save Roles
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
