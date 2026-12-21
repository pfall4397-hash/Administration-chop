import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Eye, Package, Trash2 } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import {
  deleteUserProfileInFirestore,
  updateProductInFirestore,
  updateUserRoleInFirestore,
} from '../../services/firestoreAdmin';
import type { Product, Shop, UserProfile, UserRole } from '../../types/admin';
import {
  downloadCsvBlob,
  formatShortDate,
  formatXOF,
  getFriendlyError,
  ROLE_META,
} from '../../utils/format';
import {
  ConfirmModal,
  EmptyState,
  FilterTabs,
  PageHeader,
  PaginationBar,
  SafeThumb,
  SearchInput,
  SlideDrawer,
  StatCard,
} from '../ui/DataPrimitives';

const PAGE_SIZE = 20;

export function UsersModule({ mode = 'all' }: { mode?: 'all' | 'client' | 'merchant' | 'courier' }) {
  const { users, shops, orders, products, hasPermission, recordAudit, notify } = useAdmin();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>(mode === 'all' ? 'all' : mode);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [expandedMerchantId, setExpandedMerchantId] = useState<string | null>(null);
  const [drawerProductSearch, setDrawerProductSearch] = useState('');
  const [drawerShopFilter, setDrawerShopFilter] = useState<string>('all');

  const canWrite = hasPermission('users.write');
  const canWriteProducts = hasPermission('products.write');
  const canSuper = hasPermission('admins.manage');
  const canExport = hasPermission('analytics.export');

  const effectiveRoleFilter: 'all' | UserRole = mode === 'all' ? roleFilter : mode;

  const userStats = useMemo(() => {
    const orderByBuyer = new Map<string, { count: number; total: number }>();
    const deliveriesByCourier = new Map<string, { active: number; done: number }>();
    const shopsByOwner = new Map<string, Shop[]>();
    const ownerByShopId = new Map<string, string>();
    const productsByOwner = new Map<string, Product[]>();
    const seenProductByOwner = new Map<string, Set<string>>();

    for (const o of orders) {
      if (o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded') {
        const cur = orderByBuyer.get(o.buyerId) || { count: 0, total: 0 };
        cur.count += 1;
        cur.total += Number(o.totalAmount) || 0;
        orderByBuyer.set(o.buyerId, cur);
      }
      if (o.courierId) {
        const cur = deliveriesByCourier.get(o.courierId) || { active: 0, done: 0 };
        if (o.orderStatus === 'delivered') cur.done += 1;
        else if (o.orderStatus === 'in_delivery' || o.orderStatus === 'preparing' || o.orderStatus === 'confirmed') cur.active += 1;
        deliveriesByCourier.set(o.courierId, cur);
      }
    }

    for (const s of shops) {
      const list = shopsByOwner.get(s.ownerId) || [];
      list.push(s);
      shopsByOwner.set(s.ownerId, list);
      ownerByShopId.set(s.id, s.ownerId);
    }

    for (const p of products) {
      const resolvedOwner = p.ownerId || ownerByShopId.get(p.shopId) || '';
      const owners = new Set<string>();
      if (resolvedOwner) owners.add(resolvedOwner);
      const shopOwner = ownerByShopId.get(p.shopId);
      if (shopOwner) owners.add(shopOwner);
      for (const ownerId of owners) {
        let seen = seenProductByOwner.get(ownerId);
        if (!seen) {
          seen = new Set<string>();
          seenProductByOwner.set(ownerId, seen);
        }
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const list = productsByOwner.get(ownerId) || [];
        list.push(p);
        productsByOwner.set(ownerId, list);
      }
    }

    return { orderByBuyer, deliveriesByCourier, shopsByOwner, productsByOwner };
  }, [orders, shops, products]);

  const merchantSummary = useMemo(() => {
    const activeProducts = products.filter((p) => p.status === 'active').length;
    return {
      totalShops: shops.length,
      totalProducts: products.length,
      activeProducts,
    };
  }, [shops, products]);

  const counts = useMemo(
    () => ({
      all: users.length,
      client: users.filter((u) => u.role === 'client').length,
      merchant: users.filter((u) => u.role === 'merchant').length,
      courier: users.filter((u) => u.role === 'courier').length,
      admin: users.filter((u) => u.role === 'admin').length,
    }),
    [users],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (effectiveRoleFilter !== 'all' && u.role !== effectiveRoleFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.city || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, effectiveRoleFilter, search]);

  useEffect(() => {
    setPage(1);
    setExpandedMerchantId(null);
  }, [search, roleFilter, mode]);

  useEffect(() => {
    setDrawerProductSearch('');
    setDrawerShopFilter('all');
  }, [selectedUser?.uid]);

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const selectedUserShops = useMemo(
    () => (selectedUser ? userStats.shopsByOwner.get(selectedUser.uid) || [] : []),
    [selectedUser, userStats],
  );

  const selectedUserProducts = useMemo(() => {
    if (!selectedUser) return [];
    const list = userStats.productsByOwner.get(selectedUser.uid) || [];
    const q = drawerProductSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (drawerShopFilter !== 'all' && p.shopId !== drawerShopFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q)
      );
    });
  }, [selectedUser, userStats, drawerProductSearch, drawerShopFilter]);

  const handleQuickProductStatus = async (product: Product, nextStatus: Product['status']) => {
    if (!canWriteProducts || product.status === nextStatus) return;
    setBusyId(product.id);
    try {
      await updateProductInFirestore(product.id, { status: nextStatus });
      await recordAudit({
        action: 'product.status_changed',
        module: 'products',
        targetType: 'product',
        targetId: product.id,
        summary: `Statut du produit « ${product.title} » (${product.shopName}) changé de ${product.status} à ${nextStatus}`,
        severity: nextStatus === 'archived' ? 'warning' : 'info',
      });
      notify(
        `Statut mis à jour : ${nextStatus === 'active' ? 'Actif' : nextStatus === 'out_of_stock' ? 'Rupture' : 'Archivé'}`,
        'success',
      );
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const titleMap = {
    all: { title: 'Gestion des utilisateurs', subtitle: 'Annuaire complet des comptes clients, commerçants, livreurs et administrateurs.' },
    client: { title: 'Gestion des clients', subtitle: 'Suivi des acheteurs, volumes d’achats et historique des commandes.' },
    merchant: { title: 'Gestion des commerçants', subtitle: 'Vendeurs inscrits sur la plateforme et boutiques rattachées.' },
    courier: { title: 'Gestion des livreurs', subtitle: 'Équipe de livraison, tournées actives et livraisons terminées.' },
  };

  const handleRoleChange = async (user: UserProfile, nextRole: UserRole) => {
    if (!canWrite) {
      notify('Permission insuffisante pour modifier les rôles.', 'warning');
      return;
    }
    if (nextRole === 'admin' && !canSuper) {
      notify('Seul un Super Admin peut attribuer le rôle administrateur.', 'error');
      return;
    }
    setBusyId(user.uid);
    try {
      await updateUserRoleInFirestore(user.uid, nextRole);
      await recordAudit({
        action: 'user.role_changed',
        module: mode === 'all' ? 'users' : mode,
        targetType: 'user',
        targetId: user.uid,
        summary: `Rôle de ${user.displayName} (${user.email || user.uid}) changé de ${user.role} vers ${nextRole}`,
        severity: nextRole === 'admin' ? 'critical' : 'warning',
      });
      notify(`Rôle mis à jour : ${ROLE_META[nextRole].label}`, 'success');
      if (selectedUser?.uid === user.uid) {
        setSelectedUser({ ...user, role: nextRole });
      }
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canWrite) return;
    setBusyId(deleteTarget.uid);
    try {
      await deleteUserProfileInFirestore(deleteTarget.uid);
      await recordAudit({
        action: 'user.deleted',
        module: mode === 'all' ? 'users' : mode,
        targetType: 'user',
        targetId: deleteTarget.uid,
        summary: `Suppression du profil Firestore de ${deleteTarget.displayName} (${deleteTarget.email || deleteTarget.uid})`,
        severity: 'critical',
      });
      notify('Profil utilisateur supprimé.', 'info');
      setDeleteTarget(null);
      if (selectedUser?.uid === deleteTarget.uid) setSelectedUser(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    downloadCsvBlob(
      `chop-connect-${mode}`,
      ['UID', 'Nom', 'Email', 'Téléphone', 'Rôle', 'Ville', 'Inscrit le'],
      filtered.map((u) => [u.uid, u.displayName, u.email || '', u.phone || '', ROLE_META[u.role]?.label || u.role, u.city || '', formatShortDate(u.createdAt)]),
    );
    notify('Export CSV téléchargé.', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={titleMap[mode].title}
        subtitle={titleMap[mode].subtitle}
        actions={
          canExport ? (
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exporter CSV
            </button>
          ) : undefined
        }
      />

      {mode === 'all' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total comptes" value={String(counts.all)} />
          <StatCard label="Clients" value={String(counts.client)} />
          <StatCard label="Commerçants" value={String(counts.merchant)} accent />
          <StatCard label="Livreurs · Admins" value={`${counts.courier} · ${counts.admin}`} />
        </div>
      )}

      {mode === 'merchant' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Commerçants" value={String(counts.merchant)} accent />
          <StatCard label="Boutiques rattachées" value={String(merchantSummary.totalShops)} />
          <StatCard label="Total produits" value={String(merchantSummary.totalProducts)} />
          <StatCard label="Produits actifs" value={String(merchantSummary.activeProducts)} />
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Rechercher par nom, e-mail, téléphone, ville ou UID…"
          className="w-full sm:max-w-md"
        />
        {mode === 'all' && (
          <FilterTabs<'all' | UserRole>
            value={roleFilter}
            onChange={setRoleFilter}
            options={[
              { value: 'all', label: 'Tous', count: counts.all },
              { value: 'client', label: 'Clients', count: counts.client },
              { value: 'merchant', label: 'Commerçants', count: counts.merchant },
              { value: 'courier', label: 'Livreurs', count: counts.courier },
              { value: 'admin', label: 'Admins', count: counts.admin },
            ]}
          />
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucun compte trouvé"
          description="Modifiez vos critères de recherche ou vérifiez que les utilisateurs sont bien synchronisés dans Firestore."
        />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Utilisateur</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Rôle</th>
                  <th className="px-4 py-3">
                    {mode === 'merchant' ? 'Boutiques · Produits' : mode === 'courier' ? 'Livraisons' : 'Achats'}
                  </th>
                  <th className="px-4 py-3">Inscription</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginated.map((u) => {
                  const buyerStat = userStats.orderByBuyer.get(u.uid);
                  const courierStat = userStats.deliveriesByCourier.get(u.uid);
                  const ownerShops = userStats.shopsByOwner.get(u.uid) || [];
                  const ownerProducts = userStats.productsByOwner.get(u.uid) || [];
                  const isExpanded = expandedMerchantId === u.uid;
                  const rm = ROLE_META[u.role] || { label: u.role, tone: 'text-slate-500' };
                  const canShowProducts = u.role === 'merchant' || ownerShops.length > 0 || ownerProducts.length > 0;
                  return (
                    <React.Fragment key={u.uid}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <SafeThumb src={u.photoUrl} alt={u.displayName} size="sm" shape="circle" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{u.displayName || 'Sans nom'}</div>
                              <div className="text-[11px] font-mono text-slate-400 truncate">{u.city || 'Ville non précisée'} · {u.uid.slice(0, 8)}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          <div className="truncate max-w-[180px]">{u.email || '—'}</div>
                          <div className="text-[11px] font-mono text-slate-400">{u.phone || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          {canWrite && (u.role !== 'admin' || canSuper) ? (
                            <select
                              aria-label={`Rôle de ${u.displayName}`}
                              value={u.role}
                              disabled={busyId === u.uid}
                              onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                              className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium cursor-pointer ${rm.tone}`}
                            >
                              <option value="client">Client</option>
                              <option value="merchant">Commerçant</option>
                              <option value="courier">Livreur</option>
                              {canSuper && <option value="admin">Administrateur</option>}
                            </select>
                          ) : (
                            <span className={`font-medium ${rm.tone}`}>{rm.label}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {mode === 'merchant' ? (
                            <div className="space-y-1">
                              <div className="font-sans text-xs text-slate-700 dark:text-slate-200">
                                {ownerShops.length > 0 ? ownerShops.map((s) => s.name).join(', ') : 'Aucune boutique'}
                              </div>
                              <button
                                type="button"
                                onClick={() => setExpandedMerchantId(isExpanded ? null : u.uid)}
                                className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                              >
                                <Package className="w-3 h-3" />
                                {ownerProducts.length} produit{ownerProducts.length > 1 ? 's' : ''}
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                            </div>
                          ) : mode === 'courier' ? (
                            `${courierStat?.active || 0} actives · ${courierStat?.done || 0} livrées`
                          ) : buyerStat ? (
                            <span>
                              {buyerStat.count} cmd · {formatXOF(buyerStat.total)}
                            </span>
                          ) : (
                            '0 cmd'
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatShortDate(u.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canShowProducts && (
                              <button
                                type="button"
                                onClick={() => setSelectedUser(u)}
                                title={`Voir les ${ownerProducts.length} produits`}
                                className="px-2 py-1 rounded-md text-[11px] font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Package className="w-3.5 h-3.5" />
                                <span className="font-mono tabular-nums">{ownerProducts.length}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedUser(u)}
                              title="Voir la fiche"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canWrite && u.role !== 'admin' && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                title="Supprimer le profil"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {mode === 'merchant' && isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-900/60">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                Produits de {u.displayName || 'ce commerçant'}
                                <span className="ml-2 font-mono font-normal text-slate-500 dark:text-slate-400">
                                  {ownerProducts.length} produit{ownerProducts.length > 1 ? 's' : ''}
                                  {ownerShops.length > 0 ? ` · ${ownerShops.length} boutique${ownerShops.length > 1 ? 's' : ''}` : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedUser(u)}
                                className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer self-start sm:self-auto"
                              >
                                Ouvrir la fiche complète
                              </button>
                            </div>
                            {ownerProducts.length === 0 ? (
                              <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                                Aucun produit publié par ce commerçant pour le moment.
                              </div>
                            ) : (
                              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                                      <tr>
                                        <th className="px-3 py-2">Produit</th>
                                        <th className="px-3 py-2">Boutique</th>
                                        <th className="px-3 py-2">Catégorie</th>
                                        <th className="px-3 py-2 text-right">Prix</th>
                                        <th className="px-3 py-2 text-right">Stock · Ventes</th>
                                        <th className="px-3 py-2">Statut</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                      {ownerProducts.map((p) => {
                                        const statusTone =
                                          p.status === 'active'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : p.status === 'out_of_stock'
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-slate-500';
                                        const statusLabel =
                                          p.status === 'active' ? 'Actif' : p.status === 'out_of_stock' ? 'Rupture' : 'Archivé';
                                        return (
                                          <tr key={p.id}>
                                            <td className="px-3 py-2.5">
                                              <div className="flex items-center gap-2.5 min-w-0">
                                                <SafeThumb src={p.imageUrl} alt={p.title} size="sm" />
                                                <div className="min-w-0">
                                                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">{p.title}</div>
                                                  <div className="text-[11px] text-slate-400">{p.mediaType === 'video' ? 'Vidéo' : 'Photo'} · {p.likesCount || 0} j’aime</div>
                                                </div>
                                              </div>
                                            </td>
                                            <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">{p.shopName}</td>
                                            <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">{p.category}</td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                              {formatXOF(p.price)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                              {p.stock} · {p.soldCount || 0}
                                            </td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                              {canWriteProducts ? (
                                                <select
                                                  aria-label={`Statut de ${p.title}`}
                                                  value={p.status}
                                                  disabled={busyId === p.id}
                                                  onChange={(e) => handleQuickProductStatus(p, e.target.value as Product['status'])}
                                                  className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium cursor-pointer disabled:opacity-50 ${statusTone}`}
                                                >
                                                  <option value="active">Actif</option>
                                                  <option value="out_of_stock">Rupture</option>
                                                  <option value="archived">Archivé</option>
                                                </select>
                                              ) : (
                                                <span className={`font-medium ${statusTone}`}>{statusLabel}</span>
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
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} pageSize={PAGE_SIZE} totalItems={filtered.length} onPageChange={setPage} />
        </div>
      )}

      <SlideDrawer
        open={Boolean(selectedUser)}
        title={selectedUser?.displayName || 'Fiche utilisateur'}
        subtitle={selectedUser ? `${ROLE_META[selectedUser.role]?.label || selectedUser.role} · ${selectedUser.uid}` : undefined}
        onClose={() => setSelectedUser(null)}
      >
        {selectedUser && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <SafeThumb src={selectedUser.photoUrl} alt={selectedUser.displayName} size="lg" shape="circle" />
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{selectedUser.displayName}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{selectedUser.email || 'Aucun e-mail'}</div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Téléphone</dt>
                <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">{selectedUser.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Ville</dt>
                <dd className="mt-0.5 text-slate-900 dark:text-slate-100">{selectedUser.city || '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Adresse</dt>
                <dd className="mt-0.5 text-slate-900 dark:text-slate-100">{selectedUser.address || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Inscrit le</dt>
                <dd className="mt-0.5 text-slate-900 dark:text-slate-100">{formatShortDate(selectedUser.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Boutiques suivies</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {selectedUser.followedShopIds?.length || 0}
                </dd>
              </div>
            </dl>

            {(selectedUser.role === 'merchant' || selectedUserShops.length > 0 || (userStats.productsByOwner.get(selectedUser.uid)?.length || 0) > 0) && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Produits du commerçant ({selectedUserProducts.length})
                  </h4>
                  {selectedUserShops.length > 0 && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                      {selectedUserShops.map((s) => s.name).join(', ')}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <SearchInput
                    value={drawerProductSearch}
                    onChange={setDrawerProductSearch}
                    placeholder="Filtrer les produits…"
                    className="flex-1"
                  />
                  {selectedUserShops.length > 1 && (
                    <select
                      aria-label="Filtrer par boutique"
                      value={drawerShopFilter}
                      onChange={(e) => setDrawerShopFilter(e.target.value)}
                      className="h-10 px-2.5 text-xs bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <option value="all">Toutes boutiques</option>
                      {selectedUserShops.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  )}
                </div>

                {selectedUserProducts.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                    Aucun produit trouvé pour ce commerçant.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    {selectedUserProducts.map((p) => {
                      const statusTone =
                        p.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : p.status === 'out_of_stock'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500';
                      const statusLabel =
                        p.status === 'active' ? 'Actif' : p.status === 'out_of_stock' ? 'Rupture' : 'Archivé';
                      return (
                        <div key={p.id} className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-[#111827]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SafeThumb src={p.imageUrl} alt={p.title} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{p.title}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {p.shopName} · {p.category}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {formatXOF(p.price)} · Stock {p.stock} · {p.soldCount || 0} vendu{(p.soldCount || 0) > 1 ? 's' : ''}
                              </div>
                            </div>
                          </div>
                          {canWriteProducts ? (
                            <select
                              aria-label={`Statut de ${p.title}`}
                              value={p.status}
                              disabled={busyId === p.id}
                              onChange={(e) => handleQuickProductStatus(p, e.target.value as Product['status'])}
                              className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer shrink-0 disabled:opacity-50 ${statusTone}`}
                            >
                              <option value="active">Actif</option>
                              <option value="out_of_stock">Rupture</option>
                              <option value="archived">Archivé</option>
                            </select>
                          ) : (
                            <span className={`text-[11px] font-medium shrink-0 ${statusTone}`}>{statusLabel}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SlideDrawer>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Supprimer le profil utilisateur"
        description={`Confirmez-vous la suppression du profil Firestore de « ${deleteTarget?.displayName || ''} » ? Cette action est irréversible et consignée dans le journal d’audit.`}
        confirmLabel="Supprimer"
        danger
        busy={Boolean(deleteTarget && busyId === deleteTarget.uid)}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
