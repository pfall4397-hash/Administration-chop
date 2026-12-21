import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, HardDrive, Shield, Trash2, Upload, UserPlus } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { FIREBASE_CONFIG_META } from '../../firebase';
import { adminApi } from '../../services/api';
import {
  addAdminToFirestoreRegistry,
  removeAdminFromFirestoreRegistry,
} from '../../services/firestoreAdmin';
import type { AdminLevel, GeneralSettings, StorageFileItem } from '../../types/admin';
import { ADMIN_LEVEL_META, formatFileSize, getFriendlyError } from '../../utils/format';
import { EmptyState, FilterTabs, PageHeader } from '../ui/DataPrimitives';

export function SettingsView() {
  const {
    theme,
    toggleTheme,
    hasPermission,
    generalSettings,
    teamMembers,
    configStatus,
    refreshServerData,
    recordAudit,
    notify,
    users,
    shops,
    products,
    orders,
    payments,
    reports,
    roleRequests,
    merchantSubscriptions,
    subscriptionPayments,
    subscriptionAuditLogs,
  } = useAdmin();

  const [tab, setTab] = useState<'general' | 'team' | 'storage' | 'infra'>('general');
  const canSettings = hasPermission('settings.manage');
  const canAdmins = hasPermission('admins.manage');
  const canStorage = hasPermission('storage.manage');
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const authorizedDomains = Array.from(
    new Set(
      [
        currentHost,
        'pfall4397-hash.github.io',
        'ais-dev-fzpruvavvx7f4ua65ic2it-1037235077960.europe-west2.run.app',
        'ais-pre-fzpruvavvx7f4ua65ic2it-1037235077960.europe-west2.run.app',
      ].filter(Boolean),
    ),
  );

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(domain);
      notify(`Domaine copié : ${domain}`, 'success');
      window.setTimeout(() => setCopiedDomain((prev) => (prev === domain ? null : prev)), 2000);
    } catch {
      notify('Sélectionnez le domaine manuellement pour le copier.', 'warning');
    }
  };

  // General settings form state
  const [form, setForm] = useState<Partial<GeneralSettings>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (generalSettings) setForm(generalSettings);
  }, [generalSettings]);

  // Team management state
  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newLevel, setNewLevel] = useState<AdminLevel>('operations_admin');
  const [busyTeam, setBusyTeam] = useState(false);

  // Supabase storage state
  const [storageFiles, setStorageFiles] = useState<StorageFileItem[]>([]);
  const [storageConfigured, setStorageConfigured] = useState(false);
  const [storageMsg, setStorageMsg] = useState('');
  const [storageLoading, setStorageLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const loadStorage = useCallback(async () => {
    if (!canStorage) return;
    setStorageLoading(true);
    try {
      const res = await adminApi.listStorageFiles('');
      setStorageConfigured(res.configured);
      setStorageFiles(res.files || []);
      setStorageMsg(res.message || res.error || '');
    } catch (err) {
      setStorageMsg(getFriendlyError(err));
    } finally {
      setStorageLoading(false);
    }
  }, [canStorage]);

  useEffect(() => {
    if (tab === 'storage') {
      void loadStorage();
    }
  }, [tab, loadStorage]);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSettings) return;
    setSavingSettings(true);
    try {
      await adminApi.updateSettings(form);
      await refreshServerData();
      notify('Paramètres généraux sauvegardés.', 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdmins || !newUid.trim() || !newEmail.trim()) return;
    setBusyTeam(true);
    try {
      await adminApi.addTeamMember({
        uid: newUid.trim(),
        email: newEmail.trim().toLowerCase(),
        displayName: newName.trim(),
        level: newLevel,
      });
      await addAdminToFirestoreRegistry(newUid.trim(), newEmail.trim().toLowerCase()).catch(() => undefined);
      await refreshServerData();
      setNewUid('');
      setNewEmail('');
      setNewName('');
      notify('Administrateur ajouté avec succès.', 'success');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyTeam(false);
    }
  };

  const handleRemoveAdmin = async (uid: string) => {
    if (!canAdmins || uid === 'bootstrap') return;
    setBusyTeam(true);
    try {
      await adminApi.removeTeamMember(uid);
      await removeAdminFromFirestoreRegistry(uid).catch(() => undefined);
      await refreshServerData();
      notify('Droits administrateur révoqués.', 'info');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setBusyTeam(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canStorage) return;
    setUploading(true);
    try {
      await adminApi.uploadStorageFile(file);
      notify('Média téléversé dans Supabase Storage.', 'success');
      await loadStorage();
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteFile = async (filePath: string) => {
    if (!canStorage) return;
    try {
      await adminApi.deleteStorageFile(filePath);
      await recordAudit({
        action: 'storage.deleted',
        module: 'settings',
        targetType: 'storage',
        targetId: filePath,
        summary: `Suppression média Supabase : ${filePath}`,
        severity: 'warning',
      });
      notify('Fichier supprimé.', 'info');
      await loadStorage();
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paramètres généraux"
        subtitle="Configuration de la plateforme, niveaux d’autorisation administrateur, Supabase Storage et diagnostics."
        actions={
          <FilterTabs<'general' | 'team' | 'storage' | 'infra'>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'general', label: 'Général' },
              { value: 'team', label: 'Équipe & Rôles' },
              { value: 'storage', label: 'Supabase Storage' },
              { value: 'infra', label: 'Connexions & Sécurité' },
            ]}
          />
        }
      />

      {tab === 'general' && (
        <form onSubmit={handleSaveGeneral} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nom affiché</label>
              <input
                type="text"
                disabled={!canSettings}
                value={form.platformName || 'CHOP CONNECT'}
                onChange={(e) => setForm({ ...form, platformName: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ville principale</label>
              <input
                type="text"
                disabled={!canSettings}
                value={form.defaultCity || 'Dakar'}
                onChange={(e) => setForm({ ...form, defaultCity: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">E-mail support</label>
              <input
                type="email"
                disabled={!canSettings}
                value={form.supportEmail || ''}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Téléphone support</label>
              <input
                type="text"
                disabled={!canSettings}
                value={form.supportPhone || ''}
                onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Frais de livraison par défaut (FCFA)</label>
              <input
                type="number"
                min={0}
                disabled={!canSettings}
                value={form.defaultDeliveryFee ?? 1500}
                onChange={(e) => setForm({ ...form, defaultDeliveryFee: Number(e.target.value) })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Apparence de la console</label>
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full h-10 px-3 text-sm text-left bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Mode actuel : {theme === 'dark' ? 'Sombre' : 'Clair'} (cliquer pour basculer)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Instructions Wave Business</label>
            <textarea
              rows={2}
              disabled={!canSettings}
              value={form.waveInstructions || ''}
              onChange={(e) => setForm({ ...form, waveInstructions: e.target.value })}
              className="w-full p-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-60"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            {(
              [
                { key: 'allowNewRegistrations', label: 'Autoriser les nouvelles inscriptions' },
                { key: 'autoVerifyMerchants', label: 'Pré-approuver les boutiques vérifiées' },
                { key: 'maintenanceMode', label: 'Mode maintenance (alerte opérationnelle)' },
              ] as const
            ).map((opt) => (
              <label key={opt.key} className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
                <input
                  type="checkbox"
                  disabled={!canSettings}
                  checked={Boolean(form[opt.key])}
                  onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!canSettings || savingSettings}
              className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? 'Sauvegarde…' : 'Enregistrer les paramètres'}
            </button>
          </div>
        </form>
      )}

      {tab === 'team' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(ADMIN_LEVEL_META).map(([key, meta]) => (
              <div key={key} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{meta.label}</div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{meta.description}</p>
              </div>
            ))}
          </div>

          {canAdmins && (
            <form onSubmit={handleAddAdmin} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                Autoriser un administrateur secondaire
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={newUid}
                  onChange={(e) => setNewUid(e.target.value)}
                  placeholder="Firebase UID"
                  className="h-10 px-3 text-xs font-mono bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="E-mail vérifié"
                  className="h-10 px-3 text-xs bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nom complet"
                  className="h-10 px-3 text-xs bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as AdminLevel)}
                  className="h-10 px-3 text-xs bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="operations_admin">Admin Opérations</option>
                  <option value="finance_admin">Admin Finance</option>
                  <option value="moderator">Modérateur</option>
                  <option value="analyst">Analyste (lecture)</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busyTeam}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Ajouter au registre
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Administrateur</th>
                  <th className="px-4 py-3">Niveau RBAC</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teamMembers.map((m) => (
                  <tr key={m.uid}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{m.displayName}</div>
                      <div className="text-[11px] font-mono text-slate-400">{m.email}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                      {ADMIN_LEVEL_META[m.level]?.label || m.level}
                    </td>
                    <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400">{m.active ? 'Actif' : 'Désactivé'}</td>
                    <td className="px-4 py-3 text-right">
                      {canAdmins && m.uid !== 'bootstrap' && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAdmin(m.uid)}
                          className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          Révoquer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'storage' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <HardDrive className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Supabase Storage · <span className="font-mono">{FIREBASE_CONFIG_META.supabaseProjectRef}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bucket : <span className="font-mono">{FIREBASE_CONFIG_META.supabaseBucket}</span>
                  {' · '}Les opérations privilégiées transitent exclusivement par le serveur Express.
                </p>
              </div>
            </div>
            {canStorage && (
              <label className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Téléversement…' : 'Téléverser'}
                <input type="file" accept="image/*,video/*,audio/*" onChange={handleUploadFile} className="hidden" />
              </label>
            )}
          </div>

          {storageLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">Chargement du bucket Supabase…</div>
          ) : !storageConfigured || storageMsg ? (
            <EmptyState
              title={storageConfigured ? 'Réponse Supabase Storage' : 'Clé serveur Supabase non configurée'}
              description={storageMsg || 'Configurez SUPABASE_SERVICE_ROLE_KEY dans les variables d’environnement serveur.'}
            />
          ) : storageFiles.length === 0 ? (
            <EmptyState title="Bucket vide" description="Aucun média présent à la racine de shopconnect-media." />
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                  <tr>
                    <th className="px-4 py-3">Fichier</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Taille</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {storageFiles.map((f) => (
                    <tr key={f.path}>
                      <td className="px-4 py-3 font-mono text-slate-900 dark:text-slate-100">{f.path}</td>
                      <td className="px-4 py-3 text-slate-500">{f.isFolder ? 'Dossier' : f.mimetype || 'fichier'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {f.isFolder ? '—' : formatFileSize(f.size)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!f.isFolder && canStorage && (
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(f.path)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'infra' && (
        <div className="space-y-5 max-w-3xl">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="w-4 h-4 text-emerald-600" />
              État des connexions existantes CHOP CONNECT
            </div>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Projet Firebase partagé</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">{FIREBASE_CONFIG_META.projectId}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Base Cloud Firestore existante</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">{FIREBASE_CONFIG_META.databaseId}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Mode vérification serveur (Firebase Admin)</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {configStatus?.firebase.adminMode === 'service_account'
                    ? 'Compte de service actif'
                    : configStatus?.firebase.adminMode === 'adc'
                      ? 'ADC Cloud actif'
                      : 'Non configuré côté serveur'}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Projet Supabase Storage</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">
                  {FIREBASE_CONFIG_META.supabaseProjectRef} · {FIREBASE_CONFIG_META.supabaseBucket}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Clé serveur Supabase (privée)</dt>
                <dd className={configStatus?.supabase.hasServiceRoleKey ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                  {configStatus?.supabase.hasServiceRoleKey ? 'Configurée sur le serveur' : 'À ajouter dans les secrets serveur'}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Super-Admin Bootstrap</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">{FIREBASE_CONFIG_META.bootstrapAdminEmail}</dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Aucune nouvelle base de données n’a été créée et le dépôt principal CHOP-CONNECT n’a pas été modifié. Consultez <span className="font-mono">DEPLOYMENT.md</span> et <span className="font-mono">firestore.rules.admin-recommended</span> pour le déploiement du dépôt indépendant <span className="font-mono">CHOP-CONNECT-ADMIN</span>.
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Volumétrie Firestore en direct</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Nombre de documents actuellement synchronisés depuis la base partagée</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'users', count: users.length },
                { label: 'shops', count: shops.length },
                { label: 'products', count: products.length },
                { label: 'orders', count: orders.length },
                { label: 'payments', count: payments.length },
                { label: 'reports', count: reports.length },
                { label: 'roleRequests', count: roleRequests.length },
                { label: 'merchantSubscriptions', count: merchantSubscriptions.length },
                { label: 'subscriptionPayments', count: subscriptionPayments.length },
                { label: 'subscriptionAuditLogs', count: subscriptionAuditLogs.length },
              ].map((col) => (
                <div key={col.label} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5">
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{col.label}</div>
                  <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {col.count}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Domaines autorisés Firebase Auth</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                À vérifier dans Console Firebase → Authentication → Settings → Domaines autorisés pour la connexion Google.
              </p>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {authorizedDomains.map((domain) => (
                <li key={domain} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-slate-900 dark:text-slate-100 truncate">{domain}</div>
                    {domain === currentHost && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Domaine actif</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyDomain(domain)}
                    className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {copiedDomain === domain ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copier
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
