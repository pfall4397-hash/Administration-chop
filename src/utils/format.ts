import type { AdminLevel, OrderStatus, PaymentMethod, PaymentRecordStatus, PaymentStatus, ReportStatus, RoleRequestStatus, UserRole } from '../types/admin';

export function formatXOF(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('fr-FR').format(safe)} FCFA`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('fr-FR').format(Math.round(value));
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function toJsDate(value: unknown): Date | null {
  if (!value) return null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
    return new Date((value as { seconds: number }).seconds * 1000);
  }
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatDateTime(value: unknown): string {
  const date = toJsDate(value);
  if (!date) return '—';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(value: unknown): string {
  const date = toJsDate(value);
  if (!date) return '—';
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatRelativeDate(value: unknown): string {
  const date = toJsDate(value);
  if (!date) return 'Récent';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'À l’instant';
  if (diffSec < 3600) return `Il y a ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Il y a ${Math.floor(diffSec / 3600)} h`;
  if (diffSec < 7 * 86400) return `Il y a ${Math.floor(diffSec / 86400)} j`;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'id';
}

export function clampStr(raw: string, maxLength: number): string {
  return raw.trim().slice(0, maxLength);
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getInitials(name?: string): string {
  if (!name) return 'CC';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getFriendlyError(err: unknown, fallback = 'Une erreur est survenue.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return host
      ? `Le domaine « ${host} » doit être ajouté dans Firebase Authentication → Domaines autorisés.`
      : 'Ce domaine doit être ajouté dans Firebase Authentication → Domaines autorisés.';
  }
  if (raw.includes('auth/popup-closed-by-user')) return 'Fenêtre de connexion fermée avant la validation.';
  if (raw.includes('auth/popup-blocked')) return 'La fenêtre de connexion a été bloquée par le navigateur.';
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Identifiants incorrects. Vérifiez votre adresse e-mail et votre mot de passe.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Permissions insuffisantes pour accéder à cette ressource Firestore.';
  }
  if (raw.includes('failed-precondition')) {
    return 'Index Firestore en cours de préparation ou manquant.';
  }
  return raw || fallback;
}

export function downloadCsvBlob(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ROLE_META: Record<UserRole, { label: string; tone: string }> = {
  admin: { label: 'Administrateur', tone: 'text-emerald-700 dark:text-emerald-400' },
  merchant: { label: 'Commerçant', tone: 'text-sky-700 dark:text-sky-400' },
  courier: { label: 'Livreur', tone: 'text-amber-700 dark:text-amber-400' },
  client: { label: 'Client', tone: 'text-slate-600 dark:text-slate-400' },
};

export const ADMIN_LEVEL_META: Record<AdminLevel, { label: string; description: string }> = {
  super_admin: { label: 'Super Admin', description: 'Accès complet, équipe admin, commissions et paramètres critiques.' },
  operations_admin: { label: 'Admin Opérations', description: 'Commandes, livraisons, livreurs, boutiques et validation des inscriptions.' },
  finance_admin: { label: 'Admin Finance', description: 'Paiements, remboursements, commissions et exports financiers.' },
  moderator: { label: 'Modérateur', description: 'Produits, catégories, boutiques, réclamations et notifications.' },
  analyst: { label: 'Analyste (lecture)', description: 'Tableaux de bord, rapports, exports CSV et journal d’audit.' },
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: string }> = {
  pending: { label: 'En attente', tone: 'text-amber-700 dark:text-amber-400' },
  confirmed: { label: 'Confirmée', tone: 'text-sky-700 dark:text-sky-400' },
  preparing: { label: 'En préparation', tone: 'text-sky-700 dark:text-sky-300' },
  in_delivery: { label: 'En livraison', tone: 'text-emerald-700 dark:text-emerald-400' },
  delivered: { label: 'Livrée', tone: 'text-emerald-800 dark:text-emerald-300' },
  cancelled: { label: 'Annulée', tone: 'text-slate-500 dark:text-slate-400' },
  disputed: { label: 'Réclamation', tone: 'text-rose-700 dark:text-rose-400' },
  refunded: { label: 'Remboursée', tone: 'text-amber-700 dark:text-amber-300' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  wave: 'Wave Business',
  orange_money: 'Orange Money',
  free_money: 'Free Money',
  card: 'Carte bancaire',
  cod: 'Paiement à la livraison',
};

export const PAYMENT_STATUS_META: Record<PaymentStatus | PaymentRecordStatus, { label: string; tone: string }> = {
  pending: { label: 'En attente', tone: 'text-amber-700 dark:text-amber-400' },
  paid: { label: 'Payé', tone: 'text-emerald-700 dark:text-emerald-400' },
  succeeded: { label: 'Payé', tone: 'text-emerald-700 dark:text-emerald-400' },
  refunded: { label: 'Remboursé', tone: 'text-amber-700 dark:text-amber-300' },
  failed: { label: 'Échoué', tone: 'text-rose-700 dark:text-rose-400' },
};

export const REPORT_STATUS_META: Record<ReportStatus, { label: string; tone: string }> = {
  open: { label: 'Ouvert', tone: 'text-rose-700 dark:text-rose-400' },
  investigating: { label: 'En cours', tone: 'text-sky-700 dark:text-sky-400' },
  resolved: { label: 'Résolu', tone: 'text-emerald-700 dark:text-emerald-400' },
  dismissed: { label: 'Ignoré', tone: 'text-slate-500 dark:text-slate-400' },
};

export const ROLE_REQUEST_STATUS_META: Record<RoleRequestStatus, { label: string; tone: string }> = {
  pending: { label: 'En attente', tone: 'text-amber-700 dark:text-amber-400' },
  approved: { label: 'Approuvée', tone: 'text-emerald-700 dark:text-emerald-400' },
  rejected: { label: 'Refusée', tone: 'text-rose-700 dark:text-rose-400' },
};
