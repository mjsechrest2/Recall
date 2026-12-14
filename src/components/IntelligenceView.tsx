import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatShortDate } from '../lib/api.ts';
import { getCategoryLabel } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface IntelligenceSummary {
  metadata: {
    totalRecalls: number;
    earliestNotice: string | null;
    latestNotice: string | null;
    methodologyNote: string;
  };
  byAgency: Array<{ agency: string; count: number; highSeverity: number }>;
  byCategory: Array<{ category: string; count: number }>;
  monthlyTrend: Array<{
    month: string;
    total: number;
    cpsc: number;
    fda: number;
    nhtsa: number;
    usda: number;
  }>;
  repeatManufacturers: Array<{
    manufacturer: string;
    recallCount: number;
    agencies: string;
    latestNotice: string;
  }>;
  byGeographicScope: Array<{ scope: string; count: number }>;
  bySeverity: Array<{ severity: string; count: number }>;
}

interface IntelligenceViewProps {
  onNavigate: (
    route: AppRoute,
    params?: { query?: string; category?: string },
  ) => void;
}

export function IntelligenceView({ onNavigate }: IntelligenceViewProps) {
  const [data, setData] = useState<IntelligenceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<IntelligenceSummary>('/api/intelligence/summary')
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="h-8 w-72 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-md animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-md animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="p-4 bg-[#FEF2F2] border border-red-200 rounded-md text-sm text-[#B91C1C]">
          {error ?? 'Analytics unavailable.'}
        </div>
      </div>
    );
  }

  const categoryChartData = data.byCategory.slice(0, 8).map((c) => ({
    name: getCategoryLabel(c.category),
    slug: c.category,
    count: c.count,
  }));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Recall Intelligence Center</h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
          Descriptive historical statistics computed strictly from imported official U.S. recall notices. Coverage window:{' '}
          <span className="font-mono tabular-nums text-[#0B1F3A]">
            {formatShortDate(data.metadata.earliestNotice)} – {formatShortDate(data.metadata.latestNotice)}
          </span>{' '}
          ({data.metadata.totalRecalls.toLocaleString()} total records).
        </p>
      </div>

      {/* Methodology & Statistical Integrity Note */}
      <div className="p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-700 leading-relaxed">
        <strong className="font-semibold text-[#0B1F3A]">Descriptive Statistics Notice:</strong>{' '}
        {data.metadata.methodologyNote}
      </div>

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Recall Volume Over Time */}
        <section className="bg-white border border-slate-200 rounded-md p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#0B1F3A]">Recall Notices Over Time (Monthly)</h2>
            <p className="text-xs text-slate-500">
              Count of official recall notices grouped by publication month.
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthlyTrend} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '6px',
                    borderColor: '#CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Total Recalls"
                  stroke="#0B1F3A"
                  fill="#CBD5E1"
                  fillOpacity={0.45}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Recall Counts by Official Agency */}
        <section className="bg-white border border-slate-200 rounded-md p-6">
          <div className="mb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Recall Counts by Federal Agency</h2>
              <p className="text-xs text-slate-500">
                Total imported notices compared against Class I / High-Hazard classifications.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600 shrink-0 pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B1F3A]" aria-hidden="true" />
                Total Notices
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#B91C1C]" aria-hidden="true" />
                Class I / High Hazard
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byAgency} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="agency" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '6px',
                    borderColor: '#CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Total Notices" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="highSeverity" name="Class I / High Hazard" fill="#B91C1C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Category Distribution Bar Chart */}
      <section className="bg-white border border-slate-200 rounded-md p-6">
        <div className="mb-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">Most Frequently Affected Product Categories</h2>
          <p className="text-xs text-slate-500">
            Top categories by official notice count in the current database.
          </p>
        </div>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={categoryChartData}
              layout="vertical"
              margin={{ top: 5, right: 24, left: 20, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis
                type="category"
                dataKey="name"
                width={190}
                tick={{ fontSize: 11, fill: '#0B1F3A' }}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '6px',
                  borderColor: '#CBD5E1',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="count" name="Official Recalls" fill="#1D4ED8" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Manufacturers with Multiple Notices + Geographic & Severity Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-bold text-[#0B1F3A]">Manufacturers with Multiple Recall Notices</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Firms appearing on two or more official notices. Higher counts can reflect larger market share or multi-model campaigns and do not independently establish defect rates.
            </p>
          </div>
          {data.repeatManufacturers.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No manufacturer currently has multiple notices in this dataset.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Manufacturer / Recalling Firm</th>
                    <th className="py-2.5 px-4 font-semibold">Agencies</th>
                    <th className="py-2.5 px-4 font-semibold">Latest Notice</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Notices</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.repeatManufacturers.map((m) => (
                    <tr key={m.manufacturer} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-[#0B1F3A]">
                        <button
                          type="button"
                          onClick={() => onNavigate('recalls', { query: m.manufacturer })}
                          className="text-left hover:text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          {m.manufacturer}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{m.agencies}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {formatShortDate(m.latestNotice)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold tabular-nums text-right text-[#0B1F3A]">
                        {m.recallCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-md p-5">
            <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Geographic Distribution Scope</h2>
            <ul className="divide-y divide-slate-100 text-xs">
              {data.byGeographicScope.map((g) => (
                <li key={g.scope} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate">{g.scope}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#0B1F3A]">
                    {g.count}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white border border-slate-200 rounded-md p-5">
            <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Official Severity Classifications</h2>
            <ul className="divide-y divide-slate-100 text-xs">
              {data.bySeverity.map((s) => (
                <li key={s.severity} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-700">{s.severity}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#0B1F3A]">
                    {s.count}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
