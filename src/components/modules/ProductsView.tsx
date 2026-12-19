import React, { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { deleteProductInFirestore, updateProductInFirestore } from '../../services/firestoreAdmin';
import { PRODUCT_CATEGORIES, type Product, type ProductCategory } from '../../types/admin';
import { formatXOF, getFriendlyError } from '../../utils/format';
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

export function ProductsView() {
  const { products, hasPermission, recordAudit, notify } = useAdmin();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Product['status']>('all');
  const [editing, setEditing] = useState<Product | null>(null);
  const [draft, setDraft] = useState<Partial<Product>>({});
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const canWrite = hasPermission('products.write');

  const counts = useMemo(
    () => ({
      all: products.length,
      active: products.filter((p) => p.status === 'active').length,
      out_of_stock: products.filter((p) => p.status === 'out_of_stock').length,
      archived: products.filter((p) => p.status === 'archived').length,
    }),
    [products],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter, statusFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !canWrite) return;
    setBusyId(editing.id);
    try {
      await updateProductInFirestore(editing.id, {
        title: draft.title,
        price: Number(draft.price),
        stock: Number(draft.stock),
        status: draft.status,
        category: draft.category,
      });
      await recordAudit({
        action: 'product.updated',
        module: 'products',
        targetType: 'product',
        targetId: editing.id,
        summary: `Modération du produit « ${draft.title || editing.title} » (${formatXOF(Number(draft.price || 0))}, statut: ${draft.status})`,
        severity: 'info',
      });
      notify('Produit mis à jour.', 'success');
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
      await deleteProductInFirestore(deleteTarget.id);
      await recordAudit({
        action: 'product.deleted',
        module: 'products',
        targetType: 'product',
        targetId: deleteTarget.id,
        summary: `Suppression par modération du produit « ${deleteTarget.title} » (${deleteTarget.shopName})`,
        severity: 'warning',
      });
      notify('Produit supprimé.', 'info');
      setDeleteTarget(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Gestion des produits" subtitle="Modération du catalogue, contrôle des stocks, prix et statuts de publication." />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total produits" value={String(counts.all)} />
        <StatCard label="Actifs" value={String(counts.active)} accent />
        <StatCard label="Rupture de stock" value={String(counts.out_of_stock)} />
        <StatCard label="Archivés" value={String(counts.archived)} />
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <SearchInput value={search} onChange={setSearch} placeholder="Rechercher un produit ou une boutique…" className="flex-1 max-w-md" />
          <select
            aria-label="Filtrer par catégorie"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | ProductCategory)}
            className="h-10 px-3 text-xs bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="all">Toutes les catégories</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <FilterTabs<'all' | Product['status']>
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'Tous', count: counts.all },
            { value: 'active', label: 'Actifs', count: counts.active },
            { value: 'out_of_stock', label: 'Rupture', count: counts.out_of_stock },
            { value: 'archived', label: 'Archivés', count: counts.archived },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Aucun produit trouvé" description="Modifiez vos filtres de recherche ou vérifiez le catalogue." />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Produit</th>
                  <th className="px-4 py-3">Boutique</th>
                  <th className="px-4 py-3">Catégorie</th>
                  <th className="px-4 py-3 text-right">Prix</th>
                  <th className="px-4 py-3 text-right">Stock · Ventes</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const statusTone =
                    p.status === 'active'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : p.status === 'out_of_stock'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500';
                  const statusLabel =
                    p.status === 'active' ? 'Actif' : p.status === 'out_of_stock' ? 'Rupture' : 'Archivé';
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeThumb src={p.imageUrl} alt={p.title} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">{p.title}</div>
                            <div className="text-[11px] text-slate-400">{p.mediaType === 'video' ? 'Vidéo courte' : 'Photo'} · {p.likesCount || 0} j’aime</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">{p.shopName}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">{p.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatXOF(p.price)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {p.stock} · {p.soldCount || 0}
                      </td>
                      <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTone}`}>{statusLabel}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canWrite && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(p);
                                setDraft(p);
                              }}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Modifier"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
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

      <SlideDrawer open={Boolean(editing)} title="Modifier le produit" subtitle={editing?.shopName} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Titre</label>
              <input
                type="text"
                required
                value={draft.title || ''}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Prix (FCFA)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={draft.price ?? 0}
                  onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Stock</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={draft.stock ?? 0}
                  onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) })}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Catégorie</label>
                <select
                  value={draft.category || editing.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value as ProductCategory })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Statut</label>
                <select
                  value={draft.status || editing.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as Product['status'] })}
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="active">Actif</option>
                  <option value="out_of_stock">Rupture de stock</option>
                  <option value="archived">Archivé</option>
                </select>
              </div>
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Supprimer ce produit"
        description={`Supprimer définitivement « ${deleteTarget?.title || ''} » du catalogue CHOP CONNECT ?`}
        confirmLabel="Supprimer"
        danger
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
