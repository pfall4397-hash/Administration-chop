import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { ADMIN_LEVEL_META, formatDateTime } from '../../utils/format';
import { EmptyState, FilterTabs, PageHeader, SearchInput } from '../ui/DataPrimitives';

export function AuditLogsView() {
  const { auditLogs, refreshServerData } = useAdmin();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (severity !== 'all' && l.severity !== severity) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.module.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, severity]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshServerData();
    setRefreshing(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Historique des activités"
        subtitle="Journal d’audit centralisé enregistrant chaque action sensible effectuée depuis la console."
        actions={
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par action, module, e-mail…" className="w-full sm:max-w-md" />
        <FilterTabs<'all' | 'info' | 'warning' | 'critical'>
          value={severity}
          onChange={setSeverity}
          options={[
            { value: 'all', label: 'Toutes', count: auditLogs.length },
            { value: 'info', label: 'Info' },
            { value: 'warning', label: 'Avertissement' },
            { value: 'critical', label: 'Critique' },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune activité enregistrée"
          description="Les validations, remboursements, changements de rôles et mises à jour de paramètres seront tracés ici automatiquement."
        />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-medium">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Administrateur</th>
                  <th className="px-4 py-3">Module · Action</th>
                  <th className="px-4 py-3">Détail</th>
                  <th className="px-4 py-3">Niveau</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((log) => {
                  const sevTone =
                    log.severity === 'critical'
                      ? 'text-rose-700 dark:text-rose-400'
                      : log.severity === 'warning'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400';
                  const sevLabel =
                    log.severity === 'critical' ? 'Critique' : log.severity === 'warning' ? 'Avertissement' : 'Info';
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{log.actorEmail}</div>
                        <div className="text-[11px] text-slate-400">{ADMIN_LEVEL_META[log.actorLevel]?.label || log.actorLevel}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{log.module}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-mono text-[11px] text-slate-500">{log.action}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-md">{log.summary}</td>
                      <td className={`px-4 py-3 font-medium whitespace-nowrap ${sevTone}`}>{sevLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
