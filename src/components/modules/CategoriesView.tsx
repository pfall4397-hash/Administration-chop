import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Pencil, Star } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { adminApi } from '../../services/api';
import { PRODUCT_CATEGORIES, type CategoryMetadata } from '../../types/admin';
import { formatXOF, getFriendlyError } from '../../utils/format';
import { PageHeader, SlideDrawer } from '../ui/DataPrimitives';

export function CategoriesView() {
  const { products, shops, categoriesMeta, hasPermission, refreshServerData, recordAudit, notify } = useAdmin();
  const [editing, setEditing] = useState<CategoryMetadata | null>(null);
  const [descDraft, setDescDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const canManage = hasPermission('categories.manage');

  const mergedCategories = useMemo(() => {
    const productStats = new Map<string, { count: number; stockValue: number; sold: number }>();
    const shopCounts = new Map<string, number>();

    for (const p of products) {
      const cur = productStats.get(p.category) || { count: 0, stockValue: 0, sold: 0 };
      cur.count += 1;
      cur.stockValue += (Number(p.price) || 0) * (Number(p.stock) || 0);
      cur.sold += Number(p.soldCount) || 0;
      productStats.set(p.category, cur);
    }

    for (const s of shops) {
      shopCounts.set(s.category, (shopCounts.get(s.category) || 0) + 1);
    }

    const baseList: CategoryMetadata[] =
      categoriesMeta.length > 0
        ? categoriesMeta
        : PRODUCT_CATEGORIES.map((name, idx) => ({
            id: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'),
            name,
            description: 'Catégorie officielle validée par les règles Firestore de CHOP CONNECT.',
            slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            isFeatured: idx < 3,
            isVisible: true,
            sortOrder: idx + 1,
            updatedAt: new Date().toISOString(),
          }));

    return [...baseList]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cat) => ({
        ...cat,
        stats: productStats.get(cat.name) || { count: 0, stockValue: 0, sold: 0 },
        shopCount: shopCounts.get(cat.name) || 0,
      }));
  }, [categoriesMeta, products, shops]);

  const handleToggle = async (cat: CategoryMetadata, field: 'isFeatured' | 'isVisible') => {
    if (!canManage) return;
    setBusyId(cat.id);
    try {
      await adminApi.updateCategory(cat.id, { [field]: !cat[field] });
      await refreshServerData();
      notify(`Catégorie « ${cat.name} » mise à jour.`, 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDesc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !canManage) return;
    setBusyId(editing.id);
    try {
      await adminApi.updateCategory(editing.id, { description: descDraft });
      await refreshServerData();
      await recordAudit({
        action: 'category.updated',
        module: 'categories',
        targetType: 'category',
        targetId: editing.id,
        summary: `Description mise à jour pour la catégorie « ${editing.name} »`,
        severity: 'info',
      });
      notify('Description enregistrée.', 'success');
      setEditing(null);
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des catégories"
        subtitle="Pilotage des 7 catégories officielles validées par les règles de sécurité Firestore de CHOP CONNECT."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {mergedCategories.map((cat) => (
          <div
            key={cat.id}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{cat.name}</h3>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-400">
                    Ordre {cat.sortOrder} · {cat.isVisible ? 'Visible' : 'Masquée'}
                    {cat.isFeatured ? ' · Mise en avant' : ''}
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(cat);
                      setDescDraft(cat.description);
                    }}
                    title="Modifier la description"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{cat.description}</p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {cat.stats.count} prod · {cat.shopCount} bout. · {formatXOF(cat.stats.stockValue)}
              </div>
              {canManage && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busyId === cat.id}
                    onClick={() => handleToggle(cat, 'isFeatured')}
                    title={cat.isFeatured ? 'Retirer de la une' : 'Mettre en avant'}
                    className={`p-1.5 rounded-md cursor-pointer ${cat.isFeatured ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 hover:text-slate-700'}`}
                  >
                    <Star className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === cat.id}
                    onClick={() => handleToggle(cat, 'isVisible')}
                    title={cat.isVisible ? 'Masquer' : 'Afficher'}
                    className={`p-1.5 rounded-md cursor-pointer ${cat.isVisible ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 hover:text-slate-700'}`}
                  >
                    {cat.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <SlideDrawer open={Boolean(editing)} title={`Modifier « ${editing?.name || ''} »`} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={handleSaveDesc} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
              <textarea
                rows={4}
                required
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                className="w-full p-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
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
    </div>
  );
}
