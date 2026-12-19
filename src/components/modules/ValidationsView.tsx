import React, { useMemo, useState } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { reviewRoleRequestAtomically, updateShopInFirestore } from '../../services/firestoreAdmin';
import type { RoleChangeRequest, Shop } from '../../types/admin';
import { formatRelativeDate, getFriendlyError, ROLE_REQUEST_STATUS_META } from '../../utils/format';
import { EmptyState, FilterTabs, PageHeader, SafeThumb } from '../ui/DataPrimitives';

export function ValidationsView() {
  const { admin, roleRequests, shops, hasPermission, recordAudit, notify } = useAdmin();
  const [tab, setTab] = useState<'pending' | 'processed' | 'shops'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const canValidate = hasPermission('roles.validate');
  const canVerifyShops = hasPermission('shops.write');

  const pendingRequests = useMemo(() => roleRequests.filter((r) => r.status === 'pending'), [roleRequests]);
  const processedRequests = useMemo(() => roleRequests.filter((r) => r.status !== 'pending'), [roleRequests]);
  const unverifiedShops = useMemo(() => shops.filter((s) => !s.isVerified), [shops]);

  const handleDecision = async (req: RoleChangeRequest, decision: 'approved' | 'rejected') => {
    if (!admin || !canValidate) {
      notify('Permission insuffisante pour valider les inscriptions.', 'warning');
      return;
    }
    setBusyId(req.id);
    const note = notes[req.id] || '';
    try {
      await reviewRoleRequestAtomically(req, decision, note, admin.uid);
      await recordAudit({
        action: decision === 'approved' ? 'role_request.approved' : 'role_request.rejected',
        module: 'validations',
        targetType: 'roleRequest',
        targetId: req.id,
        summary: `Demande commerçant « ${req.shopName} » (${req.userName}) ${decision === 'approved' ? 'approuvée' : 'refusée'}`,
        severity: decision === 'approved' ? 'warning' : 'info',
      });
      notify(
        decision === 'approved' ? 'Compte promu Commerçant et notification envoyée.' : 'Demande refusée et utilisateur notifié.',
        decision === 'approved' ? 'success' : 'info',
      );
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyShop = async (shop: Shop) => {
    if (!canVerifyShops) return;
    setBusyId(shop.id);
    try {
      await updateShopInFirestore(shop.id, { isVerified: true });
      await recordAudit({
        action: 'shop.verified',
        module: 'validations',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Boutique « ${shop.name} » vérifiée`,
        severity: 'info',
      });
      notify(`Boutique « ${shop.name} » vérifiée.`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Validation des inscriptions"
        subtitle="Examinez les demandes Client → Commerçant et certifiez les nouvelles boutiques."
        actions={
          <FilterTabs<'pending' | 'processed' | 'shops'>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'pending', label: 'En attente', count: pendingRequests.length },
              { value: 'processed', label: 'Historique', count: processedRequests.length },
              { value: 'shops', label: 'Boutiques non vérifiées', count: unverifiedShops.length },
            ]}
          />
        }
      />

      {tab === 'pending' && (
        pendingRequests.length === 0 ? (
          <EmptyState
            title="Aucune demande en attente"
            description="Toutes les demandes de passage au statut commerçant ont été traitées."
          />
        ) : (
          <div className="space-y-4">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{req.shopName}</h3>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {req.userName} · {req.userEmail || req.userId} · {formatRelativeDate(req.createdAt)}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">En attente</span>
                </div>

                <p className="mt-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{req.motivation}</p>

                <div className="mt-4 flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={notes[req.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder="Note administrateur (optionnelle, visible en cas de refus)…"
                    className="flex-1 h-9 px-3 text-xs bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-emerald-600 focus:outline-none"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!canValidate || busyId === req.id}
                      onClick={() => handleDecision(req, 'rejected')}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Refuser
                    </button>
                    <button
                      type="button"
                      disabled={!canValidate || busyId === req.id}
                      onClick={() => handleDecision(req, 'approved')}
                      className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approuver
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'processed' && (
        processedRequests.length === 0 ? (
          <EmptyState title="Aucun historique" description="Les décisions rendues sur les inscriptions apparaîtront ici." />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                  <tr>
                    <th className="px-4 py-3">Boutique demandée</th>
                    <th className="px-4 py-3">Demandeur</th>
                    <th className="px-4 py-3">Décision</th>
                    <th className="px-4 py-3">Note</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {processedRequests.map((req) => {
                    const meta = ROLE_REQUEST_STATUS_META[req.status];
                    return (
                      <tr key={req.id}>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{req.shopName}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{req.userName}</td>
                        <td className={`px-4 py-3 font-medium ${meta.tone}`}>{meta.label}</td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">{req.adminNote || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatRelativeDate(req.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === 'shops' && (
        unverifiedShops.length === 0 ? (
          <EmptyState title="Toutes les boutiques sont vérifiées" description="Aucune boutique en attente de certification." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {unverifiedShops.map((shop) => (
              <div
                key={shop.id}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <SafeThumb src={shop.logoUrl} alt={shop.name} size="lg" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{shop.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {shop.category} · {shop.city}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canVerifyShops || busyId === shop.id}
                  onClick={() => handleVerifyShop(shop)}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Vérifier
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
