import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { settingsService, Setting } from '../../services/settings.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { useForm } from 'react-hook-form';

export function SettingsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Setting | null>(null);
  const [editVal, setEditVal] = useState('');
  const [showTax, setShowTax] = useState(false);

  const { data: settingsData, isLoading } = useQuery({ queryKey: ['settings'], queryFn: settingsService.getAll });
  const { data: taxData } = useQuery({ queryKey: ['tax-rates'], queryFn: settingsService.getTaxRates });

  const upsertMutation = useMutation({
    mutationFn: (d: { key: string; value: string }) => settingsService.upsert(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); setEditing(null); },
  });

  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<{ name: string; rate: string; isInclusive: boolean; isDefault: boolean }>();
  const createTaxMutation = useMutation({
    mutationFn: (d: { name: string; rate: string; isInclusive: boolean; isDefault: boolean }) =>
      settingsService.createTaxRate({ name: d.name, rate: parseFloat(d.rate), isInclusive: d.isInclusive, isDefault: d.isDefault }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tax-rates'] }); setShowTax(false); reset(); },
  });

  const displaySettings = (settingsData?.data ?? []).filter((s) => !s.key.startsWith('seq_'));

  return (
    <div>
      <PageHeader title="System Settings" subtitle="Configure currency, timezone, prefixes and tax rates" />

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
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(s); setEditVal(s.value); }}>Edit</Button>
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
          <Button size="sm" onClick={() => setShowTax(true)}>+ Add Tax Rate</Button>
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

      <Modal open={!!editing} title={`Edit: ${editing?.key}`} onClose={() => setEditing(null)}>
        <div className="space-y-4">
          <Input label="Value" value={editVal} onChange={(e) => setEditVal(e.target.value)} />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => upsertMutation.mutate({ key: editing!.key, value: editVal })} loading={upsertMutation.isPending}>Save</Button>
          </div>
        </div>
      </Modal>

      <Modal open={showTax} title="Add Tax Rate" onClose={() => { setShowTax(false); reset(); }}>
        <form onSubmit={handleSubmit((d) => createTaxMutation.mutate(d))} className="space-y-4">
          <Input label="Name" required {...register('name', { required: 'Required' })} placeholder="e.g. Standard VAT" />
          <Input label="Rate (decimal, e.g. 0.18 for 18%)" type="number" step="0.0001" required {...register('rate', { required: 'Required' })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isInclusive')} /> Tax-inclusive pricing</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isDefault')} /> Set as default tax rate</label>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" type="button" onClick={() => { setShowTax(false); reset(); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting}>Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
