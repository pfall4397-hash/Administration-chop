import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCheck,
  CheckSquare,
  CreditCard,
  Flag,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Percent,
  Repeat,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  Truck,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { markAllNotificationsReadInFirestore, markNotificationReadInFirestore } from '../services/firestoreAdmin';
import type { AdminModuleId } from '../types/admin';
import { ADMIN_LEVEL_META, formatRelativeDate, getFriendlyError } from '../utils/format';
import { ChopLogoMark } from './AdminLogin';
import { CommandPalette } from './CommandPalette';
import { SafeThumb } from './ui/DataPrimitives';

export interface NavItem {
  id: AdminModuleId;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AdminLayout({
  activeModule,
  onSelectModule,
  children,
}: {
  activeModule: AdminModuleId;
  onSelectModule: (id: AdminModuleId) => void;
  children: React.ReactNode;
}) {
  const {
    theme,
    toggleTheme,
    admin,
    logout,
    roleRequests,
    reports,
    orders,
    notifications,
    merchantSubscriptions,
    lastSyncedAt,
    dataErrors,
    notify,
  } = useAdmin();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const pendingValidations = useMemo(
    () => roleRequests.filter((r) => r.status === 'pending').length,
    [roleRequests],
  );
  const openReports = useMemo(
    () => reports.filter((r) => r.status === 'open' || r.status === 'investigating').length,
    [reports],
  );
  const activeDeliveries = useMemo(
    () => orders.filter((o) => o.orderStatus === 'in_delivery' || o.orderStatus === 'preparing').length,
    [orders],
  );
  const pendingSubs = useMemo(
    () => merchantSubscriptions.filter((s) => s.status === 'pending' || s.status === 'expired').length,
    [merchantSubscriptions],
  );
  const unreadNotifs = useMemo(() => notifications.filter((n) => !n.read).slice(0, 8), [notifications]);

  const navGroups = useMemo<Array<{ title: string; items: NavItem[] }>>(
    () => [
      {
        title: 'Pilotage',
        items: [
          { id: 'dashboard', label: 'Tableau de bord', group: 'Pilotage', icon: LayoutDashboard },
          { id: 'analytics', label: 'Rapports', group: 'Pilotage', icon: BarChart3 },
        ],
      },
      {
        title: 'Communauté',
        items: [
          { id: 'users', label: 'Utilisateurs', group: 'Communauté', icon: Users },
          { id: 'clients', label: 'Clients', group: 'Communauté', icon: UserCheck },
          { id: 'merchants', label: 'Commerçants', group: 'Communauté', icon: UserCog },
          { id: 'validations', label: 'Inscriptions', group: 'Communauté', icon: CheckSquare, badge: pendingValidations },
        ],
      },
      {
        title: 'Catalogue',
        items: [
          { id: 'shops', label: 'Boutiques', group: 'Catalogue', icon: Store },
          { id: 'products', label: 'Produits', group: 'Catalogue', icon: Package },
          { id: 'categories', label: 'Catégories', group: 'Catalogue', icon: FolderKanban },
        ],
      },
      {
        title: 'Opérations',
        items: [
          { id: 'orders', label: 'Commandes', group: 'Opérations', icon: ShoppingBag },
          { id: 'couriers', label: 'Livreurs', group: 'Opérations', icon: Users },
          { id: 'deliveries', label: 'Livraisons', group: 'Opérations', icon: Truck, badge: activeDeliveries },
        ],
      },
      {
        title: 'Finance',
        items: [
          { id: 'payments', label: 'Paiements', group: 'Finance', icon: CreditCard },
          { id: 'commissions', label: 'Commissions', group: 'Finance', icon: Percent },
          { id: 'subscriptions', label: 'Abonnements', group: 'Finance', icon: Repeat, badge: pendingSubs },
        ],
      },
      {
        title: 'Gouvernance',
        items: [
          { id: 'reports', label: 'Réclamations', group: 'Gouvernance', icon: Flag, badge: openReports },
          { id: 'notifications', label: 'Notifications', group: 'Gouvernance', icon: Bell },
          { id: 'audit', label: 'Activités', group: 'Gouvernance', icon: History },
          { id: 'settings', label: 'Paramètres', group: 'Gouvernance', icon: Settings },
        ],
      },
    ],
    [pendingValidations, activeDeliveries, openReports, pendingSubs],
  );

  const currentNav = useMemo(() => {
    for (const g of navGroups) {
      const found = g.items.find((i) => i.id === activeModule);
      if (found) return found;
    }
    return navGroups[0].items[0];
  }, [navGroups, activeModule]);

  const allModules = useMemo(
    () => navGroups.flatMap((g) => g.items.map((item) => ({ id: item.id, label: item.label, group: g.title }))),
    [navGroups],
  );

  const handleSelect = (id: AdminModuleId) => {
    onSelectModule(id);
    setMobileOpen(false);
  };

  const handleMarkAllRead = async () => {
    const unreadIds = unreadNotifs.map((n) => n.id);
    if (unreadIds.length === 0) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsReadInFirestore(unreadIds);
      notify('Notifications marquées comme lues.', 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkOneRead = async (notifId: string, alreadyRead: boolean) => {
    if (alreadyRead) return;
    await markNotificationReadInFirestore(notifId).catch(() => undefined);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
        >
          <ChopLogoMark className="w-7 h-7 shrink-0" />
          <span className="font-display text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            CHOP CONNECT ADMIN
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Fermer le menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Navigation principale">
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        {admin && (
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <SafeThumb src={admin.photoUrl} alt={admin.name} size="sm" shape="circle" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{admin.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {ADMIN_LEVEL_META[admin.level].label}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile drawer sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-xl">{sidebarContent}</div>
          <div className="flex-1 bg-slate-950/45" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#111827]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">{currentNav.group}</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Recherche rapide"
              className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Rechercher…</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-slate-400 pl-1 border-l border-slate-200 dark:border-slate-700">
                ⌘K
              </kbd>
            </button>

            {lastSyncedAt && (
              <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap mx-1">
                Synchronisé {formatRelativeDate(lastSyncedAt)}
              </span>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {unreadNotifs.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Notifications récentes</span>
                      <div className="flex items-center gap-3">
                        {unreadNotifs.length > 0 && (
                          <button
                            type="button"
                            disabled={markingAll}
                            onClick={handleMarkAllRead}
                            title="Tout marquer comme lu"
                            className="text-[11px] font-medium text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            Lu
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            handleSelect('notifications');
                          }}
                          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Tout voir
                        </button>
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.slice(0, 6).length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                          Aucune notification enregistrée.
                        </div>
                      ) : (
                        notifications.slice(0, 6).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => void handleMarkOneRead(n.id, n.read)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                              n.read ? 'opacity-70' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-xs truncate ${n.read ? 'font-normal text-slate-700 dark:text-slate-300' : 'font-semibold text-slate-900 dark:text-slate-100'}`}>
                                {n.title}
                              </span>
                              <span className="text-[11px] text-slate-400 shrink-0">{formatRelativeDate(n.createdAt)}</span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Basculer mode clair ou sombre"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {dataErrors.length > 0 && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
            Certaines collections Firestore ont signalé une erreur de lecture : {dataErrors.join(' · ')}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        modules={allModules}
        onClose={() => setPaletteOpen(false)}
        onNavigate={handleSelect}
      />
    </div>
  );
}
