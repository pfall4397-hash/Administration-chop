import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { saveCommissionRateInFirestore } from '../../services/firestoreAdmin';
import { downloadCsvBlob, formatXOF, getFriendlyError } from '../../utils/format';
import { PageHeader, StatCard } from '../ui/DataPrimitives';

export function CommissionsView() {
  const { theme, admin, commissionRate, orders, hasPermission, recordAudit, notify } = useAdmin();
  const [rateInput, setRateInput] = useState(String(Math.round(commissionRate * 100)));
  const [saving, setSaving] = useState(false);

  const canManage = hasPermission('commissions.manage');

  useEffect(() => {
    setRateInput(String(Math.round(commissionRate * 100)));
  }, [commissionRate]);

  const byShop = useMemo(() => {
    const map = new Map<string, { name: string; gmv: number; commission: number; netMerchant: number; orders: number }>();
    for (const o of orders) {
      if (o.orderStatus === 'cancelled' || o.orderStatus === 'refunded') continue;
      const cur = map.get(o.shopId) || { name: o.shopName || 'Boutique', gmv: 0, commission: 0, netMerchant: 0, orders: 0 };
      const total = Number(o.totalAmount) || 0;
      const comm = Number(o.commissionAmount) || 0;
      cur.gmv += total;
      cur.commission += comm;
      cur.netMerchant += Math.max(0, total - comm);
      cur.orders += 1;
      map.set(o.shopId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.commission - a.commission);
  }, [orders]);

  const totals = useMemo(() => {
    return byShop.reduce(
      (acc, row) => ({
        gmv: acc.gmv + row.gmv,
        commission: acc.commission + row.commission,
        netMerchant: acc.netMerchant + row.netMerchant,
      }),
      { gmv: 0, commission: 0, netMerchant: 0 },
    );
  }, [byShop]);

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !canManage) return;
    const num = Number(rateInput);
    if (!Number.isFinite(num) || num < 0 || num > 30) {
      notify('Le taux doit être compris entre 0 % et 30 % (limite des règles Firestore).', 'warning');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveCommissionRateInFirestore(num / 100, admin.uid);
      await recordAudit({
        action: 'commission.rate_updated',
        module: 'commissions',
        targetType: 'platformSettings',
        targetId: 'global',
        summary: `Taux de commission global fixé à ${Math.round(saved * 100)} %`,
        severity: 'critical',
      });
      notify(`Taux de commission enregistré (${Math.round(saved * 100)} %).`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadCsvBlob(
      'chop-connect-commissions',
      ['Boutique', 'Commandes', 'GMV FCFA', 'Commission FCFA', 'Net commerçant FCFA'],
      byShop.map((r) => [r.name, r.orders, r.gmv, r.commission, r.netMerchant]),
    );
    notify('Rapport de commissions exporté.', 'success');
  };

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des commissions"
        subtitle="Configurez le taux global synchronisé avec platformSettings/global et suivez les reversements commerçants."
        actions={
          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter CSV
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Taux global actif" value={`${Math.round(commissionRate * 100)} %`} meta="Plafond Firestore : 30 %" accent />
        <StatCard label="Commissions totales" value={formatXOF(totals.commission)} meta="Commandes non annulées" />
        <StatCard label="Volume brut traité" value={formatXOF(totals.gmv)} meta={`${byShop.length} boutiques actives`} />
        <StatCard label="Part nette commerçants" value={formatXOF(totals.netMerchant)} meta="À reverser / reversé" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <form onSubmit={handleSaveRate} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Taux de commission global</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Appliqué immédiatement dans CHOP CONNECT pour toute nouvelle commande.
            </p>
          </div>
          <div>
            <label htmlFor="comm-rate" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Pourcentage (0 à 30 %)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="comm-rate"
                type="number"
                min={0}
                max={30}
                step={0.5}
                disabled={!canManage}
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                className="flex-1 h-10 px-3 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-emerald-600 focus:outline-none disabled:opacity-60"
              />
              <span className="text-sm font-mono text-slate-500">%</span>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canManage || saving}
            className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer le taux'}
          </button>
          {!canManage && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              Modification réservée aux niveaux Super Admin et Admin Finance.
            </p>
          )}
        </form>

        <section className="xl:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">Commissions par boutique</h2>
          <div className="h-60">
            {byShop.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Aucune commission enregistrée.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byShop.slice(0, 8)}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
                      borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [formatXOF(Number(val) || 0), 'Commission']}
                  />
                  <Bar dataKey="commission" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {byShop.length > 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-5 py-3">Boutique</th>
                  <th className="px-4 py-3 text-right">Commandes</th>
                  <th className="px-4 py-3 text-right">GMV</th>
                  <th className="px-4 py-3 text-right">Commission</th>
                  <th className="px-5 py-3 text-right">Net commerçant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {byShop.map((r) => (
                  <tr key={r.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.orders}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatXOF(r.gmv)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                      {formatXOF(r.commission)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{formatXOF(r.netMerchant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
