import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { sendAdminNotification, sendBroadcastNotification } from '../../services/firestoreAdmin';
import { formatRelativeDate, getFriendlyError } from '../../utils/format';
import { EmptyState, PageHeader } from '../ui/DataPrimitives';

export function NotificationsView() {
  const { admin, users, notifications, hasPermission, recordAudit, notify } = useAdmin();
  const [targetType, setTargetType] = useState<'single' | 'all_clients' | 'all_merchants' | 'all_couriers' | 'all_users'>('single');
  const [recipientId, setRecipientId] = useState('');
  const [notifType, setNotifType] = useState<'system' | 'order' | 'payment'>('system');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const canSend = hasPermission('notifications.send');

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !canSend) return;
    if (!title.trim() || !body.trim()) return;

    setSending(true);
    try {
      if (targetType === 'single') {
        if (!recipientId) {
          notify('Sélectionnez un destinataire.', 'warning');
          setSending(false);
          return;
        }
        await sendAdminNotification({
          recipientId,
          senderId: admin.uid,
          title,
          body,
          type: notifType,
          linkTab: 'profil',
        });
        await recordAudit({
          action: 'notification.sent',
          module: 'notifications',
          targetType: 'user',
          targetId: recipientId,
          summary: `Notification individuelle envoyée : « ${title} »`,
          severity: 'info',
        });
        notify('Notification envoyée.', 'success');
      } else {
        const recipients = users
          .filter((u) => {
            if (targetType === 'all_users') return true;
            if (targetType === 'all_clients') return u.role === 'client';
            if (targetType === 'all_merchants') return u.role === 'merchant';
            return u.role === 'courier';
          })
          .map((u) => u.uid);

        if (recipients.length === 0) {
          notify('Aucun destinataire trouvé pour ce groupe.', 'warning');
          setSending(false);
          return;
        }
        const count = await sendBroadcastNotification(recipients, admin.uid, title, body, notifType);
        await recordAudit({
          action: 'notification.broadcast',
          module: 'notifications',
          targetType: 'group',
          targetId: targetType,
          summary: `Diffusion groupée à ${count} comptes (${targetType}) : « ${title} »`,
          severity: 'warning',
        });
        notify(`Notification diffusée à ${count} utilisateurs.`, 'success');
      }
      setTitle('');
      setBody('');
    } catch (err) {
      notify(getFriendlyError(err), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des notifications"
        subtitle="Diffusez des alertes ciblées ou groupées en temps réel vers les utilisateurs CHOP CONNECT."
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <form onSubmit={handleSend} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Nouvelle notification</h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Audience cible</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as typeof targetType)}
              className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="single">Utilisateur spécifique</option>
              <option value="all_clients">Tous les clients</option>
              <option value="all_merchants">Tous les commerçants</option>
              <option value="all_couriers">Tous les livreurs</option>
              <option value="all_users">Tous les utilisateurs</option>
            </select>
          </div>

          {targetType === 'single' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Destinataire</label>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="">Choisir un compte…</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Type</label>
            <select
              value={notifType}
              onChange={(e) => setNotifType(e.target.value as typeof notifType)}
              className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="system">Système / Information</option>
              <option value="order">Commande / Livraison</option>
              <option value="payment">Paiement / Finance</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Titre</label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Maintenance programmée dimanche"
              className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Message</label>
            <textarea
              required
              rows={4}
              maxLength={300}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Votre message (300 caractères maximum)…"
              className="w-full p-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={!canSend || sending}
            className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sending ? 'Envoi en cours…' : 'Envoyer la notification'}
          </button>
        </form>

        <section className="xl:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Historique des notifications ({notifications.length})</h2>
          </div>
          {notifications.length === 0 ? (
            <div className="p-6">
              <EmptyState title="Aucune notification" description="Les alertes envoyées apparaîtront ici en temps réel." />
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {notifications.slice(0, 60).map((n) => (
                <div key={n.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</span>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">{formatRelativeDate(n.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{n.body}</p>
                  <div className="mt-1 text-[11px] font-mono text-slate-400">
                    Type : {n.type} · Dest. : {n.recipientId.slice(0, 12)} · {n.read ? 'Lue' : 'Non lue'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
