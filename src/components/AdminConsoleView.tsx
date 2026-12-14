import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  FileSearch,
  History,
  LayoutDashboard,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  apiFetch,
  formatDateTime,
  formatShortDate,
  type RecallSourceStatus,
} from '../lib/api.ts';
import { RECALL_CATEGORIES } from '../shared/categories.ts';

type AdminTab = 'dashboard' | 'recalls' | 'sources' | 'sync' | 'users' | 'audit';

interface AdminOverview {
  kpis: {
    totalRecalls: number;
    unverifiedCount: number;
    totalUsers: number;
    failedIngestions: number;
    totalDuplicatesSkipped: number;
  };
  sources: RecallSourceStatus[];
  recentLogs: Array<{
    id: number;
    sourceCode: string;
    triggeredBy: string;
    status: string;
    recordsFetched: number;
    recordsInserted: number;
    recordsUpdated: number;
    duplicatesSkipped: number;
    errorMessage: string | null;
    startedAt: string;
    completedAt: string | null;
  }>;
  recentAudits: Array<{
    id: number;
    actorEmail: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

interface AdminRecallRow {
  id: number;
  recallNumber: string;
  sourceAgency: string;
  title: string;
  manufacturer: string;
  category: string;
  severity: string;
  verificationStatus: string;
  publishedAt: string;
  importedAt: string;
  officialUrl: string;
}

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  role: 'consumer' | 'business' | 'admin';
  region: string | null;
  createdAt: string;
}

export function AdminConsoleView() {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recalls, setRecalls] = useState<AdminRecallRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingSource, setSyncingSource] = useState<string | null>(null);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [recallFilter, setRecallFilter] = useState('all');
  const [editingRecall, setEditingRecall] = useState<AdminRecallRow | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setOverview(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administration console.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecalls = useCallback(async () => {
    const res = await apiFetch<{ items: AdminRecallRow[] }>(
      `/api/admin/recalls?status=${encodeURIComponent(recallFilter)}`,
    );
    setRecalls(res.items);
  }, [recallFilter]);

  const loadUsers = useCallback(async () => {
    const res = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
    setUsers(res.users);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === 'recalls') void loadRecalls();
    if (tab === 'users') void loadUsers();
  }, [tab, loadRecalls, loadUsers]);

  const handleManualSync = async (sourceCode: string) => {
    setSyncingSource(sourceCode);
    setSyncBanner(null);
    setError(null);
    try {
      const res = await apiFetch<{
        results: Array<{
          sourceCode: string;
          status: string;
          recordsFetched: number;
          recordsInserted: number;
          recordsUpdated: number;
          duplicatesSkipped: number;
          errorMessage?: string;
        }>;
        recheckedProducts: number;
        recheckedBusinessSkus?: number;
      }>('/api/admin/sync', {
        method: 'POST',
        body: JSON.stringify({ sourceCode }),
      });

      const summaryText = res.results
        .map((r) =>
          r.status === 'success'
            ? `${r.sourceCode}: ${r.recordsInserted} inserted, ${r.recordsUpdated} updated, ${r.duplicatesSkipped} duplicates skipped`
            : `${r.sourceCode}: failed (${r.errorMessage})`,
        )
        .join(' | ');
      setSyncBanner(
        `${summaryText}. Re-checked ${res.recheckedProducts} consumer products and ${res.recheckedBusinessSkus ?? 0} business inventory SKUs.`,
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manual synchronization failed.');
    } finally {
      setSyncingSource(null);
    }
  };

  const handleSaveRecallCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecall) return;
    try {
      await apiFetch(`/api/admin/recalls/${editingRecall.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editingRecall.title,
          manufacturer: editingRecall.manufacturer,
          category: editingRecall.category,
          severity: editingRecall.severity,
          verificationStatus: editingRecall.verificationStatus,
        }),
      });
      setEditingRecall(null);
      await loadRecalls();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recall correction.');
    }
  };

  const handleRoleChange = async (userId: number, role: AdminUserRow['role']) => {
    try {
      await apiFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await loadUsers();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user role.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Admin Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-md p-4 space-y-4">
          <div className="pb-3 border-b border-slate-200">
            <p className="text-[11px] font-mono text-slate-500">PROTECTED CONSOLE</p>
            <h1 className="text-base font-bold text-[#0B1F3A] mt-0.5">Administration</h1>
          </div>
          <nav aria-label="Admin navigation" className="space-y-1">
            {[
              { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard },
              { id: 'recalls' as const, label: 'Recall Records', icon: FileSearch },
              { id: 'sources' as const, label: 'Data Sources', icon: Database },
              { id: 'sync' as const, label: 'Synchronization', icon: RefreshCw },
              { id: 'users' as const, label: 'Users', icon: Users },
              { id: 'audit' as const, label: 'Audit Logs', icon: History },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors cursor-pointer ${
                    tab === item.id
                      ? 'bg-[#0B1F3A] text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Admin Main Area */}
        <div className="lg:col-span-9 space-y-6">
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          {syncBanner && (
            <div className="p-3.5 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
              {syncBanner}
            </div>
          )}

          {loading && !overview ? (
            <div className="p-8 bg-white border border-slate-200 rounded-md text-sm text-slate-500">
              Loading administration metrics…
            </div>
          ) : overview && (
            <>
              {tab === 'dashboard' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div className="bg-white border border-slate-200 rounded-md p-4">
                      <p className="text-xs text-slate-500">Imported Recalls</p>
                      <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1F3A]">
                        {overview.kpis.totalRecalls}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-4">
                      <p className="text-xs text-slate-500">Unverified / Flagged</p>
                      <p
                        className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                          overview.kpis.unverifiedCount > 0 ? 'text-[#B45309]' : 'text-[#0B1F3A]'
                        }`}
                      >
                        {overview.kpis.unverifiedCount}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-4">
                      <p className="text-xs text-slate-500">Duplicates Prevented</p>
                      <p
                        className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                          overview.kpis.totalDuplicatesSkipped > 0 ? 'text-[#15803D]' : 'text-[#0B1F3A]'
                        }`}
                      >
                        {overview.kpis.totalDuplicatesSkipped}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-4">
                      <p className="text-xs text-slate-500">Failed Sync Attempts</p>
                      <p
                        className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                          overview.kpis.failedIngestions > 0 ? 'text-[#B91C1C]' : 'text-[#0B1F3A]'
                        }`}
                      >
                        {overview.kpis.failedIngestions}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-4">
                      <p className="text-xs text-slate-500">Registered Users</p>
                      <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1F3A]">
                        {overview.kpis.totalUsers}
                      </p>
                    </div>
                  </div>

                  {/* Source Health Snapshot */}
                  <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                    <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[#0B1F3A]">Official Agency Connector Health</h2>
                      <button
                        type="button"
                        onClick={() => handleManualSync('ALL')}
                        disabled={Boolean(syncingSource)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingSource === 'ALL' ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        Sync All Official Agencies
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-4 font-semibold">Agency</th>
                            <th className="py-2.5 px-4 font-semibold">Health</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Records</th>
                            <th className="py-2.5 px-4 font-semibold">Last Sync</th>
                            <th className="py-2.5 px-4 font-semibold">Last Error</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {overview.sources.map((s) => (
                            <tr key={s.code}>
                              <td className="py-3 px-4 font-mono font-semibold text-[#0B1F3A]">{s.code}</td>
                              <td className="py-3 px-4">
                                <span
                                  className={
                                    s.healthStatus === 'healthy'
                                      ? 'text-[#15803D] font-semibold'
                                      : s.healthStatus === 'degraded'
                                        ? 'text-[#B45309] font-semibold'
                                        : 'text-slate-500'
                                  }
                                >
                                  {s.healthStatus}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-right text-[#0B1F3A]">
                                {s.totalRecords}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                                {formatDateTime(s.lastSyncAt)}
                              </td>
                              <td
                                className={`py-3 px-4 max-w-xs truncate ${
                                  s.lastError ? 'text-[#B91C1C]' : 'text-slate-400'
                                }`}
                                title={s.lastError ?? undefined}
                              >
                                {s.lastError || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {(tab === 'sources' || tab === 'sync') && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-[#0B1F3A]">Manual Official Source Synchronization</h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Trigger repeatable live ingestion from official federal endpoints with automatic deduplication and monitored product re-checking.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleManualSync('ALL')}
                        disabled={Boolean(syncingSource)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingSource === 'ALL' ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {syncingSource === 'ALL' ? 'Synchronizing All…' : 'Sync All Sources'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {overview.sources.map((src) => (
                        <div key={src.code} className="p-4 border border-slate-200 rounded-md space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-sm text-[#0B1F3A]">{src.code}</span>
                            <button
                              type="button"
                              disabled={Boolean(syncingSource)}
                              onClick={() => handleManualSync(src.code)}
                              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-[#0B1F3A] border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${syncingSource === src.code ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                              Sync {src.code}
                            </button>
                          </div>
                          <p className="text-xs text-slate-700 font-medium">{src.name}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">{src.apiEndpoint}</p>
                          {src.lastError && (
                            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] p-2 rounded">
                              {src.lastError}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Ingestion Activity Log */}
                  <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                    <div className="p-4 border-b border-slate-200 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#0B1F3A]" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-[#0B1F3A]">Latest Ingestion Activity &amp; Error Logs</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold">Source</th>
                            <th className="py-2.5 px-3 font-semibold">Status</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Fetched</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Inserted</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Skipped</th>
                            <th className="py-2.5 px-3 font-semibold">Triggered By</th>
                            <th className="py-2.5 px-3 font-semibold">Timestamp / Error</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {overview.recentLogs.map((l) => (
                            <tr key={l.id}>
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#0B1F3A]">{l.sourceCode}</td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={
                                    l.status === 'success'
                                      ? 'text-[#15803D] font-semibold'
                                      : l.status === 'failed'
                                        ? 'text-[#B91C1C] font-semibold'
                                        : 'text-slate-600'
                                  }
                                >
                                  {l.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right">{l.recordsFetched}</td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right">{l.recordsInserted}</td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right">{l.duplicatesSkipped}</td>
                              <td className="py-2.5 px-3 text-slate-600 truncate max-w-[140px]">{l.triggeredBy}</td>
                              <td className="py-2.5 px-3 text-slate-600">
                                <div className="font-mono tabular-nums">{formatDateTime(l.startedAt)}</div>
                                {l.errorMessage && (
                                  <div className="text-[#B91C1C] text-[11px] mt-0.5">{l.errorMessage}</div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'recalls' && (
                <div className="space-y-5">
                  <div className="bg-white border border-slate-200 rounded-md p-4 flex items-center justify-between gap-3">
                    <h2 className="text-sm font-bold text-[#0B1F3A]">Recall Record Verification &amp; Correction</h2>
                    <select
                      aria-label="Filter by verification status"
                      value={recallFilter}
                      onChange={(e) => setRecallFilter(e.target.value)}
                      className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="all">All Statuses</option>
                      <option value="verified">Verified</option>
                      <option value="unverified">Unverified</option>
                      <option value="flagged">Flagged</option>
                      <option value="corrected">Corrected</option>
                    </select>
                  </div>

                  {editingRecall && (
                    <form
                      onSubmit={handleSaveRecallCorrection}
                      className="bg-white border border-[#0B1F3A] rounded-md p-5 space-y-4"
                    >
                      <h3 className="text-sm font-bold text-[#0B1F3A]">
                        Correct Record: {editingRecall.sourceAgency} #{editingRecall.recallNumber}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={editingRecall.title}
                          onChange={(e) =>
                            setEditingRecall({ ...editingRecall, title: e.target.value })
                          }
                          aria-label="Recall title"
                          className="sm:col-span-2 h-10 px-3 text-sm border border-slate-300 rounded-md"
                        />
                        <input
                          type="text"
                          value={editingRecall.manufacturer}
                          onChange={(e) =>
                            setEditingRecall({ ...editingRecall, manufacturer: e.target.value })
                          }
                          aria-label="Manufacturer"
                          className="h-10 px-3 text-sm border border-slate-300 rounded-md"
                        />
                        <select
                          aria-label="Category"
                          value={editingRecall.category}
                          onChange={(e) =>
                            setEditingRecall({ ...editingRecall, category: e.target.value })
                          }
                          className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                        >
                          {RECALL_CATEGORIES.map((c) => (
                            <option key={c.slug} value={c.slug}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Verification status"
                          value={editingRecall.verificationStatus}
                          onChange={(e) =>
                            setEditingRecall({
                              ...editingRecall,
                              verificationStatus: e.target.value,
                            })
                          }
                          className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                        >
                          <option value="verified">verified</option>
                          <option value="unverified">unverified</option>
                          <option value="flagged">flagged</option>
                          <option value="corrected">corrected</option>
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md cursor-pointer"
                        >
                          Save Audited Correction
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRecall(null)}
                          className="px-3 py-2 text-xs text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Agency / #</th>
                          <th className="py-2.5 px-3 font-semibold">Title &amp; Manufacturer</th>
                          <th className="py-2.5 px-3 font-semibold">Status</th>
                          <th className="py-2.5 px-3 font-semibold">Published</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {recalls.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#0B1F3A] whitespace-nowrap">
                              {r.sourceAgency} #{r.recallNumber}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-[#0B1F3A] line-clamp-1">{r.title}</div>
                              <div className="text-slate-500">{r.manufacturer}</div>
                            </td>
                            <td className="py-2.5 px-3 capitalize font-medium text-slate-700">
                              {r.verificationStatus}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {formatShortDate(r.publishedAt)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => setEditingRecall(r)}
                                className="text-[#0B1F3A] font-semibold hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'users' && (
                <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                  <div className="p-4 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-[#0B1F3A]">User &amp; Role Management ({users.length})</h2>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Name</th>
                        <th className="py-2.5 px-4 font-semibold">Email</th>
                        <th className="py-2.5 px-4 font-semibold">Role</th>
                        <th className="py-2.5 px-4 font-semibold">Registered</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 px-4 font-medium text-[#0B1F3A]">{u.fullName}</td>
                          <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                          <td className="py-3 px-4">
                            <select
                              aria-label={`Role for ${u.email}`}
                              value={u.role}
                              onChange={(e) =>
                                handleRoleChange(u.id, e.target.value as AdminUserRow['role'])
                              }
                              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                            >
                              <option value="consumer">consumer</option>
                              <option value="business">business</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                            {formatShortDate(u.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'audit' && (
                <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                  <div className="p-4 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-[#0B1F3A]">Security &amp; Administration Audit History</h2>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                        <th className="py-2.5 px-4 font-semibold">Actor</th>
                        <th className="py-2.5 px-4 font-semibold">Action</th>
                        <th className="py-2.5 px-4 font-semibold">Entity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {overview.recentAudits.map((a) => (
                        <tr key={a.id}>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatDateTime(a.createdAt)}
                          </td>
                          <td className="py-2.5 px-4 text-[#0B1F3A]">{a.actorEmail || 'system'}</td>
                          <td className="py-2.5 px-4 font-mono text-[#0B1F3A]">{a.action}</td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {a.entityType}
                            {a.entityId ? ` #${a.entityId}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
