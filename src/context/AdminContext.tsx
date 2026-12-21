import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query, type Unsubscribe } from 'firebase/firestore';
import { auth, db, FIREBASE_CONFIG_META, googleProvider } from '../firebase';
import { adminApi } from '../services/api';
import type {
  AdminLevel,
  AdminPermission,
  AdminProfile,
  AdminRegistryEntry,
  AdminTeamMember,
  AuditLogEntry,
  CategoryMetadata,
  GeneralSettings,
  MerchantSubscription,
  NotificationItem,
  Order,
  PaymentRecord,
  Product,
  ReportRecord,
  RoleChangeRequest,
  ServerConfigStatus,
  Shop,
  SubscriptionAuditLog,
  SubscriptionPayment,
  UserProfile,
} from '../types/admin';
import { getFriendlyError, toJsDate } from '../utils/format';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info' | 'warning';
}

const DEFAULT_ROLE_PERMISSIONS: Record<AdminLevel, AdminPermission[]> = {
  super_admin: [
    'dashboard.read',
    'users.read',
    'users.write',
    'roles.validate',
    'shops.read',
    'shops.write',
    'products.read',
    'products.write',
    'categories.manage',
    'orders.read',
    'orders.write',
    'deliveries.manage',
    'payments.read',
    'payments.refund',
    'commissions.manage',
    'reports.manage',
    'notifications.send',
    'analytics.export',
    'audit.read',
    'settings.manage',
    'admins.manage',
    'storage.manage',
  ],
  operations_admin: [
    'dashboard.read',
    'users.read',
    'roles.validate',
    'shops.read',
    'shops.write',
    'products.read',
    'products.write',
    'orders.read',
    'orders.write',
    'deliveries.manage',
    'reports.manage',
    'notifications.send',
    'analytics.export',
    'audit.read',
    'storage.manage',
  ],
  finance_admin: [
    'dashboard.read',
    'shops.read',
    'orders.read',
    'payments.read',
    'payments.refund',
    'commissions.manage',
    'analytics.export',
    'audit.read',
  ],
  moderator: [
    'dashboard.read',
    'users.read',
    'shops.read',
    'shops.write',
    'products.read',
    'products.write',
    'categories.manage',
    'reports.manage',
    'notifications.send',
    'audit.read',
    'storage.manage',
  ],
  analyst: ['dashboard.read', 'users.read', 'shops.read', 'products.read', 'orders.read', 'payments.read', 'analytics.export', 'audit.read'],
};

interface AdminContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  authLoading: boolean;
  firebaseUser: FirebaseUser | null;
  admin: AdminProfile | null;
  authError: string | null;
  accessDeniedReason: 'not_admin' | 'unverified_email' | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: AdminPermission) => boolean;

  dataLoading: boolean;
  dataErrors: string[];
  lastSyncedAt: Date | null;

  users: UserProfile[];
  shops: Shop[];
  products: Product[];
  orders: Order[];
  payments: PaymentRecord[];
  reports: ReportRecord[];
  roleRequests: RoleChangeRequest[];
  notifications: NotificationItem[];
  adminRegistry: AdminRegistryEntry[];
  merchantSubscriptions: MerchantSubscription[];
  subscriptionPayments: SubscriptionPayment[];
  subscriptionAuditLogs: SubscriptionAuditLog[];
  commissionRate: number;
  subscriptionAmountXof: number;

  auditLogs: AuditLogEntry[];
  teamMembers: AdminTeamMember[];
  categoriesMeta: CategoryMetadata[];
  generalSettings: GeneralSettings | null;
  configStatus: ServerConfigStatus | null;

  recordAudit: (payload: {
    action: string;
    module: string;
    targetType: string;
    targetId: string;
    summary: string;
    severity?: 'info' | 'warning' | 'critical';
  }) => Promise<void>;
  refreshServerData: () => Promise<void>;

  toasts: ToastItem[];
  notify: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = toJsDate(a.createdAt)?.getTime() || 0;
    const tb = toJsDate(b.createdAt)?.getTime() || 0;
    return tb - ta;
  });
}

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('chop_admin_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('chop_admin_theme', theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessDeniedReason, setAccessDeniedReason] = useState<'not_admin' | 'unverified_email' | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [dataErrors, setDataErrors] = useState<string[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [roleRequests, setRoleRequests] = useState<RoleChangeRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [adminRegistry, setAdminRegistry] = useState<AdminRegistryEntry[]>([]);
  const [merchantSubscriptions, setMerchantSubscriptions] = useState<MerchantSubscription[]>([]);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [subscriptionAuditLogs, setSubscriptionAuditLogs] = useState<SubscriptionAuditLog[]>([]);
  const [commissionRate, setCommissionRate] = useState<number>(0.05);
  const [subscriptionAmountXof, setSubscriptionAmountXof] = useState<number>(5000);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem('chop_admin_local_audit');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 200) : [];
    } catch {
      return [];
    }
  });
  const [teamMembers, setTeamMembers] = useState<AdminTeamMember[]>([]);
  const [categoriesMeta, setCategoriesMeta] = useState<CategoryMetadata[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [configStatus, setConfigStatus] = useState<ServerConfigStatus | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const unsubsRef = useRef<Unsubscribe[]>([]);

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearFirestoreListeners = useCallback(() => {
    for (const unsub of unsubsRef.current) {
      unsub();
    }
    unsubsRef.current = [];
  }, []);

  const refreshServerData = useCallback(async () => {
    if (!auth.currentUser) return;
    const [logsRes, teamRes, catsRes, settingsRes, cfgRes] = await Promise.allSettled([
      adminApi.getAuditLogs('all', 250),
      adminApi.getTeam(),
      adminApi.getCategories(),
      adminApi.getSettings(),
      adminApi.getConfigStatus(),
    ]);
    if (logsRes.status === 'fulfilled' && Array.isArray(logsRes.value.logs)) {
      setAuditLogs((prev) => {
        const seen = new Set(logsRes.value.logs.map((l) => l.id));
        const localOnly = prev.filter((l) => l.id.startsWith('aud_local_') && !seen.has(l.id));
        return [...logsRes.value.logs, ...localOnly]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 500);
      });
    }
    if (teamRes.status === 'fulfilled') setTeamMembers(teamRes.value.members);
    if (catsRes.status === 'fulfilled') setCategoriesMeta(catsRes.value.categories);
    if (settingsRes.status === 'fulfilled') setGeneralSettings(settingsRes.value.settings);
    if (cfgRes.status === 'fulfilled') setConfigStatus(cfgRes.value);
  }, []);

  const recordAudit = useCallback(
    async (payload: {
      action: string;
      module: string;
      targetType: string;
      targetId: string;
      summary: string;
      severity?: 'info' | 'warning' | 'critical';
    }) => {
      const res = await adminApi.logAudit(payload);
      if (res?.log) {
        setAuditLogs((prev) => [res.log, ...prev].slice(0, 500));
      } else if (admin) {
        // Resilient local fallback when backend audit API is unreachable (e.g. GitHub Pages static host)
        const fallbackEntry: AuditLogEntry = {
          id: `aud_local_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          actorUid: admin.uid,
          actorEmail: admin.email,
          actorLevel: admin.level,
          action: payload.action,
          module: payload.module,
          targetType: payload.targetType,
          targetId: payload.targetId,
          summary: payload.summary,
          severity: payload.severity || 'info',
          createdAt: new Date().toISOString(),
        };
        setAuditLogs((prev) => {
          const next = [fallbackEntry, ...prev].slice(0, 500);
          try {
            localStorage.setItem('chop_admin_local_audit', JSON.stringify(next.filter((i) => i.id.startsWith('aud_local_')).slice(0, 200)));
          } catch {
            // ignore storage quota errors
          }
          return next;
        });
      }
    },
    [admin],
  );

  // Verify admin authorization on Firebase auth change
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      clearFirestoreListeners();
      setAuthError(null);
      setAccessDeniedReason(null);
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setAdmin(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        await fbUser.reload().catch(() => undefined);
        const email = (fbUser.email || '').trim().toLowerCase();

        if (!fbUser.emailVerified) {
          setAdmin(null);
          setAccessDeniedReason('unverified_email');
          setAuthLoading(false);
          return;
        }

        // Primary check: Express server verifying Firebase ID token & admin role
        let verifiedProfile: AdminProfile | null = null;
        try {
          const me = await adminApi.getMe();
          verifiedProfile = {
            uid: me.admin.uid,
            email: me.admin.email,
            name: me.admin.name || fbUser.displayName || email.split('@')[0],
            photoUrl: fbUser.photoURL || undefined,
            level: me.admin.level,
            permissions: me.admin.permissions,
          };
        } catch (serverErr) {
          const msg = serverErr instanceof Error ? serverErr.message : '';
          // If server explicitly denied (403/non-admin), respect denial strictly
          if (msg.includes('Accès refusé') || msg.includes('non vérifiée')) {
            setAdmin(null);
            setAccessDeniedReason('not_admin');
            setAuthLoading(false);
            return;
          }

          // Fallback strictly enforced by CHOP-CONNECT's live firestore.rules when backend ADC is absent
          if (email === FIREBASE_CONFIG_META.bootstrapAdminEmail) {
            verifiedProfile = {
              uid: fbUser.uid,
              email,
              name: fbUser.displayName || 'Super Administrateur',
              photoUrl: fbUser.photoURL || undefined,
              level: 'super_admin',
              permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
            };
          } else {
            const adminDoc = await getDoc(doc(db, 'admins', fbUser.uid)).catch(() => null);
            if (adminDoc?.exists()) {
              const data = adminDoc.data() as { level?: AdminLevel };
              const level: AdminLevel = data.level && DEFAULT_ROLE_PERMISSIONS[data.level] ? data.level : 'operations_admin';
              verifiedProfile = {
                uid: fbUser.uid,
                email,
                name: fbUser.displayName || email.split('@')[0],
                photoUrl: fbUser.photoURL || undefined,
                level,
                permissions: DEFAULT_ROLE_PERMISSIONS[level],
              };
            }
          }
        }

        if (!verifiedProfile) {
          setAdmin(null);
          setAccessDeniedReason('not_admin');
          setAuthLoading(false);
          return;
        }

        setAdmin(verifiedProfile);
      } catch (err) {
        setAuthError(getFriendlyError(err, 'Impossible de vérifier vos droits administrateur.'));
        setAdmin(null);
      } finally {
        setAuthLoading(false);
      }
    });

    return () => {
      unsubAuth();
      clearFirestoreListeners();
    };
  }, [clearFirestoreListeners]);

  // Attach real-time Firestore listeners once admin is verified
  useEffect(() => {
    if (!admin) {
      clearFirestoreListeners();
      setUsers([]);
      setShops([]);
      setProducts([]);
      setOrders([]);
      setPayments([]);
      setReports([]);
      setRoleRequests([]);
      setNotifications([]);
      setAdminRegistry([]);
      setMerchantSubscriptions([]);
      setSubscriptionPayments([]);
      setSubscriptionAuditLogs([]);
      return;
    }

    setDataLoading(true);
    setDataErrors([]);
    const errorSet = new Map<string, string>();
    const markSynced = () => setLastSyncedAt(new Date());
    const reportErr = (colName: string, err: unknown) => {
      errorSet.set(colName, `${colName}: ${getFriendlyError(err)}`);
      setDataErrors(Array.from(errorSet.values()));
    };
    const clearErr = (colName: string) => {
      if (errorSet.has(colName)) {
        errorSet.delete(colName);
        setDataErrors(Array.from(errorSet.values()));
      }
    };

    const unsubs: Unsubscribe[] = [
      onSnapshot(
        query(collection(db, 'users'), limit(500)),
        (snap) => {
          setUsers(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }))));
          clearErr('users');
          markSynced();
          setDataLoading(false);
        },
        (err) => {
          reportErr('users', err);
          setDataLoading(false);
        },
      ),
      onSnapshot(
        query(collection(db, 'shops'), limit(500)),
        (snap) => {
          setShops(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as Shop), id: d.id }))));
          clearErr('shops');
          markSynced();
        },
        (err) => reportErr('shops', err),
      ),
      onSnapshot(
        query(collection(db, 'products'), limit(500)),
        (snap) => {
          setProducts(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }))));
          clearErr('products');
          markSynced();
        },
        (err) => reportErr('products', err),
      ),
      onSnapshot(
        query(collection(db, 'orders'), limit(500)),
        (snap) => {
          setOrders(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }))));
          clearErr('orders');
          markSynced();
        },
        (err) => reportErr('orders', err),
      ),
      onSnapshot(
        query(collection(db, 'payments'), limit(500)),
        (snap) => {
          setPayments(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as PaymentRecord), id: d.id }))));
          clearErr('payments');
          markSynced();
        },
        (err) => reportErr('payments', err),
      ),
      onSnapshot(
        query(collection(db, 'reports'), limit(300)),
        (snap) => {
          setReports(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as ReportRecord), id: d.id }))));
          clearErr('reports');
          markSynced();
        },
        (err) => reportErr('reports', err),
      ),
      onSnapshot(
        query(collection(db, 'roleRequests'), limit(300)),
        (snap) => {
          setRoleRequests(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as RoleChangeRequest), id: d.id }))));
          clearErr('roleRequests');
          markSynced();
        },
        (err) => reportErr('roleRequests', err),
      ),
      onSnapshot(
        query(collection(db, 'notifications'), limit(250)),
        (snap) => {
          setNotifications(sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }))));
          clearErr('notifications');
          markSynced();
        },
        (err) => reportErr('notifications', err),
      ),
      onSnapshot(
        query(collection(db, 'admins'), limit(100)),
        (snap) => {
          setAdminRegistry(snap.docs.map((d) => ({ ...(d.data() as AdminRegistryEntry), uid: d.id })));
          clearErr('admins');
        },
        (err) => reportErr('admins', err),
      ),
      onSnapshot(
        doc(db, 'platformSettings', 'global'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            const rate = data?.commissionRate;
            if (typeof rate === 'number' && Number.isFinite(rate)) {
              setCommissionRate(rate);
            }
            const subPrice = data?.subscriptionAmountXof;
            if (typeof subPrice === 'number' && Number.isFinite(subPrice) && subPrice >= 100) {
              setSubscriptionAmountXof(subPrice);
            }
          }
          clearErr('platformSettings');
        },
        (err) => reportErr('platformSettings', err),
      ),
      onSnapshot(
        query(collection(db, 'merchantSubscriptions'), limit(500)),
        (snap) => {
          setMerchantSubscriptions(
            sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as MerchantSubscription), merchantId: d.id }))),
          );
          clearErr('merchantSubscriptions');
          markSynced();
        },
        (err) => reportErr('merchantSubscriptions', err),
      ),
      onSnapshot(
        query(collection(db, 'subscriptionPayments'), limit(500)),
        (snap) => {
          setSubscriptionPayments(
            sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as SubscriptionPayment), id: d.id }))),
          );
          clearErr('subscriptionPayments');
          markSynced();
        },
        (err) => reportErr('subscriptionPayments', err),
      ),
      onSnapshot(
        query(collection(db, 'subscriptionAuditLogs'), limit(300)),
        (snap) => {
          setSubscriptionAuditLogs(
            sortByCreatedDesc(snap.docs.map((d) => ({ ...(d.data() as SubscriptionAuditLog), id: d.id }))),
          );
          clearErr('subscriptionAuditLogs');
          markSynced();
        },
        (err) => reportErr('subscriptionAuditLogs', err),
      ),
    ];

    unsubsRef.current = unsubs;
    void refreshServerData();

    return () => {
      clearFirestoreListeners();
    };
  }, [admin, clearFirestoreListeners, refreshServerData]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(getFriendlyError(err, 'Connexion Google impossible.'));
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setAuthError(getFriendlyError(err, 'Connexion impossible.'));
      throw err;
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      notify('E-mail de vérification envoyé. Vérifiez votre boîte de réception.', 'success');
    } catch (err) {
      notify(getFriendlyError(err, 'Impossible d’envoyer l’e-mail de vérification.'), 'error');
    }
  }, [notify]);

  const logout = useCallback(async () => {
    clearFirestoreListeners();
    await signOut(auth);
    setAdmin(null);
    setAccessDeniedReason(null);
    setAuditLogs([]);
  }, [clearFirestoreListeners]);

  const hasPermission = useCallback(
    (perm: AdminPermission) => {
      if (!admin) return false;
      return admin.permissions.includes(perm);
    },
    [admin],
  );

  const value = useMemo<AdminContextValue>(
    () => ({
      theme,
      toggleTheme,
      authLoading,
      firebaseUser,
      admin,
      authError,
      accessDeniedReason,
      signInWithGoogle,
      signInWithEmail,
      resendVerificationEmail,
      logout,
      hasPermission,
      dataLoading,
      dataErrors,
      lastSyncedAt,
      users,
      shops,
      products,
      orders,
      payments,
      reports,
      roleRequests,
      notifications,
      adminRegistry,
      merchantSubscriptions,
      subscriptionPayments,
      subscriptionAuditLogs,
      commissionRate,
      subscriptionAmountXof,
      auditLogs,
      teamMembers,
      categoriesMeta,
      generalSettings,
      configStatus,
      recordAudit,
      refreshServerData,
      toasts,
      notify,
      dismissToast,
    }),
    [
      theme,
      toggleTheme,
      authLoading,
      firebaseUser,
      admin,
      authError,
      accessDeniedReason,
      signInWithGoogle,
      signInWithEmail,
      resendVerificationEmail,
      logout,
      hasPermission,
      dataLoading,
      dataErrors,
      lastSyncedAt,
      users,
      shops,
      products,
      orders,
      payments,
      reports,
      roleRequests,
      notifications,
      adminRegistry,
      merchantSubscriptions,
      subscriptionPayments,
      subscriptionAuditLogs,
      commissionRate,
      subscriptionAmountXof,
      auditLogs,
      teamMembers,
      categoriesMeta,
      generalSettings,
      configStatus,
      recordAudit,
      refreshServerData,
      toasts,
      notify,
      dismissToast,
    ],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin doit être utilisé dans AdminProvider');
  return ctx;
}
