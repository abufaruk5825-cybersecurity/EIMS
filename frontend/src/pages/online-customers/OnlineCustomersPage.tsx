import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  onlineCustomersService,
  OnlineCustomerAccount,
  TempPasswordResult,
} from '../../services/onlineCustomers.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

type FilterTab = 'all' | 'active' | 'inactive' | 'locked';

const FILTER_TABS: Array<{ value: FilterTab; label: string }> = [
  { value: 'all', label: 'All Accounts' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Deactivated' },
  { value: 'locked', label: 'Locked Out' },
];

function isLocked(account: OnlineCustomerAccount): boolean {
  return Boolean(account.lockedUntil && new Date(account.lockedUntil) > new Date());
}

export function OnlineCustomersPage() {
  const qc = useQueryClient();
  const canManage = useAuthStore((s) => s.hasPermission('online-orders:manage'));

  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [resetNote, setResetNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [tempPasswordResult, setTempPasswordResult] = useState<TempPasswordResult | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: listResp, isLoading, error: loadError } = useQuery({
    queryKey: ['online-customers', tab, search, page],
    queryFn: () =>
      onlineCustomersService.list({
        search: search.trim() || undefined,
        isActive: tab === 'active' ? true : tab === 'inactive' ? false : undefined,
        lockedOnly: tab === 'locked' ? true : undefined,
        page,
        limit: 20,
      }),
  });

  const { data: detailResp, isLoading: detailLoading } = useQuery({
    queryKey: ['online-customer-detail', selectedId],
    queryFn: () => onlineCustomersService.detail(selectedId!),
    enabled: !!selectedId,
  });

  const rows = listResp?.data ?? [];
  const metaPage = Number(listResp?.meta?.page ?? page);
  const metaTotalPages = Number(listResp?.meta?.totalPages ?? 1);
  const detail = detailResp?.data;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['online-customers'] });
    if (selectedId) qc.invalidateQueries({ queryKey: ['online-customer-detail', selectedId] });
  };

  const statusMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      onlineCustomersService.setStatus(selectedId!, {
        isActive: nextActive,
        reason: statusReason.trim() || undefined,
      }),
    onSuccess: (_, nextActive) => {
      setActionError(null);
      setActionSuccess(
        nextActive
          ? 'Customer account activated.'
          : 'Customer account deactivated and all active sessions revoked.',
      );
      setStatusReason('');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const unlockMutation = useMutation({
    mutationFn: () => onlineCustomersService.unlock(selectedId!),
    onSuccess: () => {
      setActionError(null);
      setActionSuccess('Customer account unlocked and failed login counter reset.');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: () => onlineCustomersService.revokeSessions(selectedId!),
    onSuccess: (res) => {
      setActionError(null);
      setActionSuccess(`Revoked ${res.data.revokedSessions} active customer session(s).`);
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: () =>
      onlineCustomersService.resetPassword(selectedId!, resetNote.trim() || undefined),
    onSuccess: (res) => {
      setActionError(null);
      setActionSuccess('Temporary password generated. Active sessions were revoked.');
      setTempPasswordResult(res.data);
      setCopied(false);
      setResetNote('');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const openAccount = (id: string) => {
    setSelectedId(id);
    setActionError(null);
    setActionSuccess(null);
    setStatusReason('');
    setResetNote('');
    setTempPasswordResult(null);
    setCopied(false);
  };

  const closeAccount = () => {
    setSelectedId(null);
    setActionError(null);
    setActionSuccess(null);
    setTempPasswordResult(null);
    setCopied(false);
  };

  const handleCopyTemp = async () => {
    if (!tempPasswordResult) return;
    try {
      await navigator.clipboard.writeText(tempPasswordResult.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Online Customer Accounts"
        subtitle="Manage public storefront customer login accounts (separate from internal staff users)"
      />

      {loadError ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load customer accounts: {loadError.message}
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setTab(t.value);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === t.value
                    ? 'bg-blue-600 text-white'
                    : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by customer name, email, or phone…"
              className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            {metaTotalPages > 1 && (
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span>
                  Page {metaPage} of {metaTotalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= metaTotalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>

          <DataTable
            columns={[
              {
                key: 'customer',
                header: 'Customer',
                render: (a) => (
                  <div>
                    <div className="font-medium text-gray-900">{a.customer.name}</div>
                    <div className="text-xs text-gray-500">{a.email}</div>
                  </div>
                ),
              },
              {
                key: 'phone',
                header: 'Phone',
                render: (a) => <span className="text-xs text-gray-700">{a.phone || '—'}</span>,
              },
              {
                key: 'orders',
                header: 'Orders',
                className: 'text-center',
                render: (a) => <span className="font-semibold text-gray-900">{a._count?.orders ?? 0}</span>,
              },
              {
                key: 'lastLogin',
                header: 'Last Login',
                render: (a) => (
                  <span className="text-xs text-gray-500">
                    {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (a) => (
                  <div className="flex flex-wrap gap-1">
                    {a.isActive ? (
                      <Badge label="Active" color="green" />
                    ) : (
                      <Badge label="Deactivated" color="red" />
                    )}
                    {isLocked(a) && <Badge label="Locked" color="amber" />}
                  </div>
                ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: (a) => (
                  <Button size="sm" variant="secondary" onClick={() => openAccount(a.id)}>
                    Manage
                  </Button>
                ),
              },
            ]}
            data={rows}
            keyFn={(a) => a.id}
            loading={isLoading}
            emptyIcon="👤"
            emptyTitle="No online customer accounts yet"
            emptyMessage="When shoppers register on the public storefront (/account/register), their accounts will appear here for support and recovery."
          />
        </>
      )}

      <Modal
        open={!!selectedId}
        title={detail ? `Customer Account — ${detail.customer.name}` : 'Customer Account'}
        onClose={closeAccount}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-10 text-center text-sm text-gray-400">Loading account details…</div>
        ) : (
          <div className="space-y-5 text-sm">
            {actionError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {actionError}
              </div>
            )}
            {actionSuccess && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-700">
                {actionSuccess}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-4">
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Status</span>
                <Badge
                  label={detail.isActive ? 'Active' : 'Deactivated'}
                  color={detail.isActive ? 'green' : 'red'}
                />
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Lockout</span>
                {isLocked(detail) ? (
                  <Badge label="Locked" color="amber" />
                ) : (
                  <span className="text-xs text-gray-700">OK ({detail.failedLoginCount} failed)</span>
                )}
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Active Sessions</span>
                <span className="font-semibold text-gray-900">
                  {detail._count?.refreshTokens ?? 0}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Orders</span>
                <span className="font-semibold text-gray-900">{detail._count?.orders ?? 0}</span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-gray-200 p-3.5 text-xs">
                <h3 className="mb-1.5 font-bold uppercase tracking-wide text-gray-500">Identity</h3>
                <div className="font-semibold text-gray-900">{detail.customer.name}</div>
                <div className="text-gray-600">{detail.email}</div>
                <div className="text-gray-600">{detail.phone || 'No phone number'}</div>
                <div className="mt-1 text-gray-400">
                  Joined: {new Date(detail.createdAt).toLocaleDateString()}
                </div>
              </div>
              <div className="rounded-xl border border-gray-200 p-3.5 text-xs">
                <h3 className="mb-1.5 font-bold uppercase tracking-wide text-gray-500">
                  Saved Addresses ({detail.addresses.length})
                </h3>
                {detail.addresses.length === 0 ? (
                  <p className="text-gray-400">No saved delivery addresses.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {detail.addresses.slice(0, 3).map((addr) => (
                      <li key={addr.id} className="text-gray-700">
                        <span className="font-semibold">{addr.label || 'Address'}:</span>{' '}
                        {[addr.streetAddress, addr.subCity, addr.city, addr.region]
                          .filter(Boolean)
                          .join(', ')}
                        {addr.isDefault && (
                          <span className="ml-1 rounded bg-blue-100 px-1 text-[10px] text-blue-700">
                            Default
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {canManage && (
              <div className="space-y-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-blue-700">
                  Account Controls &amp; Recovery
                </h3>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[200px] flex-1">
                    <Input
                      label="Reason / Support Note (optional)"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                      placeholder="e.g. Requested by customer"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant={detail.isActive ? 'danger' : 'primary'}
                    loading={statusMutation.isPending}
                    onClick={() => statusMutation.mutate(!detail.isActive)}
                  >
                    {detail.isActive ? 'Deactivate Account' : 'Activate Account'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={unlockMutation.isPending}
                    disabled={!isLocked(detail) && detail.failedLoginCount === 0}
                    onClick={() => unlockMutation.mutate()}
                  >
                    Unlock Account
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={revokeSessionsMutation.isPending}
                    onClick={() => revokeSessionsMutation.mutate()}
                  >
                    Sign Out All Devices
                  </Button>
                </div>

                <div className="border-t border-blue-100 pt-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-[200px] flex-1">
                      <Input
                        label="Administrative Password Reset Note (optional)"
                        value={resetNote}
                        onChange={(e) => setResetNote(e.target.value)}
                        placeholder="e.g. Verified identity by phone"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={resetPasswordMutation.isPending}
                      onClick={() => resetPasswordMutation.mutate()}
                    >
                      Generate Temporary Password
                    </Button>
                  </div>
                  {tempPasswordResult && (
                    <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                      <div className="font-bold">One-Time Temporary Password</div>
                      <p className="mt-1">{tempPasswordResult.notice}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <code className="rounded border border-amber-300 bg-white px-2.5 py-1 font-mono text-sm font-bold text-gray-900">
                          {tempPasswordResult.temporaryPassword}
                        </code>
                        <Button size="sm" variant="secondary" onClick={handleCopyTemp}>
                          {copied ? 'Copied' : 'Copy'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-gray-200">
              <div className="bg-gray-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                Recent Online Orders ({detail.orders.length})
              </div>
              {detail.orders.length === 0 ? (
                <div className="px-4 py-5 text-center text-xs text-gray-400">
                  No online orders placed by this account yet.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="border-b border-gray-100 text-left text-gray-400">
                    <tr>
                      <th className="px-4 py-2">Order #</th>
                      <th className="px-4 py-2">Status</th>
                      <th className="px-4 py-2">Payment</th>
                      <th className="px-4 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {detail.orders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-2 font-mono font-semibold text-gray-900">
                          {o.orderNumber}
                        </td>
                        <td className="px-4 py-2">{o.status.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-2">{o.paymentStatus.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-2 text-right font-semibold">
                          {o.currency} {Number(o.total).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={closeAccount}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
