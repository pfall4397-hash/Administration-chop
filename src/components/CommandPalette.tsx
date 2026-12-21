import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Package, Search, ShoppingBag, Store, Users, X } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import type { AdminModuleId } from '../types/admin';
import { formatXOF } from '../utils/format';

export interface PaletteModuleItem {
  id: AdminModuleId;
  label: string;
  group: string;
}

interface SearchResult {
  key: string;
  kind: 'module' | 'user' | 'shop' | 'product' | 'order';
  title: string;
  subtitle: string;
  moduleId: AdminModuleId;
}

export function CommandPalette({
  open,
  modules,
  onClose,
  onNavigate,
}: {
  open: boolean;
  modules: PaletteModuleItem[];
  onClose: () => void;
  onNavigate: (id: AdminModuleId) => void;
}) {
  const { users, shops, products, orders } = useAdmin();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    const matchedModules = modules.filter(
      (m) => !q || m.label.toLowerCase().includes(q) || m.group.toLowerCase().includes(q),
    );
    for (const m of matchedModules.slice(0, q ? 6 : 8)) {
      out.push({
        key: `mod_${m.id}`,
        kind: 'module',
        title: m.label,
        subtitle: `Module · ${m.group}`,
        moduleId: m.id,
      });
    }

    if (q.length >= 2) {
      for (const s of shops) {
        if (s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)) {
          out.push({
            key: `shop_${s.id}`,
            kind: 'shop',
            title: s.name,
            subtitle: `Boutique · ${s.city} · ${s.category}`,
            moduleId: 'shops',
          });
        }
        if (out.length >= 16) break;
      }

      for (const u of users) {
        if (
          (u.displayName || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q)
        ) {
          out.push({
            key: `user_${u.uid}`,
            kind: 'user',
            title: u.displayName || u.email || u.uid,
            subtitle: `Utilisateur · ${u.role} · ${u.email || u.city || '—'}`,
            moduleId: u.role === 'client' ? 'clients' : u.role === 'merchant' ? 'merchants' : u.role === 'courier' ? 'couriers' : 'users',
          });
        }
        if (out.length >= 22) break;
      }

      for (const p of products) {
        if (p.title.toLowerCase().includes(q) || p.shopName.toLowerCase().includes(q)) {
          out.push({
            key: `prod_${p.id}`,
            kind: 'product',
            title: p.title,
            subtitle: `Produit · ${p.shopName} · ${formatXOF(p.price)}`,
            moduleId: 'products',
          });
        }
        if (out.length >= 26) break;
      }

      for (const o of orders) {
        if (o.id.toLowerCase().includes(q) || o.buyerName.toLowerCase().includes(q) || o.shopName.toLowerCase().includes(q)) {
          out.push({
            key: `ord_${o.id}`,
            kind: 'order',
            title: `Commande #${o.id.slice(-7)}`,
            subtitle: `${o.buyerName} · ${o.shopName} · ${formatXOF(o.totalAmount)}`,
            moduleId: 'orders',
          });
        }
        if (out.length >= 30) break;
      }
    }

    return out;
  }, [query, modules, shops, users, products, orders]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const handleSelect = (item: SearchResult) => {
    onNavigate(item.moduleId);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      handleSelect(results[activeIdx]);
    }
  };

  const renderIcon = (kind: SearchResult['kind']) => {
    if (kind === 'shop') return <Store className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    if (kind === 'user') return <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    if (kind === 'product') return <Package className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    if (kind === 'order') return <ShoppingBag className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />;
    return <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[10vh] px-4 bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Recherche globale"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Aller à un module ou rechercher un client, boutique, produit, commande…"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la recherche"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Aucun résultat pour « {query} ».
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => handleSelect(item)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    active ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {renderIcon(item.kind)}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">Ouvrir</span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>↑↓ pour naviguer · Entrée pour ouvrir · Échap pour fermer</span>
          <span className="font-mono">Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
