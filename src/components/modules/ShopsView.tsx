import React, { useMemo, useState } from 'react';
import { Package, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import {
  deleteShopInFirestore,
  updateProductInFirestore,
  updateShopInFirestore,
} from '../../services/firestoreAdmin';
import { PRODUCT_CATEGORIES, type Product, type Shop } from '../../types/admin';
import { formatCompactNumber, formatXOF, getFriendlyError } from '../../utils/format';
import {
  ConfirmModal,
  EmptyState,
  FilterTabs,
  PageHeader,
  SafeThumb,
  SearchInput,
  SlideDrawer,
  StatCard,
} from '../ui/DataPrimitives';

export function ShopsView() {
  const { shops, products, hasPermission, recordAudit, notify } = useAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'unverified' | 'suspended'>('all');
  const [editing, setEditing] = useState<Shop | null>(null);
  const [draft, setDraft] = useState<Partial<Shop>>({});
  const [deleteTarget, setDeleteTarget] = useState<Shop | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [productsShop, setProductsShop] = useState<Shop | null>(null);
  const [shopProductSearch, setShopProductSearch] = useState('');

  const canWrite = hasPermission('shops.write');
  const canWriteProducts = hasPermission('products.write');

  const productsByShop = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      const list = map.get(p.shopId) || [];
      list.push(p);
      map.set(p.shopId, list);
    }
    return map;
  }, [products]);

  const activeShopProducts = useMemo(() => {
    if (!productsShop) return [];
    const list = productsByShop.get(productsShop.id) || [];
    const q = shopProductSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q),
    );
  }, [productsShop, productsByShop, shopProductSearch]);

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

  const counts = useMemo(
    () => ({
      all: shops.length,
      verified: shops.filter((s) => s.isVerified).length,
      unverified: shops.filter((s) => !s.isVerified).length,
      suspended: shops.filter((s) => !s.isActive).length,
    }),
    [shops],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      if (statusFilter === 'verified' && !s.isVerified) return false;
      if (statusFilter === 'unverified' && s.isVerified) return false;
      if (statusFilter === 'suspended' && s.isActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }, [shops, search, statusFilter]);

  const toggleVerify = async (shop: Shop) => {
    if (!canWrite) return;
    setBusyId(shop.id);
    try {
      await updateShopInFirestore(shop.id, { isVerified: !shop.isVerified });
      await recordAudit({
        action: shop.isVerified ? 'shop.unverified' : 'shop.verified',
        module: 'shops',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Vérification ${shop.isVerified ? 'retirée' : 'accordée'} pour « ${shop.name} »`,
        severity: 'info',
      });
      notify(shop.isVerified ? 'Vérification retirée.' : 'Boutique vérifiée.', 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleActive = async (shop: Shop) => {
    if (!canWrite) return;
    setBusyId(shop.id);
    try {
      await updateShopInFirestore(shop.id, { isActive: !shop.isActive });
      await recordAudit({
        action: shop.isActive ? 'shop.suspended' : 'shop.activated',
        module: 'shops',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Boutique « ${shop.name} » ${shop.isActive ? 'suspendue' : 'réactivée'}`,
        severity: shop.isActive ? 'warning' : 'info',
      });
      notify(shop.isActive ? 'Boutique suspendue.' : 'Boutique réactivée.', 'info');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !canWrite) return;
    setBusyId(editing.id);
    try {
      await updateShopInFirestore(editing.id, {
        name: draft.name,
        description: draft.description,
        category: draft.category,
        city: draft.city,
        phone: draft.phone,
        email: draft.email,
        waveBusinessUrl: draft.waveBusinessUrl,
      });
      await recordAudit({
        action: 'shop.updated',
        module: 'shops',
        targetType: 'shop',
        targetId: editing.id,
        summary: `Modification des informations de la boutique « ${draft.name || editing.name} »`,
        severity: 'info',
      });
      notify('Boutique mise à jour.', 'success');
      setEditing(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canWrite) return;
    setBusyId(deleteTarget.id);
    try {
      await deleteShopInFirestore(deleteTarget.id);
      await recordAudit({
        action: 'shop.deleted',
        module: 'shops',
        targetType: 'shop',
        targetId: deleteTarget.id,
        summary: `Suppression de la boutique « ${deleteTarget.name} »`,
        severity: 'critical',
      });
      notify('Boutique supprimée.', 'info');
      setDeleteTarget(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Gestion des boutiques" subtitle="Administration, certification et modération des vitrines commerçantes." />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total boutiques" value={String(counts.all)} />
        <StatCard label="Vérifiées" value={String(counts.verified)} accent />
        <StatCard label="En attente" value={String(counts.unverified)} />
        <StatCard label="Suspendues" value={String(counts.suspended)} />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par boutique, ville, catégorie…" className="w-full sm:max-w-md" />
        <FilterTabs<'all' | 'verified' | 'unverified' | 'suspended'>
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'Toutes', count: counts.all },
            { value: 'verified', label: 'Vérifiées', count: counts.verified },
            { value: 'unverified', label: 'Non vérifiées', count: counts.unverified },
            { value: 'suspended', label: 'Suspendues', count: counts.suspended },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Aucune boutique trouvée" description="Essayez un autre filtre ou mot-clé." />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Boutique</th>
                  <th className="px-4 py-3">Catégorie · Ville</th>
                  <th className="px-4 py-3 text-right">Produits</th>
                  <th className="px-4 py-3 text-right">Abonnés</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeThumb src={s.logoUrl} alt={s.name} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <span className="truncate">{s.name}</span>
                            {s.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{s.phone || s.email || s.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {s.category} · {s.city}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={() => {
                          setShopProductSearch('');
                          setProductsShop(s);
                        }}
                        className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                      >
                        <Package className="w-3.5 h-3.5" />
                        {(productsByShop.get(s.id) || []).length}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCompactNumber(s.followersCount || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={s.isActive ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-700 dark:text-rose-400 font-medium'}>
                        {s.isActive ? 'Active' : 'Suspendue'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {s.isVerified ? 'Vérifiée' : 'Standard'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => toggleVerify(s)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {s.isVerified ? 'Retirer' : 'Vérifier'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => toggleActive(s)}
                              className={`px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium cursor-pointer ${
                                s.isActive ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {s.isActive ? 'Suspendre' : 'Activer'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(s);
                                setDraft(s);
                              }}
                              title="Modifier"
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              title="Supprimer"
                              className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SlideDrawer open={Boolean(editing)} title="Modifier la boutique" subtitle={editing?.id} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nom de la boutique</label>
              <input
                type="text"
                required
                value={draft.name || ''}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Catégorie</label>
                <select
                  value={draft.category || ''}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ville</label>
                <input
                  type="text"
                  required
                  value={draft.city || ''}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Téléphone</label>
                <input
                  type="text"
                  value={draft.phone || ''}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  value={draft.email || ''}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Lien Wave Business</label>
              <input
                type="url"
                value={draft.waveBusinessUrl || ''}
                onChange={(e) => setDraft({ ...draft, waveBusinessUrl: e.target.value })}
                placeholder="https://pay.wave.com/..."
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
              <textarea
                rows={4}
                value={draft.description || ''}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="w-full p-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busyId === editing.id} className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50">
                Enregistrer
              </button>
            </div>
          </form>
        )}
      </SlideDrawer>

      <SlideDrawer
        open={Boolean(productsShop)}
        title={`Produits — ${productsShop?.name || ''}`}
        subtitle={
          productsShop
            ? `${(productsByShop.get(productsShop.id) || []).length} produit${(productsByShop.get(productsShop.id) || []).length > 1 ? 's' : ''} · ${productsShop.city}`
            : undefined
        }
        onClose={() => setProductsShop(null)}
      >
        {productsShop && (
          <div className="space-y-4">
            <SearchInput
              value={shopProductSearch}
              onChange={setShopProductSearch}
              placeholder="Rechercher un produit de cette boutique…"
            />
            {activeShopProducts.length === 0 ? (
              <EmptyState
                title="Aucun produit"
                description="Aucun produit ne correspond à cette boutique ou à votre recherche."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                {activeShopProducts.map((p) => {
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
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{p.category}</div>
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
      </SlideDrawer>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Supprimer la boutique"
        description={`Supprimer définitivement « ${deleteTarget?.name || ''} » de Firestore ?`}
        confirmLabel="Supprimer"
        danger
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
