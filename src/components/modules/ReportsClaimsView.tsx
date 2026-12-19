import React, { useMemo, useState } from 'react';
import { useAdmin } from '../../context/AdminContext';
import { updateReportInFirestore } from '../../services/firestoreAdmin';
import type { ReportRecord, ReportStatus } from '../../types/admin';
import { formatDateTime, formatXOF, getFriendlyError, REPORT_STATUS_META } from '../../utils/format';
import { EmptyState, FilterTabs, PageHeader } from '../ui/DataPrimitives';

export function ReportsClaimsView() {
  const { reports, orders, hasPermission, recordAudit, notify } = useAdmin();
  const [tab, setTab] = useState<'all' | 'open' | 'disputes'>('open');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const canManage = hasPermission('reports.manage');

  const disputedOrders = useMemo(() => orders.filter((o) => o.orderStatus === 'disputed'), [orders]);
  const openCount = useMemo(() => reports.filter((r) => r.status === 'open' || r.status === 'investigating').length, [reports]);

  const filteredReports = useMemo(() => {
    if (tab === 'open') return reports.filter((r) => r.status === 'open' || r.status === 'investigating');
    return reports;
  }, [reports, tab]);

  const handleUpdate = async (rep: ReportRecord, status: ReportStatus) => {
    if (!canManage) return;
    setBusyId(rep.id);
    const note = notes[rep.id] ?? rep.adminNote ?? '';
    try {
      await updateReportInFirestore(rep.id, status, note);
      await recordAudit({
        action: 'report.updated',
        module: 'reports',
        targetType: 'report',
        targetId: rep.id,
        summary: `Signalement ${rep.targetType}/${rep.targetId} mis à jour : ${status}`,
        severity: 'warning',
      });
      notify(`Réclamation marquée « ${REPORT_STATUS_META[status].label} ».`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des réclamations"
        subtitle="Traitement des signalements utilisateurs et suivi des commandes en litige."
        actions={
          <FilterTabs<'open' | 'all' | 'disputes'>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'open', label: 'Ouverts', count: openCount },
              { value: 'all', label: 'Tous', count: reports.length },
              { value: 'disputes', label: 'Commandes en litige', count: disputedOrders.length },
            ]}
          />
        }
      />

      {tab === 'disputes' ? (
        disputedOrders.length === 0 ? (
          <EmptyState title="Aucun litige commande" description="Aucune commande n’est actuellement au statut « Réclamation »." />
        ) : (
          <div className="space-y-4">
            {disputedOrders.map((o) => (
              <div key={o.id} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Commande <span className="font-mono">#{o.id.slice(-7)}</span> · {o.shopName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Client : {o.buyerName} · {o.buyerPhone} · {formatDateTime(o.updatedAt)}
                    </div>
                  </div>
                  <span className="text-sm font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                    {formatXOF(o.totalAmount)}
                  </span>
                </div>
                <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
                  {o.disputeReason || 'Aucun motif détaillé saisi par l’acheteur.'}
                </p>
              </div>
            ))}
          </div>
        )
      ) : filteredReports.length === 0 ? (
        <EmptyState title="Aucune réclamation" description="La file de modération est à jour." />
      ) : (
        <div className="space-y-4">
          {filteredReports.map((rep) => {
            const st = REPORT_STATUS_META[rep.status];
            return (
              <div key={rep.id} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Cible : <span className="font-mono text-slate-900 dark:text-slate-100">{rep.targetType} / {rep.targetId}</span>
                      {' · '}
                      {formatDateTime(rep.createdAt)}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">{rep.reason}</p>
                  </div>
                  <span className={`text-xs font-medium whitespace-nowrap ${st.tone}`}>{st.label}</span>
                </div>

                <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    disabled={!canManage}
                    value={notes[rep.id] ?? rep.adminNote ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))}
                    placeholder="Ajouter une note de résolution interne…"
                    className="flex-1 h-9 px-3 text-xs bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  {canManage && (
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {(['investigating', 'resolved', 'dismissed'] as ReportStatus[]).map((target) => (
                        <button
                          key={target}
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => handleUpdate(rep, target)}
                          className={`h-9 px-3 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                            target === 'resolved'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {REPORT_STATUS_META[target].label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
