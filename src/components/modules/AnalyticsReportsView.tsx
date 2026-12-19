import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import {
  downloadCsvBlob,
  formatShortDate,
  formatXOF,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
  toJsDate,
} from '../../utils/format';
import { FilterTabs, PageHeader, StatCard } from '../ui/DataPrimitives';

type PeriodFilter = '7d' | '30d' | '90d' | 'all';

export function AnalyticsReportsView() {
  const { theme, users, shops, products, orders, payments, recordAudit, notify, hasPermission } = useAdmin();
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const canExport = hasPermission('analytics.export');

  const filteredOrders = useMemo(() => {
    if (period === 'all') return orders;
    const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
    const cutoff = Date.now() - days * 86400 * 1000;
    return orders.filter((o) => {
      const dt = toJsDate(o.createdAt);
      return dt ? dt.getTime() >= cutoff : false;
    });
  }, [orders, period]);

  const stats = useMemo(() => {
    const valid = filteredOrders.filter((o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded');
    const gmv = valid.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
    const comm = valid.reduce((s, o) => s + (Number(o.commissionAmount) || 0), 0);
    const avgOrder = valid.length > 0 ? gmv / valid.length : 0;
    const disputed = filteredOrders.filter((o) => o.orderStatus === 'disputed').length;
    const rate = filteredOrders.length > 0 ? (disputed / filteredOrders.length) * 100 : 0;
    return { gmv, comm, avgOrder, validCount: valid.length, disputeRate: rate };
  }, [filteredOrders]);

  const topShops = useMemo(() => {
    const map = new Map<string, { name: string; revenue: number; orders: number; commission: number }>();
    for (const o of filteredOrders) {
      if (o.orderStatus === 'cancelled' || o.orderStatus === 'refunded') continue;
      const cur = map.get(o.shopId) || { name: o.shopName || 'Boutique', revenue: 0, orders: 0, commission: 0 };
      cur.revenue += Number(o.totalAmount) || 0;
      cur.commission += Number(o.commissionAmount) || 0;
      cur.orders += 1;
      map.set(o.shopId, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [filteredOrders]);

  const cityData = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filteredOrders) {
      const city = (o.deliveryCity || 'Non précisée').trim();
      map.set(city, (map.get(city) || 0) + (Number(o.totalAmount) || 0));
    }
    return Array.from(map.entries())
      .map(([city, revenue]) => ({ city, revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [filteredOrders]);

  const handleExport = async (kind: 'orders' | 'payments' | 'shops' | 'users' | 'products') => {
    if (!canExport) {
      notify('Votre niveau administrateur n’autorise pas l’export CSV.', 'warning');
      return;
    }
    if (kind === 'orders') {
      downloadCsvBlob(
        'chop-connect-commandes',
        ['ID', 'Date', 'Client', 'Téléphone', 'Boutique', 'Ville', 'Paiement', 'Statut', 'Total FCFA', 'Commission FCFA'],
        filteredOrders.map((o) => [
          o.id,
          formatShortDate(o.createdAt),
          o.buyerName,
          o.buyerPhone,
          o.shopName,
          o.deliveryCity,
          PAYMENT_METHOD_LABELS[o.paymentMethod] || o.paymentMethod,
          ORDER_STATUS_META[o.orderStatus]?.label || o.orderStatus,
          o.totalAmount,
          o.commissionAmount,
        ]),
      );
    } else if (kind === 'payments') {
      downloadCsvBlob(
        'chop-connect-paiements',
        ['ID', 'Commande', 'Référence', 'Méthode', 'Montant FCFA', 'Commission FCFA', 'Devise', 'Statut', 'Date'],
        payments.map((p) => [
          p.id,
          p.orderId,
          p.providerRef,
          PAYMENT_METHOD_LABELS[p.method] || p.method,
          p.amount,
          p.commissionAmount,
          p.currency,
          PAYMENT_STATUS_META[p.status]?.label || p.status,
          formatShortDate(p.createdAt),
        ]),
      );
    } else if (kind === 'shops') {
      downloadCsvBlob(
        'chop-connect-boutiques',
        ['ID', 'Boutique', 'Catégorie', 'Ville', 'Email', 'Téléphone', 'Vérifiée', 'Active', 'Abonnés'],
        shops.map((s) => [
          s.id,
          s.name,
          s.category,
          s.city,
          s.email,
          s.phone,
          s.isVerified ? 'Oui' : 'Non',
          s.isActive ? 'Oui' : 'Non',
          s.followersCount,
        ]),
      );
    } else if (kind === 'users') {
      downloadCsvBlob(
        'chop-connect-utilisateurs',
        ['UID', 'Nom', 'Email', 'Téléphone', 'Rôle', 'Ville', 'Inscrit le'],
        users.map((u) => [u.uid, u.displayName, u.email || '', u.phone || '', u.role, u.city || '', formatShortDate(u.createdAt)]),
      );
    } else {
      downloadCsvBlob(
        'chop-connect-produits',
        ['ID', 'Titre', 'Boutique', 'Catégorie', 'Prix FCFA', 'Stock', 'Ventes', 'Statut'],
        products.map((p) => [p.id, p.title, p.shopName, p.category, p.price, p.stock, p.soldCount || 0, p.status]),
      );
    }

    await recordAudit({
      action: 'report.exported',
      module: 'analytics',
      targetType: 'csv',
      targetId: kind,
      summary: `Export CSV du jeu de données « ${kind} » (période : ${period})`,
      severity: 'info',
    });
    notify(`Export CSV « ${kind} » téléchargé.`, 'success');
  };

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des rapports"
        subtitle="Analyses commerciales par période, classement des boutiques et exports CSV sécurisés."
        actions={
          <FilterTabs<PeriodFilter>
            value={period}
            onChange={setPeriod}
            options={[
              { value: '7d', label: '7j' },
              { value: '30d', label: '30j' },
              { value: '90d', label: '90j' },
              { value: 'all', label: 'Tout' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="CA brut validé" value={formatXOF(stats.gmv)} meta={`${stats.validCount} commandes valides`} accent />
        <StatCard label="Panier moyen" value={formatXOF(stats.avgOrder)} meta="Hors commandes annulées" />
        <StatCard label="Commissions générées" value={formatXOF(stats.comm)} meta="Revenu net plateforme" />
        <StatCard label="Taux de réclamation" value={`${stats.disputeRate.toFixed(1)} %`} meta="Commandes en litige" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ventes par ville</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Répartition géographique du chiffre d’affaires (FCFA)</p>
          <div className="h-64">
            {cityData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Aucune donnée sur cette période.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="city" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(val) => [formatXOF(Number(val) || 0), 'CA']} />
                  <Bar dataKey="revenue" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Meilleures boutiques</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Classement par volume d’affaires généré</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-5 py-2.5">Boutique</th>
                  <th className="px-4 py-2.5 text-right">Cmd</th>
                  <th className="px-4 py-2.5 text-right">Commission</th>
                  <th className="px-5 py-2.5 text-right">CA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topShops.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-slate-500">Aucune vente enregistrée.</td>
                  </tr>
                ) : (
                  topShops.map((s) => (
                    <tr key={s.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{s.name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">{s.orders}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">{formatXOF(s.commission)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">{formatXOF(s.revenue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Exports section */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Exports CSV sécurisés</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
          Chaque export neutralise les formules tableur et est consigné automatiquement dans le journal d’audit.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {(
            [
              { key: 'orders', label: 'Commandes', count: filteredOrders.length },
              { key: 'payments', label: 'Paiements', count: payments.length },
              { key: 'shops', label: 'Boutiques', count: shops.length },
              { key: 'users', label: 'Utilisateurs', count: users.length },
              { key: 'products', label: 'Produits', count: products.length },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={!canExport}
              onClick={() => handleExport(item.key)}
              className="flex items-center justify-between gap-2 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-600 text-left text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <span>
                <span className="block font-semibold">{item.label}</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">{item.count} lignes</span>
              </span>
              <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
