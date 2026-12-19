import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

type AdminLevel = 'super_admin' | 'operations_admin' | 'finance_admin' | 'moderator' | 'analyst';

type AdminPermission =
  | 'dashboard.read'
  | 'users.read'
  | 'users.write'
  | 'roles.validate'
  | 'shops.read'
  | 'shops.write'
  | 'products.read'
  | 'products.write'
  | 'categories.manage'
  | 'orders.read'
  | 'orders.write'
  | 'deliveries.manage'
  | 'payments.read'
  | 'payments.refund'
  | 'commissions.manage'
  | 'reports.manage'
  | 'notifications.send'
  | 'analytics.export'
  | 'audit.read'
  | 'settings.manage'
  | 'admins.manage'
  | 'storage.manage';

const ROLE_PERMISSIONS: Record<AdminLevel, AdminPermission[]> = {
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

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0631129888').trim();
const FIREBASE_DATABASE_ID = (process.env.FIREBASE_DATABASE_ID || 'ai-studio-4d3573c0-6341-4a8f-80c4-0c8ac1e40474').trim();
const BOOTSTRAP_ADMIN_EMAIL = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'pfall4397@gmail.com').trim().toLowerCase();

const DEFAULT_SUPABASE_URL = 'https://qctnusdxyhpzolubnjkf.supabase.co';
const RAW_SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_ANON_KEY = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const SUPABASE_BUCKET = (process.env.SUPABASE_STORAGE_BUCKET || process.env.VITE_SUPABASE_STORAGE_BUCKET || 'shopconnect-media').trim();

// Strict SSRF guard for Supabase Storage proxy
function getValidatedSupabaseOrigin(): string | null {
  try {
    const parsed = new URL(RAW_SUPABASE_URL);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('.supabase.co')) return null;
    if (host.includes('localhost') || host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.')) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const SUPABASE_ORIGIN = getValidatedSupabaseOrigin();

// Firebase Admin SDK initialization (reuses existing CHOP CONNECT project)
let firebaseAdminApp: App | null = null;
let adminDb: Firestore | null = null;
let firebaseAdminMode: 'service_account' | 'adc' | 'unavailable' = 'unavailable';

try {
  const saRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (saRaw) {
    const parsedSa = JSON.parse(saRaw);
    firebaseAdminApp = getApps().length
      ? getApp()
      : initializeApp({
          credential: cert(parsedSa),
          projectId: parsedSa.project_id || FIREBASE_PROJECT_ID,
        });
    firebaseAdminMode = 'service_account';
  } else if (FIREBASE_PROJECT_ID) {
    firebaseAdminApp = getApps().length ? getApp() : initializeApp({ projectId: FIREBASE_PROJECT_ID });
    firebaseAdminMode = 'adc';
  }
  if (firebaseAdminApp) {
    adminDb = FIREBASE_DATABASE_ID ? getFirestore(firebaseAdminApp, FIREBASE_DATABASE_ID) : getFirestore(firebaseAdminApp);
  }
} catch (err) {
  console.warn('[CHOP CONNECT ADMIN] Initialisation Firebase Admin limitée:', err instanceof Error ? err.message : 'erreur');
  firebaseAdminApp = null;
  adminDb = null;
  firebaseAdminMode = 'unavailable';
}

interface VerifiedAdmin {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  level: AdminLevel;
  permissions: AdminPermission[];
}

interface AdminTeamMember {
  uid: string;
  email: string;
  displayName: string;
  level: AdminLevel;
  active: boolean;
  createdAt: string;
  createdBy: string;
}

interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorLevel: AdminLevel;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  summary: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt: string;
}

interface CategoryMetadata {
  id: string;
  name: string;
  description: string;
  slug: string;
  isFeatured: boolean;
  isVisible: boolean;
  sortOrder: number;
  updatedAt: string;
}

interface GeneralSettings {
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  defaultDeliveryFee: number;
  defaultCity: string;
  maintenanceMode: boolean;
  autoVerifyMerchants: boolean;
  allowNewRegistrations: boolean;
  maxImagesPerProduct: number;
  waveInstructions: string;
  updatedAt: string;
  updatedBy: string;
}

// In-memory runtime stores synced with Firestore whenever credentials allow
const adminTeamStore = new Map<string, AdminTeamMember>();
const auditLogsStore: AuditLogEntry[] = [];
const categoriesStore: CategoryMetadata[] = [
  { id: 'mode-wax', name: 'Mode & Wax', description: 'Boubous, pagnes wax, prêt-à-porter et accessoires créateurs.', slug: 'mode-wax', isFeatured: true, isVisible: true, sortOrder: 1, updatedAt: new Date().toISOString() },
  { id: 'electronique', name: 'Électronique', description: 'Smartphones, audio, accessoires high-tech et informatique.', slug: 'electronique', isFeatured: true, isVisible: true, sortOrder: 2, updatedAt: new Date().toISOString() },
  { id: 'beaute-soins', name: 'Beauté & Soins', description: 'Cosmétiques naturels, beurre de karité, parfums et bien-être.', slug: 'beaute-soins', isFeatured: true, isVisible: true, sortOrder: 3, updatedAt: new Date().toISOString() },
  { id: 'maison-artisanat', name: 'Maison & Artisanat', description: 'Décoration intérieure, vannerie, mobilier et savoir-faire local.', slug: 'maison-artisanat', isFeatured: false, isVisible: true, sortOrder: 4, updatedAt: new Date().toISOString() },
  { id: 'alimentation', name: 'Alimentation', description: 'Produits locaux, épicerie fine, jus artisanaux et spécialités.', slug: 'alimentation', isFeatured: false, isVisible: true, sortOrder: 5, updatedAt: new Date().toISOString() },
  { id: 'sport-loisirs', name: 'Sport & Loisirs', description: 'Équipements sportifs, tenues fitness et loisirs urbains.', slug: 'sport-loisirs', isFeatured: false, isVisible: true, sortOrder: 6, updatedAt: new Date().toISOString() },
  { id: 'services', name: 'Services', description: 'Prestations professionnelles, livraison express et services locaux.', slug: 'services', isFeatured: false, isVisible: true, sortOrder: 7, updatedAt: new Date().toISOString() },
];

let generalSettingsStore: GeneralSettings = {
  platformName: 'CHOP CONNECT',
  supportEmail: 'pfall4397@gmail.com',
  supportPhone: '+221 77 000 00 00',
  defaultDeliveryFee: 1500,
  defaultCity: 'Dakar',
  maintenanceMode: false,
  autoVerifyMerchants: false,
  allowNewRegistrations: true,
  maxImagesPerProduct: 3,
  waveInstructions: 'Paiement instantané Wave Business · 0 % frais côté client.',
  updatedAt: new Date().toISOString(),
  updatedBy: BOOTSTRAP_ADMIN_EMAIL,
};

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[<>]/g, '').slice(0, maxLen);
}

function isSafeId(val: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

function isSafeStoragePath(raw: string): boolean {
  if (!raw || raw.length > 260) return false;
  if (raw.startsWith('/') || raw.includes('..') || raw.includes('\\') || raw.includes('\0')) return false;
  return /^[a-zA-Z0-9_.\-/]+$/.test(raw);
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function appendAuditEntry(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
  const created: AuditLogEntry = {
    ...entry,
    id: `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  auditLogsStore.unshift(created);
  if (auditLogsStore.length > 500) auditLogsStore.length = 500;

  // Attempt best-effort sync to Firestore auditLogs (won't fail request if rules haven't added auditLogs yet)
  if (adminDb) {
    adminDb
      .collection('auditLogs')
      .doc(created.id)
      .set(created)
      .catch(() => {
        // Silent fallback to runtime memory store if IAM/rules are restricted
      });
  }
  return created;
}

async function resolveAdminLevel(uid: string, email: string): Promise<AdminLevel | null> {
  if (email === BOOTSTRAP_ADMIN_EMAIL) return 'super_admin';

  const localMember = adminTeamStore.get(uid);
  if (localMember) {
    return localMember.active ? localMember.level : null;
  }

  for (const member of adminTeamStore.values()) {
    if (member.email.toLowerCase() === email && member.active) {
      return member.level;
    }
  }

  if (adminDb) {
    try {
      const snap = await adminDb.collection('admins').doc(uid).get();
      if (snap.exists) {
        const data = snap.data() as { level?: AdminLevel; active?: boolean } | undefined;
        if (data?.active === false) return null;
        const level = data?.level && ROLE_PERMISSIONS[data.level] ? data.level : 'operations_admin';
        return level;
      }
    } catch {
      // Fallback: deny if not bootstrap admin and Firestore admin check fails
    }
  }

  return null;
}

type AdminRequest = Request & { admin?: VerifiedAdmin };

async function requireVerifiedAdmin(req: AdminRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.header('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const idToken = match ? match[1].trim() : '';

  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Authentification requise : jeton Firebase manquant.' });
    return;
  }

  if (!firebaseAdminApp) {
    res.status(503).json({
      error: 'Vérification serveur Firebase Admin indisponible. Configurez FIREBASE_SERVICE_ACCOUNT_JSON côté serveur.',
    });
    return;
  }

  try {
    const decoded = await getAuth(firebaseAdminApp).verifyIdToken(idToken);
    const email = (decoded.email || '').trim().toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);

    if (!email || !emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail non vérifiée. Veuillez confirmer votre compte avant d’accéder à la console.' });
      return;
    }

    const level = await resolveAdminLevel(decoded.uid, email);
    if (!level) {
      res.status(403).json({ error: 'Accès refusé : ce compte n’est pas autorisé comme administrateur CHOP CONNECT.' });
      return;
    }

    req.admin = {
      uid: decoded.uid,
      email,
      name: decoded.name || email.split('@')[0] || 'Administrateur',
      emailVerified,
      level,
      permissions: ROLE_PERMISSIONS[level],
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expirée ou jeton Firebase invalide. Veuillez vous reconnecter.' });
  }
}

function requirePermission(permission: AdminPermission) {
  return (req: AdminRequest, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!req.admin.permissions.includes(permission)) {
      res.status(403).json({
        error: `Permission insuffisante (${permission}) pour le niveau ${req.admin.level}.`,
      });
      return;
    }
    next();
  };
}

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Security headers (compatible with AI Studio iframe embedding)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Strict CORS only for explicitly configured origins (never wildcard on authenticated routes)
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.header('Origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (ALLOWED_UPLOAD_MIMES.has(baseMime)) {
      cb(null, true);
    } else {
      cb(new Error('Format de fichier non autorisé (images, vidéos MP4/WebM ou audio uniquement).'));
    }
  },
});

// --- Public health endpoint ---
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'chop-connect-admin',
    timestamp: new Date().toISOString(),
  });
});

// --- Protected Admin Endpoints ---

app.get('/api/admin/me', requireVerifiedAdmin, (req: AdminRequest, res: Response) => {
  res.json({
    admin: req.admin,
    roleMatrix: ROLE_PERMISSIONS,
  });
});

app.get('/api/admin/config-status', requireVerifiedAdmin, (_req: AdminRequest, res: Response) => {
  res.json({
    firebase: {
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID,
      adminMode: firebaseAdminMode,
      bootstrapEmail: BOOTSTRAP_ADMIN_EMAIL,
    },
    supabase: {
      projectRef: 'qctnusdxyhpzolubnjkf',
      origin: SUPABASE_ORIGIN,
      bucket: SUPABASE_BUCKET,
      hasServiceRoleKey: Boolean(SUPABASE_SERVICE_ROLE_KEY),
      hasAnonKey: Boolean(SUPABASE_ANON_KEY),
    },
  });
});

// Audit logs
app.get('/api/admin/audit-logs', requireVerifiedAdmin, requirePermission('audit.read'), async (req: AdminRequest, res: Response) => {
  const limitRaw = Number(req.query.limit || 200);
  const maxItems = Number.isFinite(limitRaw) ? Math.min(Math.max(10, Math.floor(limitRaw)), 500) : 200;
  const moduleFilter = sanitizeText(req.query.module, 40);

  let merged = [...auditLogsStore];
  if (adminDb && merged.length < maxItems) {
    try {
      const snap = await adminDb.collection('auditLogs').orderBy('createdAt', 'desc').limit(maxItems).get();
      const existingIds = new Set(merged.map((l) => l.id));
      for (const docSnap of snap.docs) {
        if (!existingIds.has(docSnap.id)) {
          merged.push(docSnap.data() as AuditLogEntry);
        }
      }
      merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      // Ignore if Firestore auditLogs rule/index not yet deployed
    }
  }

  if (moduleFilter && moduleFilter !== 'all') {
    merged = merged.filter((item) => item.module === moduleFilter);
  }

  res.json({ logs: merged.slice(0, maxItems) });
});

app.post('/api/admin/audit-logs', requireVerifiedAdmin, (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const action = sanitizeText(req.body?.action, 80);
  const moduleName = sanitizeText(req.body?.module, 40);
  const targetType = sanitizeText(req.body?.targetType, 40);
  const targetId = sanitizeText(req.body?.targetId, 128);
  const summary = sanitizeText(req.body?.summary, 400);
  const severityRaw = req.body?.severity;
  const severity: AuditLogEntry['severity'] =
    severityRaw === 'critical' || severityRaw === 'warning' ? severityRaw : 'info';

  if (!action || !moduleName || !summary) {
    res.status(400).json({ error: 'Champs d’audit incomplets.' });
    return;
  }

  const entry = appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action,
    module: moduleName,
    targetType: targetType || 'system',
    targetId: targetId || '-',
    summary,
    severity,
  });

  res.status(201).json({ log: entry });
});

// Multi-level admin team management (super_admin strictly)
app.get('/api/admin/team', requireVerifiedAdmin, requirePermission('audit.read'), (_req: AdminRequest, res: Response) => {
  const members: AdminTeamMember[] = [
    {
      uid: 'bootstrap',
      email: BOOTSTRAP_ADMIN_EMAIL,
      displayName: 'Super-Administrateur Principal',
      level: 'super_admin',
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'system',
    },
    ...Array.from(adminTeamStore.values()),
  ];
  res.json({ members, roleMatrix: ROLE_PERMISSIONS });
});

app.post('/api/admin/team', requireVerifiedAdmin, requirePermission('admins.manage'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const uid = sanitizeText(req.body?.uid, 128);
  const email = sanitizeText(req.body?.email, 120).toLowerCase();
  const displayName = sanitizeText(req.body?.displayName, 80);
  const level = req.body?.level as AdminLevel;

  if (!isSafeId(uid) || !email.includes('@') || !ROLE_PERMISSIONS[level]) {
    res.status(400).json({ error: 'Données administrateur invalides (UID, e-mail ou niveau).' });
    return;
  }

  const member: AdminTeamMember = {
    uid,
    email,
    displayName: displayName || email.split('@')[0],
    level,
    active: true,
    createdAt: new Date().toISOString(),
    createdBy: admin.email,
  };
  adminTeamStore.set(uid, member);

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'admin.role_granted',
    module: 'settings',
    targetType: 'admin',
    targetId: uid,
    summary: `Attribution du niveau ${level} à ${email}`,
    severity: 'critical',
  });

  res.status(201).json({ member });
});

app.patch('/api/admin/team/:uid', requireVerifiedAdmin, requirePermission('admins.manage'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const uid = sanitizeText(req.params.uid, 128);
  const existing = adminTeamStore.get(uid);
  if (!existing) {
    res.status(404).json({ error: 'Administrateur secondaire introuvable.' });
    return;
  }

  const nextLevel = req.body?.level as AdminLevel | undefined;
  if (nextLevel && ROLE_PERMISSIONS[nextLevel]) existing.level = nextLevel;
  if (typeof req.body?.active === 'boolean') existing.active = req.body.active;
  adminTeamStore.set(uid, existing);

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'admin.role_updated',
    module: 'settings',
    targetType: 'admin',
    targetId: uid,
    summary: `Mise à jour de ${existing.email} (${existing.level}, actif: ${existing.active ? 'oui' : 'non'})`,
    severity: 'critical',
  });

  res.json({ member: existing });
});

app.delete('/api/admin/team/:uid', requireVerifiedAdmin, requirePermission('admins.manage'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const uid = sanitizeText(req.params.uid, 128);
  const existing = adminTeamStore.get(uid);
  if (!existing) {
    res.status(404).json({ error: 'Administrateur secondaire introuvable.' });
    return;
  }
  adminTeamStore.delete(uid);

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'admin.role_revoked',
    module: 'settings',
    targetType: 'admin',
    targetId: uid,
    summary: `Révocation des droits administrateur pour ${existing.email}`,
    severity: 'critical',
  });

  res.json({ ok: true });
});

// Categories metadata endpoints
app.get('/api/admin/categories', requireVerifiedAdmin, (_req: AdminRequest, res: Response) => {
  res.json({ categories: categoriesStore });
});

app.patch('/api/admin/categories/:id', requireVerifiedAdmin, requirePermission('categories.manage'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const id = sanitizeText(req.params.id, 64);
  const cat = categoriesStore.find((c) => c.id === id);
  if (!cat) {
    res.status(404).json({ error: 'Catégorie introuvable.' });
    return;
  }

  if (typeof req.body?.description === 'string') cat.description = sanitizeText(req.body.description, 240);
  if (typeof req.body?.isFeatured === 'boolean') cat.isFeatured = req.body.isFeatured;
  if (typeof req.body?.isVisible === 'boolean') cat.isVisible = req.body.isVisible;
  if (typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)) {
    cat.sortOrder = Math.max(1, Math.min(99, Math.floor(req.body.sortOrder)));
  }
  cat.updatedAt = new Date().toISOString();

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'category.updated',
    module: 'categories',
    targetType: 'category',
    targetId: cat.id,
    summary: `Mise à jour de la catégorie « ${cat.name} »`,
    severity: 'info',
  });

  res.json({ category: cat });
});

// General settings endpoints
app.get('/api/admin/settings', requireVerifiedAdmin, (_req: AdminRequest, res: Response) => {
  res.json({ settings: generalSettingsStore });
});

app.patch('/api/admin/settings', requireVerifiedAdmin, requirePermission('settings.manage'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const body = req.body || {};

  if (typeof body.platformName === 'string' && body.platformName.trim()) {
    generalSettingsStore.platformName = sanitizeText(body.platformName, 60);
  }
  if (typeof body.supportEmail === 'string' && body.supportEmail.includes('@')) {
    generalSettingsStore.supportEmail = sanitizeText(body.supportEmail, 120);
  }
  if (typeof body.supportPhone === 'string') {
    generalSettingsStore.supportPhone = sanitizeText(body.supportPhone, 30);
  }
  if (typeof body.defaultDeliveryFee === 'number' && Number.isFinite(body.defaultDeliveryFee)) {
    generalSettingsStore.defaultDeliveryFee = Math.max(0, Math.min(50000, Math.round(body.defaultDeliveryFee)));
  }
  if (typeof body.defaultCity === 'string' && body.defaultCity.trim()) {
    generalSettingsStore.defaultCity = sanitizeText(body.defaultCity, 60);
  }
  if (typeof body.maintenanceMode === 'boolean') generalSettingsStore.maintenanceMode = body.maintenanceMode;
  if (typeof body.autoVerifyMerchants === 'boolean') generalSettingsStore.autoVerifyMerchants = body.autoVerifyMerchants;
  if (typeof body.allowNewRegistrations === 'boolean') generalSettingsStore.allowNewRegistrations = body.allowNewRegistrations;
  if (typeof body.maxImagesPerProduct === 'number' && Number.isFinite(body.maxImagesPerProduct)) {
    generalSettingsStore.maxImagesPerProduct = Math.max(1, Math.min(10, Math.floor(body.maxImagesPerProduct)));
  }
  if (typeof body.waveInstructions === 'string') {
    generalSettingsStore.waveInstructions = sanitizeText(body.waveInstructions, 280);
  }
  generalSettingsStore.updatedAt = new Date().toISOString();
  generalSettingsStore.updatedBy = admin.email;

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'settings.updated',
    module: 'settings',
    targetType: 'platformSettings',
    targetId: 'general',
    summary: 'Paramètres généraux de la plateforme mis à jour',
    severity: generalSettingsStore.maintenanceMode ? 'warning' : 'info',
  });

  res.json({ settings: generalSettingsStore });
});

// Supabase Storage proxy (keeps SUPABASE_SERVICE_ROLE_KEY strictly on server)
app.get('/api/admin/storage/files', requireVerifiedAdmin, requirePermission('storage.manage'), async (req: AdminRequest, res: Response) => {
  const key = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
  if (!SUPABASE_ORIGIN || !key) {
    res.json({
      configured: false,
      projectRef: 'qctnusdxyhpzolubnjkf',
      bucket: SUPABASE_BUCKET,
      files: [],
      message: 'Ajoutez SUPABASE_SERVICE_ROLE_KEY (recommandé côté serveur) ou VITE_SUPABASE_ANON_KEY pour explorer les médias.',
    });
    return;
  }

  const prefix = sanitizeText(req.query.prefix, 80);
  if (prefix && !isSafeStoragePath(prefix)) {
    res.status(400).json({ error: 'Préfixe de dossier invalide.' });
    return;
  }

  try {
    const resp = await fetch(`${SUPABASE_ORIGIN}/storage/v1/object/list/${encodeURIComponent(SUPABASE_BUCKET)}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prefix,
        limit: 100,
        offset: 0,
        sortBy: { column: 'created_at', order: 'desc' },
      }),
    });

    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { message?: string };
      res.status(resp.status).json({
        configured: true,
        error: errData.message || 'Impossible de lister les fichiers Supabase Storage.',
        files: [],
      });
      return;
    }

    const items = (await resp.json()) as Array<{
      name: string;
      id?: string | null;
      updated_at?: string;
      created_at?: string;
      metadata?: { size?: number; mimetype?: string };
    }>;

    const files = (Array.isArray(items) ? items : []).map((item) => {
      const objectPath = prefix ? `${prefix.replace(/\/$/, '')}/${item.name}` : item.name;
      return {
        name: item.name,
        path: objectPath,
        isFolder: !item.id,
        size: item.metadata?.size || 0,
        mimetype: item.metadata?.mimetype || '',
        createdAt: item.created_at || item.updated_at || '',
        publicUrl: item.id
          ? `${SUPABASE_ORIGIN}/storage/v1/object/public/${encodeURIComponent(SUPABASE_BUCKET)}/${objectPath
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`
          : null,
      };
    });

    res.json({
      configured: true,
      projectRef: 'qctnusdxyhpzolubnjkf',
      bucket: SUPABASE_BUCKET,
      prefix,
      files,
    });
  } catch {
    res.status(502).json({ error: 'Erreur réseau lors de la connexion à Supabase Storage.' });
  }
});

app.post(
  '/api/admin/storage/upload',
  requireVerifiedAdmin,
  requirePermission('storage.manage'),
  upload.single('file'),
  async (req: AdminRequest, res: Response) => {
    const admin = req.admin!;
    const key = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
    if (!SUPABASE_ORIGIN || !key) {
      res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Aucun fichier fourni.' });
      return;
    }

    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'media';
    const objectPath = `admin/${Date.now()}_${safeName}`;
    const baseMime = (req.file.mimetype || 'application/octet-stream').split(';')[0].trim().toLowerCase();

    try {
      const resp = await fetch(
        `${SUPABASE_ORIGIN}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${objectPath}`,
        {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': baseMime,
            'x-upsert': 'true',
          },
          body: new Uint8Array(req.file.buffer),
        },
      );
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { message?: string };
        res.status(resp.status).json({ error: errData.message || 'Échec du téléversement Supabase.' });
        return;
      }

      const publicUrl = `${SUPABASE_ORIGIN}/storage/v1/object/public/${encodeURIComponent(SUPABASE_BUCKET)}/${objectPath}`;
      appendAuditEntry({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorLevel: admin.level,
        action: 'storage.uploaded',
        module: 'settings',
        targetType: 'storage',
        targetId: objectPath,
        summary: `Téléversement média administrateur (${safeName})`,
        severity: 'info',
      });

      res.status(201).json({ path: objectPath, publicUrl, size: req.file.size, mimetype: baseMime });
    } catch {
      res.status(502).json({ error: 'Erreur lors du téléversement vers Supabase Storage.' });
    }
  },
);

app.delete('/api/admin/storage/files', requireVerifiedAdmin, requirePermission('storage.manage'), async (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  if (!SUPABASE_ORIGIN || !SUPABASE_SERVICE_ROLE_KEY) {
    res.status(503).json({ error: 'Suppression réservée au serveur avec SUPABASE_SERVICE_ROLE_KEY configurée.' });
    return;
  }
  const objectPath = sanitizeText(req.body?.path, 260);
  if (!isSafeStoragePath(objectPath)) {
    res.status(400).json({ error: 'Chemin de fichier invalide.' });
    return;
  }

  try {
    const resp = await fetch(`${SUPABASE_ORIGIN}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [objectPath] }),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Impossible de supprimer le fichier dans Supabase Storage.' });
      return;
    }

    appendAuditEntry({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorLevel: admin.level,
      action: 'storage.deleted',
      module: 'settings',
      targetType: 'storage',
      targetId: objectPath,
      summary: `Suppression média dans Supabase Storage (${objectPath})`,
      severity: 'warning',
    });

    res.json({ ok: true });
  } catch {
    res.status(502).json({ error: 'Erreur lors de la suppression Supabase Storage.' });
  }
});

// CSV export audit helper endpoint
app.post('/api/admin/reports/export', requireVerifiedAdmin, requirePermission('analytics.export'), (req: AdminRequest, res: Response) => {
  const admin = req.admin!;
  const reportName = sanitizeText(req.body?.reportName, 60) || 'rapport';
  const headers = Array.isArray(req.body?.headers) ? (req.body.headers as unknown[]).slice(0, 30) : [];
  const rows = Array.isArray(req.body?.rows) ? (req.body.rows as unknown[][]).slice(0, 5000) : [];

  const csvLines = [headers.map(csvCell).join(','), ...rows.map((r) => (Array.isArray(r) ? r.map(csvCell).join(',') : ''))];

  appendAuditEntry({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorLevel: admin.level,
    action: 'report.exported',
    module: 'reports_analytics',
    targetType: 'csv',
    targetId: reportName,
    summary: `Export CSV « ${reportName} » (${rows.length} lignes)`,
    severity: 'info',
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="chop-connect-${reportName.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv"`);
  res.send(`\uFEFF${csvLines.join('\r\n')}`);
});

// Error handler for API routes
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Erreur interne du serveur.';
  res.status(400).json({ error: msg });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[CHOP CONNECT ADMIN] Serveur prêt sur http://localhost:${PORT} (${IS_PROD ? 'production' : 'développement'})`);
  });
}

startServer().catch((err) => {
  console.error('[CHOP CONNECT ADMIN] Échec de démarrage:', err);
  process.exit(1);
});
