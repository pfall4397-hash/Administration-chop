import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import type { AdminModuleId } from '../../types/admin';
import {
  formatCompactNumber,
  formatRelativeDate,
  formatXOF,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  toJsDate,
} from '../../utils/format';
import { FilterTabs, PageHeader, SkeletonRows, StatCard } from '../ui/DataPrimitives';

type RangeKey = '7d' | '30d' | 'all';
type ChartMetric = 'ca' | 'commandes' | 'commissions';

const CHART_METRIC_META: Record<ChartMetric, { label: string; subtitle: string; color: string; isCurrency: boolean }> = {
  ca: {
    label: 'Chiffre d’affaires',
    subtitle: 'Chiffre d’affaires journalier validé (FCFA)',
    color: '#059669',
    isCurrency: true,
  },
  commandes: {
    label: 'Commandes',
    subtitle: 'Nombre de commandes valides par jour',
    color: '#0EA5E9',
    isCurrency: false,
  },
  commissions: {
    label: 'Commissions',
    subtitle: 'Commissions plateforme générées par jour (FCFA)',
    color: '#D97706',
    isCurrency: true,
  },
};

const PIE_COLORS = ['#059669', '#0EA5E9', '#D97706', '#DC2626', '#64748B'];

export function DashboardView({ onNavigate }: { onNavigate: (id: AdminModuleId) => void }) {
  const {
    theme,
    dataLoading,
    users,
    shops,
    products,
    orders,
    payments,
    reports,
    roleRequests,
    commissionRate,
  } = useAdmin();

  const [range, setRange] = useState<RangeKey>('30d');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('ca');
  const activeMetric = CHART_METRIC_META[chartMetric];

  const filteredOrders = useMemo(() => {
    if (range === 'all') return orders;
    const days = range === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400 * 1000;
    return orders.filter((o) => {
      const d = toJsDate(o.createdAt);
      return d ? d.getTime() >= cutoff : false;
    });
  }, [orders, range]);

  const metrics = useMemo(() => {
    const nonCancelled = filteredOrders.filter((o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded');
    const gmv = nonCancelled.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const commissions = nonCancelled.reduce((sum, o) => sum + (Number(o.commissionAmount) || 0), 0);
    const deliveredCount = filteredOrders.filter((o) => o.orderStatus === 'delivered').length;
    const activeShops = shops.filter((s) => s.isActive).length;
    const verifiedShops = shops.filter((s) => s.isVerified).length;
    const pendingValidations = roleRequests.filter((r) => r.status === 'pending').length;
    const openReports = reports.filter((r) => r.status === 'open' || r.status === 'investigating').length;
    const activeProducts = products.filter((p) => p.status === 'active').length;
    const merchantCount = users.filter((u) => u.role === 'merchant').length;
    const courierCount = users.filter((u) => u.role === 'courier').length;
    const paidAmount = payments
      .filter((p) => p.status === 'succeeded')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    return {
      gmv,
      commissions,
      deliveredCount,
      activeShops,
      verifiedShops,
      pendingValidations,
      openReports,
      activeProducts,
      merchantCount,
      courierCount,
      paidAmount,
    };
  }, [filteredOrders, shops, roleRequests, reports, products, users, payments]);

  const revenueSeries = useMemo(() => {
    const bucketMap = new Map<string, { label: string; sortKey: string; ca: number; commandes: number; commissions: number }>();
    const days = range === '7d' ? 7 : 14;
    if (range !== 'all') {
      for (let i = days - 1; i >= 0; i--) {
        const dt = new Date(Date.now() - i * 86400 * 1000);
        const key = dt.toISOString().slice(0, 10);
        const label = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
        bucketMap.set(key, { label, sortKey: key, ca: 0, commandes: 0, commissions: 0 });
      }
    }
    for (const ord of filteredOrders) {
      if (ord.orderStatus === 'cancelled' || ord.orderStatus === 'refunded') continue;
      const dt = toJsDate(ord.createdAt);
      if (!dt) continue;
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
      const existing = bucketMap.get(key) || { label, sortKey: key, ca: 0, commandes: 0, commissions: 0 };
      existing.ca += Number(ord.totalAmount) || 0;
      existing.commissions += Number(ord.commissionAmount) || 0;
      existing.commandes += 1;
      bucketMap.set(key, existing);
    }
    return Array.from(bucketMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(-30);
  }, [filteredOrders, range]);

  const categorySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [products]);

  const paymentMethodSeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const ord of filteredOrders) {
      const label = PAYMENT_METHOD_LABELS[ord.paymentMethod] || ord.paymentMethod;
      map.set(label, (map.get(label) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredOrders]);

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);
  const pendingRoleList = useMemo(() => roleRequests.filter((r) => r.status === 'pending').slice(0, 4), [roleRequests]);

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
  };

  if (dataLoading && users.length === 0 && orders.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Tableau de bord général" subtitle="Chargement des données en temps réel depuis CHOP CONNECT…" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
        <SkeletonRows rows={6} cols={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tableau de bord général"
        subtitle="Vue consolidée en temps réel des ventes, utilisateurs, boutiques, livraisons et alertes de CHOP CONNECT."
        actions={
          <FilterTabs<RangeKey>
            value={range}
            onChange={setRange}
            options={[
              { value: '7d', label: '7 jours' },
              { value: '30d', label: '30 jours' },
              { value: 'all', label: 'Tout' },
            ]}
          />
        }
      />

      {/* Primary KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Volume d’affaires (GMV)"
          value={formatXOF(metrics.gmv)}
          meta={`${formatCompactNumber(filteredOrders.length)} commandes · ${metrics.deliveredCount} livrées`}
          accent
        />
        <StatCard
          label="Commissions plateforme"
          value={formatXOF(metrics.commissions)}
          meta={`Taux actif : ${Math.round(commissionRate * 100)} % · Encaissé : ${formatXOF(metrics.paidAmount)}`}
        />
        <StatCard
          label="Utilisateurs inscrits"
          value={formatCompactNumber(users.length)}
          meta={`${metrics.merchantCount} commerçants · ${metrics.courierCount} livreurs`}
        />
        <StatCard
          label="Boutiques & catalogue"
          value={`${formatCompactNumber(metrics.activeShops)} / ${formatCompactNumber(shops.length)}`}
          meta={`${metrics.verifiedShops} vérifiées · ${metrics.activeProducts} produits actifs`}
        />
      </div>

      {/* Urgent operational alerts row (unboxed clean hairline strip) */}
      {(metrics.pendingValidations > 0 || metrics.openReports > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('validations')}
            className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-emerald-600/60 rounded-xl p-4 flex items-center justify-between gap-4 cursor-pointer transition-colors"
          >
            <div>
              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Validation requise</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.pendingValidations} demande{metrics.pendingValidations > 1 ? 's' : ''} de compte commerçant en attente
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-emerald-600/60 rounded-xl p-4 flex items-center justify-between gap-4 cursor-pointer transition-colors"
          >
            <div>
              <div className="text-xs font-medium text-rose-700 dark:text-rose-400">Modération</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.openReports} réclamation{metrics.openReports > 1 ? 's' : ''} ou signalement{metrics.openReports > 1 ? 's' : ''} ouvert{metrics.openReports > 1 ? 's' : ''}
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      )}

      {/* Charts grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="xl:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Évolution — {activeMetric.label}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{activeMetric.subtitle}</p>
            </div>
            <FilterTabs<ChartMetric>
              value={chartMetric}
              onChange={setChartMetric}
              options={[
                { value: 'ca', label: 'CA' },
                { value: 'commandes', label: 'Commandes' },
                { value: 'commissions', label: 'Commissions' },
              ]}
            />
          </div>
          <div className="h-72 w-full">
            {revenueSeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Aucune commande enregistrée sur cette période.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={activeMetric.color} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={activeMetric.color} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={activeMetric.isCurrency}
                    tickFormatter={(v) => (activeMetric.isCurrency && v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val) => [
                      activeMetric.isCurrency ? formatXOF(Number(val) || 0) : `${Number(val) || 0}`,
                      activeMetric.label,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={chartMetric}
                    stroke={activeMetric.color}
                    strokeWidth={2}
                    fill="url(#metricFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Modes de paiement</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Répartition des commandes</p>
          <div className="h-56 w-full">
            {paymentMethodSeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Aucune transaction disponible.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentMethodSeries} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3}>
                    {paymentMethodSeries.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 space-y-1.5">
            {paymentMethodSeries.map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                  {item.name}
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">{item.value}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Products by category & recent orders */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Produits par catégorie</h2>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Gérer
            </button>
          </div>
          <div className="h-60 w-full">
            {categorySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Aucun produit dans le catalogue.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categorySeries} layout="vertical" margin={{ left: 10, right: 12, top: 0, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(val) => [val, 'Produits']} />
                  <Bar dataKey="count" fill="#059669" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="xl:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden min-w-0">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dernières commandes</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Suivi en direct depuis Firestore</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Voir tout
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-5 py-2.5">Commande</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Boutique</th>
                  <th className="px-4 py-2.5">Statut</th>
                  <th className="px-5 py-2.5 text-right">Montant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400">
                      Aucune commande trouvée dans Firestore.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => {
                    const st = ORDER_STATUS_META[o.orderStatus] || { label: o.orderStatus, tone: 'text-slate-500' };
                    return (
                      <tr
                        key={o.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onNavigate('orders')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onNavigate('orders');
                          }
                        }}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer focus:outline-none focus:bg-emerald-50/50 dark:focus:bg-emerald-950/30 transition-colors"
                      >
                        <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          #{o.id.slice(-7)}
                          <div className="text-[11px] font-sans text-slate-400">{formatRelativeDate(o.createdAt)}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300 truncate max-w-[140px]">{o.buyerName}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400 truncate max-w-[140px]">{o.shopName}</td>
                        <td className={`px-4 py-3 font-medium whitespace-nowrap ${st.tone}`}>{st.label}</td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatXOF(o.totalAmount)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Pending validations preview */}
      {pendingRoleList.length > 0 && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Inscriptions commerçants à valider</h2>
            <button
              type="button"
              onClick={() => onNavigate('validations')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Ouvrir la file
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingRoleList.map((rr) => (
              <div key={rr.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {rr.shopName} <span className="text-slate-400 font-normal">· {rr.userName}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">{rr.motivation}</p>
                </div>
                <span className="text-xs text-amber-700 dark:text-amber-400 font-medium whitespace-nowrap">
                  {formatRelativeDate(rr.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
