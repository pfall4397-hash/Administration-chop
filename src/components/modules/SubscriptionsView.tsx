import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, PauseCircle, Save } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import {
  applyMerchantSubscriptionActionAtomically,
  saveSubscriptionPriceInFirestore,
  updateSubscriptionPaymentStatusInFirestore,
} from '../../services/firestoreAdmin';
import type { MerchantSubscription, SubscriptionPayment } from '../../types/admin';
import {
  formatDateTime,
  formatShortDate,
  formatXOF,
  getFriendlyError,
  toJsDate,
} from '../../utils/format';
import {
  EmptyState,
  FilterTabs,
  PageHeader,
  PaginationBar,
  SafeThumb,
  SearchInput,
  StatCard,
} from '../ui/DataPrimitives';

const PAGE_SIZE = 20;

type SubTab = 'subscriptions' | 'payments' | 'audit';
type SubFilter = 'all' | 'active' | 'trial' | 'pending' | 'expired' | 'suspended';

const ACTION_LABELS: Record<string, string> = {
  activate: 'Activation 30j',
  extend_30d: 'Prolongation +30j',
  suspend: 'Suspension',
  price_change: 'Changement tarif',
};

const SUB_PAYMENT_META: Record<SubscriptionPayment['status'], { label: string; tone: string }> = {
  pending: { label: 'En attente', tone: 'text-amber-700 dark:text-amber-400' },
  succeeded: { label: 'Payé', tone: 'text-emerald-700 dark:text-emerald-400' },
  failed: { label: 'Échoué', tone: 'text-rose-700 dark:text-rose-400' },
  cancelled: { label: 'Annulé', tone: 'text-slate-500' },
};

function getSubDisplay(sub: MerchantSubscription | null): { key: SubFilter; label: string; tone: string; expiry: unknown } {
  if (!sub) return { key: 'pending', label: 'Aucun plan', tone: 'text-slate-500', expiry: null };
  if (sub.status === 'suspended') return { key: 'suspended', label: 'Suspendu', tone: 'text-rose-700 dark:text-rose-400', expiry: sub.expiresAt };
  const expMs = toJsDate(sub.expiresAt)?.getTime() || 0;
  const trialEndMs = toJsDate(sub.trialEndAt)?.getTime() || 0;
  if (sub.status === 'active') {
    if (expMs > 0 && expMs < Date.now()) {
      return { key: 'expired', label: 'Expiré', tone: 'text-rose-700 dark:text-rose-400', expiry: sub.expiresAt };
    }
    return { key: 'active', label: 'Actif', tone: 'text-emerald-700 dark:text-emerald-400', expiry: sub.expiresAt };
  }
  if (sub.trialStatus === 'active' && trialEndMs > Date.now()) {
    return { key: 'trial', label: 'Essai 7j actif', tone: 'text-sky-700 dark:text-sky-400', expiry: sub.trialEndAt };
  }
  if (sub.status === 'expired' || sub.trialStatus === 'expired') {
    return { key: 'expired', label: 'Expiré', tone: 'text-rose-700 dark:text-rose-400', expiry: sub.expiresAt || sub.trialEndAt };
  }
  return { key: 'pending', label: 'En attente', tone: 'text-amber-700 dark:text-amber-400', expiry: sub.nextPaymentAt || sub.trialEndAt };
}

export function SubscriptionsView() {
  const {
    admin,
    users,
    shops,
    merchantSubscriptions,
    subscriptionPayments,
    subscriptionAuditLogs,
    subscriptionAmountXof,
    commissionRate,
    hasPermission,
    recordAudit,
    notify,
  } = useAdmin();

  const [tab, setTab] = useState<SubTab>('subscriptions');
  const [filter, setFilter] = useState<SubFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState<string>(String(subscriptionAmountXof));
  const [savingPrice, setSavingPrice] = useState(false);

  const canManage = hasPermission('commissions.manage') || hasPermission('settings.manage');

  useEffect(() => {
    setPriceDraft(String(subscriptionAmountXof));
  }, [subscriptionAmountXof]);

  useEffect(() => {
    setPage(1);
  }, [tab, filter, search]);

  const userById = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const shopsByOwner = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of shops) {
      const list = map.get(s.ownerId) || [];
      list.push(s.name);
      map.set(s.ownerId, list);
    }
    return map;
  }, [shops]);

  const merchantRows = useMemo(() => {
    const subByMerchant = new Map(merchantSubscriptions.map((s) => [s.merchantId, s]));
    const merchantIds = new Set<string>();
    for (const u of users) {
      if (u.role === 'merchant') merchantIds.add(u.uid);
    }
    for (const s of merchantSubscriptions) {
      merchantIds.add(s.merchantId);
    }

    return Array.from(merchantIds).map((merchantId) => {
      const user = userById.get(merchantId) || null;
      const sub = subByMerchant.get(merchantId) || null;
      const display = getSubDisplay(sub);
      return {
        merchantId,
        name: user?.displayName || user?.email || merchantId.slice(0, 10),
        email: user?.email || '',
        phone: user?.phone || '',
        photoUrl: user?.photoUrl,
        shopNames: shopsByOwner.get(merchantId) || [],
        sub,
        display,
      };
    });
  }, [users, merchantSubscriptions, userById, shopsByOwner]);

  const stats = useMemo(() => {
    const active = merchantRows.filter((r) => r.display.key === 'active').length;
    const trial = merchantRows.filter((r) => r.display.key === 'trial').length;
    const pendingOrExpired = merchantRows.filter((r) => r.display.key === 'pending' || r.display.key === 'expired').length;
    const suspended = merchantRows.filter((r) => r.display.key === 'suspended').length;
    const revenue = subscriptionPayments
      .filter((p) => p.status === 'succeeded')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    return { active, trial, pendingOrExpired, suspended, revenue };
  }, [merchantRows, subscriptionPayments]);

  const filteredMerchants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return merchantRows.filter((r) => {
      if (filter !== 'all' && r.display.key !== filter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.merchantId.toLowerCase().includes(q) ||
        r.shopNames.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [merchantRows, filter, search]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptionPayments.filter((p) => {
      if (!q) return true;
      const name = (userById.get(p.merchantId)?.displayName || '').toLowerCase();
      return (
        p.id.toLowerCase().includes(q) ||
        p.clientReference.toLowerCase().includes(q) ||
        p.merchantId.toLowerCase().includes(q) ||
        name.includes(q)
      );
    });
  }, [subscriptionPayments, search, userById]);

  const paginatedMerchants = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredMerchants.slice(start, start + PAGE_SIZE);
  }, [filteredMerchants, page]);

  const paginatedPayments = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredPayments.slice(start, start + PAGE_SIZE);
  }, [filteredPayments, page]);

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !admin) return;
    const numeric = Math.round(Number(priceDraft));
    if (!Number.isFinite(numeric) || numeric < 100 || numeric > 1000000) {
      notify('Le tarif mensuel doit être compris entre 100 et 1 000 000 FCFA.', 'warning');
      return;
    }
    setSavingPrice(true);
    try {
      await saveSubscriptionPriceInFirestore({
        amountXof: numeric,
        previousPriceXof: subscriptionAmountXof,
        commissionRate,
        adminUid: admin.uid,
        adminEmail: admin.email,
      });
      await recordAudit({
        action: 'subscription.price_changed',
        module: 'subscriptions',
        targetType: 'platformSettings',
        targetId: 'global',
        summary: `Tarif abonnement commerçant modifié de ${formatXOF(subscriptionAmountXof)} à ${formatXOF(numeric)}`,
        severity: 'warning',
      });
      notify(`Nouveau tarif appliqué : ${formatXOF(numeric)} / 30 jours`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setSavingPrice(false);
    }
  };

  const handleSubAction = async (
    merchantId: string,
    merchantName: string,
    existing: MerchantSubscription | null,
    action: 'activate' | 'extend_30d' | 'suspend',
  ) => {
    if (!canManage || !admin) return;
    setBusyId(merchantId);
    try {
      await applyMerchantSubscriptionActionAtomically({
        merchantId,
        existing,
        action,
        amountXof: subscriptionAmountXof,
        adminUid: admin.uid,
        adminEmail: admin.email,
      });
      await recordAudit({
        action: `subscription.${action}`,
        module: 'subscriptions',
        targetType: 'merchantSubscription',
        targetId: merchantId,
        summary: `${ACTION_LABELS[action]} pour ${merchantName}`,
        severity: action === 'suspend' ? 'warning' : 'info',
      });
      notify(`${ACTION_LABELS[action]} effectuée pour ${merchantName}.`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePaymentStatus = async (payment: SubscriptionPayment, status: SubscriptionPayment['status']) => {
    if (!canManage || payment.status === status) return;
    setBusyId(payment.id);
    try {
      await updateSubscriptionPaymentStatusInFirestore(payment.id, status);
      await recordAudit({
        action: 'subscription_payment.status_changed',
        module: 'subscriptions',
        targetType: 'subscriptionPayment',
        targetId: payment.id,
        summary: `Paiement Wave #${payment.id.slice(-7)} passé à ${status}`,
        severity: 'info',
      });
      notify(`Paiement mis à jour : ${SUB_PAYMENT_META[status].label}`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Abonnements commerçants"
        subtitle="Suivi des forfaits mensuels Wave Business, essais gratuits de 7 jours et journal d’audit des abonnements."
        actions={
          <FilterTabs<SubTab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'subscriptions', label: 'Abonnements', count: merchantRows.length },
              { value: 'payments', label: 'Paiements Wave', count: subscriptionPayments.length },
              { value: 'audit', label: 'Journal', count: subscriptionAuditLogs.length },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Abonnements actifs" value={String(stats.active)} accent />
        <StatCard label="Essais 7j actifs" value={String(stats.trial)} />
        <StatCard label="Expirés · Attente" value={String(stats.pendingOrExpired)} />
        <StatCard label="Encaissé Wave" value={formatXOF(stats.revenue)} meta={`Tarif : ${formatXOF(subscriptionAmountXof)} / 30j`} />
      </div>

      {/* Subscription price config bar */}
      <form
        onSubmit={handleSavePrice}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Tarif mensuel commerçant (Wave Business)</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Synchronisé sur <span className="font-mono">platformSettings/global</span> (100 à 1 000 000 FCFA / 30 jours)
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="number"
            min={100}
            max={1000000}
            disabled={!canManage}
            value={priceDraft}
            onChange={(e) => setPriceDraft(e.target.value)}
            aria-label="Tarif mensuel FCFA"
            className="h-9 w-36 px-3 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!canManage || savingPrice}
            className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {savingPrice ? 'Enregistrement…' : 'Appliquer'}
          </button>
        </div>
      </form>

      {tab === 'subscriptions' && (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Rechercher un commerçant, une boutique ou un UID…"
              className="w-full lg:max-w-md"
            />
            <FilterTabs<SubFilter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Tous', count: merchantRows.length },
                { value: 'active', label: 'Actifs', count: stats.active },
                { value: 'trial', label: 'Essai 7j', count: stats.trial },
                { value: 'pending', label: 'Attente' },
                { value: 'expired', label: 'Expirés' },
                { value: 'suspended', label: 'Suspendus', count: stats.suspended },
              ]}
            />
          </div>

          {filteredMerchants.length === 0 ? (
            <EmptyState
              title="Aucun abonnement trouvé"
              description="Aucun commerçant ne correspond aux filtres sélectionnés."
            />
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                    <tr>
                      <th className="px-4 py-3">Commerçant · Boutiques</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3">Essai 7j</th>
                      <th className="px-4 py-3">Échéance</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedMerchants.map((r) => (
                      <tr key={r.merchantId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <SafeThumb src={r.photoUrl} alt={r.name} size="sm" shape="circle" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{r.name}</div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {r.shopNames.length > 0 ? r.shopNames.join(', ') : r.email || r.merchantId.slice(0, 10)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={`px-4 py-3 font-medium whitespace-nowrap ${r.display.tone}`}>
                          {r.display.label}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {r.sub?.hasUsedTrial ? 'Utilisé' : 'Non utilisé'}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {r.display.expiry ? formatShortDate(r.display.expiry) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canManage && (
                            <div className="inline-flex items-center gap-1.5">
                              {r.display.key !== 'active' ? (
                                <button
                                  type="button"
                                  disabled={busyId === r.merchantId}
                                  onClick={() => handleSubAction(r.merchantId, r.name, r.sub, 'activate')}
                                  className="px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Activer 30j
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyId === r.merchantId}
                                  onClick={() => handleSubAction(r.merchantId, r.name, r.sub, 'extend_30d')}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                  +30j
                                </button>
                              )}
                              {r.display.key !== 'suspended' && (
                                <button
                                  type="button"
                                  disabled={busyId === r.merchantId}
                                  onClick={() => handleSubAction(r.merchantId, r.name, r.sub, 'suspend')}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  Suspendre
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar page={page} pageSize={PAGE_SIZE} totalItems={filteredMerchants.length} onPageChange={setPage} />
            </div>
          )}
        </>
      )}

      {tab === 'payments' && (
        <>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Rechercher par référence Wave, ID ou commerçant…"
            className="w-full max-w-md"
          />
          {filteredPayments.length === 0 ? (
            <EmptyState
              title="Aucun paiement d’abonnement"
              description="Les paiements Wave Business enregistrés dans subscriptionPayments apparaîtront ici."
            />
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                    <tr>
                      <th className="px-4 py-3">Référence</th>
                      <th className="px-4 py-3">Commerçant</th>
                      <th className="px-4 py-3 text-right">Montant</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedPayments.map((p) => {
                      const meta = SUB_PAYMENT_META[p.status] || { label: p.status, tone: 'text-slate-500' };
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {p.clientReference}
                            {p.transactionId && <div className="text-[11px] text-slate-400">{p.transactionId}</div>}
                          </td>
                          <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                            {userById.get(p.merchantId)?.displayName || p.merchantId.slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatXOF(p.amount)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {canManage ? (
                              <select
                                aria-label={`Statut du paiement ${p.id}`}
                                value={p.status}
                                disabled={busyId === p.id}
                                onChange={(e) => handlePaymentStatus(p, e.target.value as SubscriptionPayment['status'])}
                                className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium cursor-pointer disabled:opacity-50 ${meta.tone}`}
                              >
                                <option value="pending">En attente</option>
                                <option value="succeeded">Payé</option>
                                <option value="failed">Échoué</option>
                                <option value="cancelled">Annulé</option>
                              </select>
                            ) : (
                              <span className={`font-medium ${meta.tone}`}>{meta.label}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatDateTime(p.paidAt || p.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar page={page} pageSize={PAGE_SIZE} totalItems={filteredPayments.length} onPageChange={setPage} />
            </div>
          )}
        </>
      )}

      {tab === 'audit' && (
        subscriptionAuditLogs.length === 0 ? (
          <EmptyState
            title="Aucune opération enregistrée"
            description="Toutes les activations, prolongations, suspensions et modifications tarifaires apparaîtront ici."
          />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Cible</th>
                    <th className="px-4 py-3">Administrateur</th>
                    <th className="px-4 py-3">Détail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {subscriptionAuditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                        {log.merchantId === 'global' ? 'Tarif global' : userById.get(log.merchantId)?.displayName || log.merchantId.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{log.adminEmail || log.adminId.slice(0, 8)}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{log.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}
