import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Printer, RotateCcw } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { refundOrderAtomically, updateOrderInFirestore } from '../../services/firestoreAdmin';
import type { Order, OrderStatus } from '../../types/admin';
import {
  formatDateTime,
  formatXOF,
  getFriendlyError,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import {
  ConfirmModal,
  EmptyState,
  FilterTabs,
  PageHeader,
  PaginationBar,
  SearchInput,
  SlideDrawer,
  StatCard,
} from '../ui/DataPrimitives';

const PAGE_SIZE = 20;

export function OrdersView({ mode = 'orders' }: { mode?: 'orders' | 'deliveries' }) {
  const { admin, orders, users, hasPermission, recordAudit, notify } = useAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>(mode === 'deliveries' ? 'in_delivery' : 'all');
  const [selected, setSelected] = useState<Order | null>(null);
  const [refundTarget, setRefundTarget] = useState<Order | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const canWrite = mode === 'deliveries' ? hasPermission('deliveries.manage') || hasPermission('orders.write') : hasPermission('orders.write');
  const canRefund = hasPermission('payments.refund');

  const couriers = useMemo(() => users.filter((u) => u.role === 'courier'), [users]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      pending: orders.filter((o) => o.orderStatus === 'pending').length,
      preparing: orders.filter((o) => o.orderStatus === 'confirmed' || o.orderStatus === 'preparing').length,
      in_delivery: orders.filter((o) => o.orderStatus === 'in_delivery').length,
      delivered: orders.filter((o) => o.orderStatus === 'delivered').length,
      disputed: orders.filter((o) => o.orderStatus === 'disputed').length,
    }),
    [orders],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (mode === 'deliveries' && statusFilter === 'all') {
        if (!['confirmed', 'preparing', 'in_delivery', 'delivered'].includes(o.orderStatus)) return false;
      } else if (statusFilter === 'preparing') {
        if (o.orderStatus !== 'confirmed' && o.orderStatus !== 'preparing') return false;
      } else if (statusFilter !== 'all' && o.orderStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q) ||
        o.shopName.toLowerCase().includes(q) ||
        o.deliveryCity.toLowerCase().includes(q) ||
        (o.courierName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, mode]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, mode]);

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const handleStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    if (!canWrite) return;
    setBusyId(order.id);
    try {
      await updateOrderInFirestore(order.id, { orderStatus: nextStatus });
      await recordAudit({
        action: 'order.status_updated',
        module: mode,
        targetType: 'order',
        targetId: order.id,
        summary: `Commande #${order.id.slice(-7)} passée de ${order.orderStatus} à ${nextStatus}`,
        severity: nextStatus === 'cancelled' ? 'warning' : 'info',
      });
      notify(`Statut mis à jour : ${ORDER_STATUS_META[nextStatus].label}`, 'success');
      if (selected?.id === order.id) setSelected({ ...order, orderStatus: nextStatus });
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignCourier = async (order: Order, courierId: string) => {
    if (!canWrite) return;
    const courier = couriers.find((c) => c.uid === courierId);
    setBusyId(order.id);
    try {
      await updateOrderInFirestore(order.id, {
        courierId: courier ? courier.uid : '',
        courierName: courier ? courier.displayName : '',
      });
      await recordAudit({
        action: 'delivery.courier_assigned',
        module: 'deliveries',
        targetType: 'order',
        targetId: order.id,
        summary: courier
          ? `Livreur « ${courier.displayName} » assigné à la commande #${order.id.slice(-7)}`
          : `Retrait du livreur sur la commande #${order.id.slice(-7)}`,
        severity: 'info',
      });
      notify(courier ? `Livreur ${courier.displayName} assigné.` : 'Livreur retiré.', 'success');
      if (selected?.id === order.id) {
        setSelected({ ...order, courierId: courier?.uid || '', courierName: courier?.displayName || '' });
      }
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async () => {
    if (!refundTarget || !admin || !canRefund) return;
    setBusyId(refundTarget.id);
    try {
      await refundOrderAtomically(refundTarget, admin.uid);
      await recordAudit({
        action: 'order.refunded',
        module: 'orders',
        targetType: 'order',
        targetId: refundTarget.id,
        summary: `Remboursement administrateur de ${formatXOF(refundTarget.totalAmount)} pour ${refundTarget.buyerName}`,
        severity: 'critical',
      });
      notify('Remboursement effectué et client notifié.', 'success');
      if (selected?.id === refundTarget.id) {
        setSelected({ ...refundTarget, orderStatus: 'refunded', paymentStatus: 'refunded' });
      }
      setRefundTarget(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'deliveries' ? 'Gestion des livraisons' : 'Gestion des commandes'}
        subtitle={
          mode === 'deliveries'
            ? 'Assignation des livreurs, suivi des courses actives et confirmation des réceptions.'
            : 'Pilotage complet des commandes multi-boutiques, statuts, livraisons et remboursements.'
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="En attente" value={String(counts.pending)} />
        <StatCard label="Préparation / Confirmée" value={String(counts.preparing)} />
        <StatCard label="En livraison" value={String(counts.in_delivery)} accent />
        <StatCard label="Livrées · Litiges" value={`${counts.delivered} · ${counts.disputed}`} />
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par ID, client, boutique, ville ou livreur…" className="w-full lg:max-w-md" />
        <FilterTabs<'all' | OrderStatus>
          value={statusFilter}
          onChange={setStatusFilter}
          options={
            mode === 'deliveries'
              ? [
                  { value: 'all', label: 'Toutes courses' },
                  { value: 'preparing', label: 'À expédier', count: counts.preparing },
                  { value: 'in_delivery', label: 'En livraison', count: counts.in_delivery },
                  { value: 'delivered', label: 'Livrées', count: counts.delivered },
                ]
              : [
                  { value: 'all', label: 'Toutes', count: counts.all },
                  { value: 'pending', label: 'Attente', count: counts.pending },
                  { value: 'in_delivery', label: 'Livraison', count: counts.in_delivery },
                  { value: 'delivered', label: 'Livrées', count: counts.delivered },
                  { value: 'disputed', label: 'Litiges', count: counts.disputed },
                ]
          }
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Aucune commande trouvée" description="Aucune ligne ne correspond aux filtres sélectionnés." />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Commande</th>
                  <th className="px-4 py-3">Client · Ville</th>
                  <th className="px-4 py-3">Boutique</th>
                  <th className="px-4 py-3">Livreur</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginated.map((o) => {
                  const st = ORDER_STATUS_META[o.orderStatus];
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">#{o.id.slice(-7)}</div>
                        <div className="text-[11px] text-slate-400">{formatDateTime(o.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{o.buyerName}</div>
                        <div className="text-[11px] text-slate-400">{o.deliveryCity} · {o.buyerPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 truncate max-w-[150px]">{o.shopName}</td>
                      <td className="px-4 py-3">
                        {canWrite && couriers.length > 0 ? (
                          <select
                            aria-label={`Livreur pour ${o.id}`}
                            value={o.courierId || ''}
                            disabled={busyId === o.id}
                            onChange={(e) => handleAssignCourier(o, e.target.value)}
                            className="bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs max-w-[150px] cursor-pointer"
                          >
                            <option value="">Non assigné</option>
                            {couriers.map((c) => (
                              <option key={c.uid} value={c.uid}>{c.displayName}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">{o.courierName || 'Non assigné'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canWrite ? (
                          <select
                            aria-label={`Statut pour ${o.id}`}
                            value={o.orderStatus}
                            disabled={busyId === o.id}
                            onChange={(e) => handleStatusChange(o, e.target.value as OrderStatus)}
                            className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium cursor-pointer ${st.tone}`}
                          >
                            {Object.entries(ORDER_STATUS_META).map(([key, meta]) => (
                              <option key={key} value={key}>{meta.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`font-medium ${st.tone}`}>{st.label}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatXOF(o.totalAmount)}
                        <div className="text-[11px] font-sans text-slate-400">
                          {PAYMENT_METHOD_LABELS[o.paymentMethod] || o.paymentMethod}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelected(o)}
                            title="Détails"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canRefund && o.orderStatus !== 'refunded' && o.orderStatus !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => setRefundTarget(o)}
                              title="Rembourser"
                              className="p-1.5 rounded-md text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} pageSize={PAGE_SIZE} totalItems={filtered.length} onPageChange={setPage} />
        </div>
      )}

      <SlideDrawer
        open={Boolean(selected)}
        title={`Commande #${selected?.id.slice(-8) || ''}`}
        subtitle={selected ? `${selected.shopName} · ${formatDateTime(selected.createdAt)}` : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <dl className="grid grid-cols-2 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <dt className="text-slate-400">Client</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{selected.buyerName}</dd>
                <dd className="font-mono text-slate-500">{selected.buyerPhone}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Livraison</dt>
                <dd className="mt-0.5 text-slate-900 dark:text-slate-100">{selected.deliveryCity}</dd>
                <dd className="text-slate-500">{selected.deliveryAddress}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Paiement</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {PAYMENT_METHOD_LABELS[selected.paymentMethod]} · {PAYMENT_STATUS_META[selected.paymentStatus]?.label}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Statut commande</dt>
                <dd className={`mt-0.5 font-medium ${ORDER_STATUS_META[selected.orderStatus].tone}`}>
                  {ORDER_STATUS_META[selected.orderStatus].label}
                </dd>
              </div>
            </dl>

            <div>
              <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">Articles ({selected.items.length})</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {selected.items.map((item, idx) => (
                  <div key={`${item.productId}_${idx}`} className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{item.title}</div>
                      <div className="text-slate-400 font-mono">Qté {item.quantity} × {formatXOF(item.price)}</div>
                    </div>
                    <span className="font-mono tabular-nums font-medium shrink-0">
                      {formatXOF(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
              <div className="flex justify-between text-slate-500"><span>Sous-total</span><span>{formatXOF(selected.subtotal)}</span></div>
              <div className="flex justify-between text-slate-500"><span>Livraison</span><span>{formatXOF(selected.deliveryFee)}</span></div>
              <div className="flex justify-between text-slate-500"><span>Commission plateforme</span><span>{formatXOF(selected.commissionAmount)}</span></div>
              <div className="flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 pt-1">
                <span>Total</span><span>{formatXOF(selected.totalAmount)}</span>
              </div>
            </div>

            {selected.disputeReason && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300">
                <div className="font-semibold">Motif de réclamation</div>
                <p className="mt-1">{selected.disputeReason}</p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimer le bon
              </button>
              {canRefund && selected.orderStatus !== 'refunded' && selected.orderStatus !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setRefundTarget(selected)}
                  className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rembourser
                </button>
              )}
            </div>
          </div>
        )}
      </SlideDrawer>

      {selected && (
        <div className="hidden print:block fixed inset-0 z-[200] bg-white text-slate-900 p-10">
          <div className="max-w-2xl mx-auto space-y-6 text-xs">
            <div className="flex items-start justify-between border-b border-slate-300 pb-4">
              <div>
                <h1 className="text-lg font-bold tracking-tight">CHOP CONNECT — Bon de commande</h1>
                <p className="text-slate-600 font-mono">#{selected.id}</p>
              </div>
              <div className="text-right text-slate-600">
                <div>{formatDateTime(selected.createdAt)}</div>
                <div className="font-semibold text-slate-900">{selected.shopName}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <div className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Client</div>
                <div className="mt-1 font-medium text-slate-900">{selected.buyerName}</div>
                <div className="font-mono text-slate-600">{selected.buyerPhone}</div>
              </div>
              <div>
                <div className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Livraison</div>
                <div className="mt-1 text-slate-900">{selected.deliveryCity}</div>
                <div className="text-slate-600">{selected.deliveryAddress}</div>
                {selected.courierName && <div className="mt-1 text-slate-700">Livreur : {selected.courierName}</div>}
              </div>
            </div>
            <table className="w-full text-left border-t border-b border-slate-300">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="py-2">Article</th>
                  <th className="py-2 text-right">Qté</th>
                  <th className="py-2 text-right">PU</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selected.items.map((item, idx) => (
                  <tr key={`${item.productId}_${idx}`}>
                    <td className="py-2 font-medium">{item.title}</td>
                    <td className="py-2 text-right font-mono">{item.quantity}</td>
                    <td className="py-2 text-right font-mono">{formatXOF(item.price)}</td>
                    <td className="py-2 text-right font-mono font-medium">{formatXOF(item.price * item.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto max-w-xs space-y-1 font-mono tabular-nums">
              <div className="flex justify-between text-slate-600"><span>Sous-total</span><span>{formatXOF(selected.subtotal)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Livraison</span><span>{formatXOF(selected.deliveryFee)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Paiement</span><span className="font-sans">{PAYMENT_METHOD_LABELS[selected.paymentMethod]}</span></div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-300">
                <span>Total</span><span>{formatXOF(selected.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(refundTarget)}
        title="Confirmer le remboursement"
        description={`Rembourser ${formatXOF(refundTarget?.totalAmount || 0)} pour la commande #${refundTarget?.id.slice(-7) || ''} ? Le paiement et la commande passeront en statut « Remboursé » et l’acheteur sera notifié.`}
        confirmLabel="Rembourser"
        danger
        busy={Boolean(refundTarget && busyId === refundTarget.id)}
        onConfirm={handleRefund}
        onCancel={() => setRefundTarget(null)}
      />
    </div>
  );
}
