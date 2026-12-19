import React, { useMemo, useState } from 'react';
import { useAdmin } from '../../context/AdminContext';
import { updatePaymentStatusInFirestore } from '../../services/firestoreAdmin';
import type { PaymentRecord, PaymentRecordStatus } from '../../types/admin';
import {
  formatDateTime,
  formatXOF,
  getFriendlyError,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { EmptyState, FilterTabs, PageHeader, SearchInput, StatCard } from '../ui/DataPrimitives';

export function PaymentsView() {
  const { payments, shops, hasPermission, recordAudit, notify } = useAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentRecordStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const canRefund = hasPermission('payments.refund');

  const shopMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of shops) map.set(s.id, s.name);
    return map;
  }, [shops]);

  const metrics = useMemo(() => {
    const succeeded = payments.filter((p) => p.status === 'succeeded');
    const pending = payments.filter((p) => p.status === 'pending');
    const refunded = payments.filter((p) => p.status === 'refunded');
    return {
      totalPaid: succeeded.reduce((s, p) => s + (Number(p.amount) || 0), 0),
      totalPending: pending.reduce((s, p) => s + (Number(p.amount) || 0), 0),
      totalRefunded: refunded.reduce((s, p) => s + (Number(p.amount) || 0), 0),
      totalComm: succeeded.reduce((s, p) => s + (Number(p.commissionAmount) || 0), 0),
      counts: {
        all: payments.length,
        succeeded: succeeded.length,
        pending: pending.length,
        refunded: refunded.length,
        failed: payments.filter((p) => p.status === 'failed').length,
      },
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.orderId.toLowerCase().includes(q) ||
        (p.providerRef || '').toLowerCase().includes(q) ||
        (shopMap.get(p.shopId) || '').toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter, shopMap]);

  const handleStatusUpdate = async (payment: PaymentRecord, nextStatus: PaymentRecordStatus) => {
    if (!canRefund) return;
    setBusyId(payment.id);
    try {
      await updatePaymentStatusInFirestore(payment.id, nextStatus);
      await recordAudit({
        action: 'payment.status_updated',
        module: 'payments',
        targetType: 'payment',
        targetId: payment.id,
        summary: `Transaction ${payment.providerRef} passée de ${payment.status} à ${nextStatus}`,
        severity: nextStatus === 'refunded' ? 'critical' : 'warning',
      });
      notify('Statut du paiement mis à jour.', 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des paiements"
        subtitle="Suivi des transactions Wave Business, paiements mobiles, cartes et espèces à la livraison (XOF)."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Total encaissé" value={formatXOF(metrics.totalPaid)} meta={`${metrics.counts.succeeded} transactions validées`} accent />
        <StatCard label="En attente" value={formatXOF(metrics.totalPending)} meta={`${metrics.counts.pending} transactions`} />
        <StatCard label="Remboursé" value={formatXOF(metrics.totalRefunded)} meta={`${metrics.counts.refunded} remboursements`} />
        <StatCard label="Commissions encaissées" value={formatXOF(metrics.totalComm)} meta="Revenu plateforme" />
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par référence, commande ou boutique…" className="w-full lg:max-w-md" />
        <FilterTabs<'all' | PaymentRecordStatus>
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'Tous', count: metrics.counts.all },
            { value: 'succeeded', label: 'Payés', count: metrics.counts.succeeded },
            { value: 'pending', label: 'En attente', count: metrics.counts.pending },
            { value: 'refunded', label: 'Remboursés', count: metrics.counts.refunded },
            { value: 'failed', label: 'Échoués', count: metrics.counts.failed },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Aucune transaction trouvée" description="Les paiements enregistrés dans Firestore s’afficheront ici." />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Référence</th>
                  <th className="px-4 py-3">Commande · Boutique</th>
                  <th className="px-4 py-3">Méthode</th>
                  <th className="px-4 py-3 text-right">Montant</th>
                  <th className="px-4 py-3 text-right">Commission</th>
                  <th className="px-4 py-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const st = PAYMENT_STATUS_META[p.status];
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">{p.providerRef}</div>
                        <div className="text-[11px] text-slate-400">{formatDateTime(p.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-700 dark:text-slate-300">#{p.orderId.slice(-7)}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[160px]">{shopMap.get(p.shopId) || p.shopId}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {PAYMENT_METHOD_LABELS[p.method] || p.method}
                        {p.maskedAccount && <div className="text-[11px] font-mono text-slate-400">{p.maskedAccount}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatXOF(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatXOF(p.commissionAmount)}
                      </td>
                      <td className="px-4 py-3">
                        {canRefund ? (
                          <select
                            aria-label={`Statut du paiement ${p.id}`}
                            value={p.status}
                            disabled={busyId === p.id}
                            onChange={(e) => handleStatusUpdate(p, e.target.value as PaymentRecordStatus)}
                            className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium cursor-pointer ${st.tone}`}
                          >
                            <option value="pending">En attente</option>
                            <option value="succeeded">Payé</option>
                            <option value="refunded">Remboursé</option>
                            <option value="failed">Échoué</option>
                          </select>
                        ) : (
                          <span className={`font-medium ${st.tone}`}>{st.label}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
