import { auth } from '../firebase';
import type {
  AdminLevel,
  AdminPermission,
  AdminTeamMember,
  AuditLogEntry,
  CategoryMetadata,
  GeneralSettings,
  ServerConfigStatus,
  StorageFileItem,
} from '../types/admin';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');

async function getBearerHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : '';
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const headers = await getBearerHeaders(isFormData ? undefined : { 'Content-Type': 'application/json' });
  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (!resp.ok) {
      throw new Error(`API serveur indisponible (${resp.status})`);
    }
    throw new Error('API serveur indisponible sur cet hébergement statique.');
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `Erreur serveur (${resp.status})`);
  }
  return data as T;
}

export const adminApi = {
  getMe: () =>
    requestJson<{
      admin: { uid: string; email: string; name: string; emailVerified: boolean; level: AdminLevel; permissions: AdminPermission[] };
      roleMatrix: Record<AdminLevel, AdminPermission[]>;
    }>('/api/admin/me'),

  getConfigStatus: () => requestJson<ServerConfigStatus>('/api/admin/config-status'),

  getAuditLogs: (moduleFilter = 'all', limit = 200) =>
    requestJson<{ logs: AuditLogEntry[] }>(
      `/api/admin/audit-logs?module=${encodeURIComponent(moduleFilter)}&limit=${encodeURIComponent(String(limit))}`,
    ),

  logAudit: (payload: {
    action: string;
    module: string;
    targetType: string;
    targetId: string;
    summary: string;
    severity?: 'info' | 'warning' | 'critical';
  }) =>
    requestJson<{ log: AuditLogEntry }>('/api/admin/audit-logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).catch(() => null),

  getTeam: () =>
    requestJson<{ members: AdminTeamMember[]; roleMatrix: Record<AdminLevel, AdminPermission[]> }>('/api/admin/team'),

  addTeamMember: (payload: { uid: string; email: string; displayName: string; level: AdminLevel }) =>
    requestJson<{ member: AdminTeamMember }>('/api/admin/team', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTeamMember: (uid: string, payload: { level?: AdminLevel; active?: boolean }) =>
    requestJson<{ member: AdminTeamMember }>(`/api/admin/team/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  removeTeamMember: (uid: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/team/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
    }),

  getCategories: () => requestJson<{ categories: CategoryMetadata[] }>('/api/admin/categories'),

  updateCategory: (id: string, payload: Partial<Pick<CategoryMetadata, 'description' | 'isFeatured' | 'isVisible' | 'sortOrder'>>) =>
    requestJson<{ category: CategoryMetadata }>(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getSettings: () => requestJson<{ settings: GeneralSettings }>('/api/admin/settings'),

  updateSettings: (payload: Partial<GeneralSettings>) =>
    requestJson<{ settings: GeneralSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listStorageFiles: (prefix = '') =>
    requestJson<{
      configured: boolean;
      projectRef: string;
      bucket: string;
      prefix?: string;
      files: StorageFileItem[];
      message?: string;
      error?: string;
    }>(`/api/admin/storage/files?prefix=${encodeURIComponent(prefix)}`),

  uploadStorageFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return requestJson<{ path: string; publicUrl: string; size: number; mimetype: string }>('/api/admin/storage/upload', {
      method: 'POST',
      body: fd,
    });
  },

  deleteStorageFile: (path: string) =>
    requestJson<{ ok: boolean }>('/api/admin/storage/files', {
      method: 'DELETE',
      body: JSON.stringify({ path }),
    }),
};
