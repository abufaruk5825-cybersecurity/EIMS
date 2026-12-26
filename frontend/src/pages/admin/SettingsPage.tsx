import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { settingsService, Setting } from '../../services/settings.service';
import { branchesService } from '../../services/branches.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { useForm } from 'react-hook-form';

export function SettingsPage() {
  const qc = useQueryClient();
  const canEditSettings = useAuthStore((s) => s.hasPermission('settings:edit'));
  const canCreateBranches = useAuthStore((s) => s.hasPermission('branches:create'));
  const canEditBranches = useAuthStore((s) => s.hasPermission('branches:edit'));

  const [editing, setEditing] = useState<Setting | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [showTax, setShowTax] = useState(false);
  const [showBranch, setShowBranch] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchError, setBranchError] = useState<string | null>(null);
  const [showWarehouse, setShowWarehouse] = useState(false);
  const [whBranchId, setWhBranchId] = useState('');
  const [whName, setWhName] = useState('');
  const [whIsDefault, setWhIsDefault] = useState(true);
  const [whOnlineFulfillment, setWhOnlineFulfillment] = useState(false);
  const [whError, setWhError] = useState<string | null>(null);

  const { data: settingsData, isLoading, error: loadError } = useQuery({ queryKey: ['settings'], queryFn: settingsService.getAll });
  const { data: taxData } = useQuery({ queryKey: ['tax-rates'], queryFn: settingsService.getTaxRates });
  const { data: branchesData } = useQuery({ queryKey: ['branches'], queryFn: branchesService.getBranches });

  const createBranchMutation = useMutation({
    mutationFn: () => branchesService.createBranch({ name: branchName.trim(), address: branchAddress.trim() || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['branches'] });
      setShowBranch(false);
      setBranchName('');
      setBranchAddress('');
      setBranchError(null);
    },
    onError: (err: Error) => setBranchError(err.message),
  });

  const createWarehouseMutation = useMutation({
    mutationFn: () =>
      branchesService.createWarehouse({
        branchId: whBranchId,
        name: whName.trim(),
        isDefault: whIsDefault,
        isOnlineFulfillment: whOnlineFulfillment,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      setShowWarehouse(false);
      setWhName('');
      setWhOnlineFulfillment(false);
      setWhError(null);
    },
    onError: (err: Error) => setWhError(err.message),
  });

  const toggleOnlineWarehouseMutation = useMutation({
    mutationFn: ({ id, isOnlineFulfillment }: { id: string; isOnlineFulfillment: boolean }) =>
      branchesService.updateWarehouse(id, { isOnlineFulfillment }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['warehouses'] });
    },
  });

  const upsertMutation = useMutation({
    mutationFn: (d: { key: string; value: string }) => settingsService.upsert(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); setEditing(null); },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ name: string; rate: string; isInclusive: boolean; isDefault: boolean }>({
    mode: 'onTouched',
    defaultValues: { name: '', rate: '', isInclusive: false, isDefault: false },
  });
  const createTaxMutation = useMutation({
    mutationFn: (d: { name: string; rate: string; isInclusive: boolean; isDefault: boolean }) =>
      settingsService.createTaxRate({ name: d.name.trim(), rate: parseFloat(d.rate), isInclusive: d.isInclusive, isDefault: d.isDefault }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tax-rates'] }); setShowTax(false); reset(); },
  });

  const handleSaveSetting = () => {
    if (!editing) return;
    const trimmed = editVal.trim();
    if (!trimmed) { setEditError('Value is required'); return; }
    if (trimmed.length > 500) { setEditError('Value must be 500 characters or fewer'); return; }
    if (editing.dataType === 'number' && !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      setEditError('This setting requires a valid number');
      return;
    }
    if (editing.dataType === 'boolean' && !['true', 'false'].includes(trimmed.toLowerCase())) {
      setEditError('This setting requires "true" or "false"');
      return;
    }
    setEditError(null);
    upsertMutation.mutate({ key: editing.key, value: trimmed });
  };

  const displaySettings = (settingsData?.data ?? []).filter((s) => !s.key.startsWith('seq_'));

  return (
    <div>
      <PageHeader title="System Settings" subtitle="Configure currency, timezone, prefixes, branches, warehouses, and tax rates" />

      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load settings: {loadError.message}
        </div>
      )}

      <div className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-3">
          <span className="text-sm font-semibold text-gray-700">Branches &amp; Warehouses</span>
          {canCreateBranches && (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setBranchError(null); setShowBranch(true); }}>+ Add Branch</Button>
              <Button
                size="sm"
                disabled={(branchesData?.data ?? []).length === 0}
                onClick={() => { setWhError(null); setWhBranchId(branchesData?.data?.[0]?.id ?? ''); setShowWarehouse(true); }}
              >
                + Add Warehouse
              </Button>
            </div>
          )}
        </div>
        <div className="divide-y divide-gray-50">
          {(branchesData?.data ?? []).length === 0 ? (
            <div className="px-5 py-6 text-center text-sm text-gray-400">
              No branches configured yet. Create a branch and default warehouse to enable POS, purchasing, and stock operations.
            </div>
          ) : (
            (branchesData?.data ?? []).map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <div className="font-semibold text-gray-900">{b.name}</div>
                  {b.address && <div className="text-xs text-gray-400">{b.address}</div>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {b.warehouses.length === 0 ? (
                    <span className="text-xs text-amber-600">No warehouses yet</span>
                  ) : (
                    b.warehouses.map((w) => (
                      <div key={w.id} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1">
                        <Badge label={w.isDefault ? `${w.name} (Default)` : w.name} color={w.isDefault ? 'blue' : 'gray'} />
                        {w.isOnlineFulfillment && <Badge label="Online Store" color="green" />}
                        {canEditBranches && (
                          <button
                            type="button"
                            onClick={() =>
                              toggleOnlineWarehouseMutation.mutate({
                                id: w.id,
                                isOnlineFulfillment: !w.isOnlineFulfillment,
                              })
                            }
                            className="ml-1 text-[11px] font-medium text-blue-600 hover:underline"
                          >
                            {w.isOnlineFulfillment ? 'Unset Online' : 'Set Online'}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-100 px-5 py-3 text-sm font-semibold text-gray-700">General Settings</div>
        {isLoading ? <div className="p-5 text-sm text-gray-400">Loading…</div> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-50 bg-gray-50"><th className="px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Key</th><th className="px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Value</th><th /></tr></thead>
            <tbody>
              {displaySettings.map((s) => (
                <tr key={s.key} className="border-b border-gray-50 last:border-0">
                  <td className="px-5 py-2.5 font-mono text-xs text-gray-500">{s.key}</td>
                  <td className="px-5 py-2.5 text-gray-900">{s.value}</td>
                  <td className="px-5 py-2.5 text-right">
                    {canEditSettings && (
                      <Button size="sm" variant="ghost" onClick={() => { setEditing(s); setEditVal(s.value); setEditError(null); upsertMutation.reset(); }}>Edit</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <span className="text-sm font-semibold text-gray-700">Tax Rates</span>
          {canEditSettings && <Button size="sm" onClick={() => setShowTax(true)}>+ Add Tax Rate</Button>}
        </div>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-50 bg-gray-50"><th className="px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Name</th><th className="px-5 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-gray-400">Rate</th><th className="px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Mode</th><th className="px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Default</th></tr></thead>
          <tbody>
            {(taxData?.data ?? []).map((t) => (
              <tr key={t.id} className="border-b border-gray-50 last:border-0">
                <td className="px-5 py-2.5">{t.name}</td>
                <td className="px-5 py-2.5 text-right">{(parseFloat(t.rate) * 100).toFixed(2)}%</td>
                <td className="px-5 py-2.5">{t.isInclusive ? 'Inclusive' : 'Exclusive'}</td>
                <td className="px-5 py-2.5">{t.isDefault ? '✓' : '—'}</td>
              </tr>
            ))}
            {(taxData?.data ?? []).length === 0 && <tr><td colSpan={4} className="px-5 py-6 text-center text-sm text-gray-400">No tax rates configured.</td></tr>}
          </tbody>
        </table>
      </div>

      <Modal open={!!editing} title={`Edit: ${editing?.key}`} onClose={() => { upsertMutation.reset(); setEditError(null); setEditing(null); }}>
        <div className="space-y-4">
          {upsertMutation.error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{upsertMutation.error.message}</div>
          )}
          <Input
            label="Value"
            value={editVal}
            onChange={(e) => { setEditVal(e.target.value); if (editError) setEditError(null); }}
            error={editError ?? undefined}
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => { setEditError(null); setEditing(null); }}>Cancel</Button>
            <Button onClick={handleSaveSetting} loading={upsertMutation.isPending}>Save</Button>
          </div>
        </div>
      </Modal>

      <Modal open={showTax} title="Add Tax Rate" onClose={() => { setShowTax(false); createTaxMutation.reset(); reset(); }}>
        <form onSubmit={handleSubmit((d) => createTaxMutation.mutate(d))} noValidate className="space-y-4">
          {createTaxMutation.error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{createTaxMutation.error.message}</div>
          )}
          <Input
            label="Name"
            required
            {...register('name', {
              validate: (v) => {
                const t = v.trim();
                if (!t) return 'Tax rate name is required';
                if (t.length < 2) return 'Name must be at least 2 characters';
                if (t.length > 80) return 'Name must be 80 characters or fewer';
                return true;
              },
            })}
            placeholder="e.g. Standard VAT"
            error={errors.name?.message}
          />
          <Input
            label="Rate (decimal, e.g. 0.15 for 15%)"
            type="number"
            step="0.0001"
            min="0"
            max="1"
            required
            {...register('rate', {
              validate: (v) => {
                const t = v.trim();
                if (!t) return 'Rate is required';
                if (!/^\d(\.\d{1,4})?$/.test(t)) return 'Enter a decimal between 0 and 1 (max 4 decimals)';
                const n = parseFloat(t);
                if (n < 0 || n > 1) return 'Rate must be between 0 and 1 (e.g. 0.15 for 15%)';
                return true;
              },
            })}
            error={errors.rate?.message}
          />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isInclusive')} /> Tax-inclusive pricing</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isDefault')} /> Set as default tax rate</label>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" type="button" onClick={() => { setShowTax(false); reset(); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting || createTaxMutation.isPending}>Create</Button>
          </div>
        </form>
      </Modal>
      <Modal open={showBranch} title="Add Branch" onClose={() => setShowBranch(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!branchName.trim()) { setBranchError('Branch name is required'); return; }
            createBranchMutation.mutate();
          }}
          className="space-y-4"
        >
          {branchError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{branchError}</div>}
          <Input label="Branch Name" required value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="e.g. Main Branch" />
          <Input label="Address" value={branchAddress} onChange={(e) => setBranchAddress(e.target.value)} placeholder="Optional address" />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowBranch(false)}>Cancel</Button>
            <Button type="submit" loading={createBranchMutation.isPending}>Create Branch</Button>
          </div>
        </form>
      </Modal>

      <Modal open={showWarehouse} title="Add Warehouse" onClose={() => setShowWarehouse(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!whBranchId) { setWhError('Select a branch'); return; }
            if (!whName.trim()) { setWhError('Warehouse name is required'); return; }
            createWarehouseMutation.mutate();
          }}
          className="space-y-4"
        >
          {whError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{whError}</div>}
          <Select
            label="Branch"
            required
            value={whBranchId}
            onChange={(e) => setWhBranchId(e.target.value)}
            options={(branchesData?.data ?? []).map((b) => ({ value: b.id, label: b.name }))}
          />
          <Input label="Warehouse Name" required value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="e.g. Main Store" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={whIsDefault} onChange={(e) => setWhIsDefault(e.target.checked)} />
            Set as default warehouse for this branch
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={whOnlineFulfillment} onChange={(e) => setWhOnlineFulfillment(e.target.checked)} />
            Use this warehouse for Online Store order fulfillment
          </label>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowWarehouse(false)}>Cancel</Button>
            <Button type="submit" loading={createWarehouseMutation.isPending}>Create Warehouse</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
