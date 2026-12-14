import React, { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Search, ShieldCheck, Users, Bell, CheckCircle2 } from 'lucide-react';
import {
  apiFetch,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type RecallSourceStatus,
  type RecallSummary,
  type UserProfile,
} from '../lib/api.ts';
import { getCategoryLabel, type CategoryDefinition } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface OverviewResponse {
  stats: {
    totalRecalls: number;
    totalIdentifiers: number;
    highSeverityCount: number;
    recent30Days: number;
    activeSources: number;
  };
  latestNotices: RecallSummary[];
  recentlyUpdated: RecallSummary[];
  categories: Array<CategoryDefinition & { count: number }>;
  sources: RecallSourceStatus[];
}

interface HomeViewProps {
  user: UserProfile | null;
  onNavigate: (
    route: AppRoute,
    params?: { recallId?: number; category?: string; query?: string; authMode?: 'login' | 'register' },
  ) => void;
}

export function HomeView({ user, onNavigate }: HomeViewProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<OverviewResponse>('/api/overview')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load recall overview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('recalls', { query: searchQuery.trim() });
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="max-w-3xl">
            <p className="text-sm font-medium text-[#15803D] mb-3">
              Official U.S. Federal Recall Aggregation · CPSC · FDA · NHTSA · USDA FSIS
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#0B1F3A] leading-[1.1] mb-5">
              Your world. Your products. Your safety.
            </h1>
            <p className="text-lg text-slate-600 leading-relaxed mb-8 max-w-2xl">
              Stay informed about product recalls and safety alerts that matter to you and your family.
            </p>

            {/* Prominent Multi-Identifier Search Bar */}
            <form onSubmit={handleHeroSearch} className="w-full" role="search" aria-label="Search official recalls">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <label htmlFor="hero-recall-search" className="sr-only">
                    Search by product name, brand, manufacturer, model number, UPC barcode, or recall ID
                  </label>
                  <input
                    id="hero-recall-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search product name, brand, manufacturer, model #, UPC, or recall ID..."
                    className="w-full h-12 pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-md text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A] focus:border-[#0B1F3A]"
                  />
                </div>
                <button
                  type="submit"
                  className="h-12 px-6 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search Recalls
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>Supports:</span>
                <span>Product name · Brand · Manufacturer · Model number · UPC / GTIN · Recall identifier</span>
                <button
                  type="button"
                  onClick={() => onNavigate('checker')}
                  className="text-[#0B1F3A] font-medium hover:underline cursor-pointer"
                >
                  Open Multi-Field Product Checker →
                </button>
              </div>
            </form>
          </div>

          {/* Full-Width Live Database KPI Strip (100% real PostgreSQL aggregations) */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs font-medium text-slate-500">Official Recall Notices Indexed</p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold text-[#0B1F3A] font-mono tabular-nums">
                {loading ? '—' : (data?.stats.totalRecalls ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-500">Direct federal records in database</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Product Identifier Records</p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold text-[#0B1F3A] font-mono tabular-nums">
                {loading ? '—' : (data?.stats.totalIdentifiers ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-500">Normalized models, UPCs &amp; lots</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Class I &amp; High-Hazard Notices</p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold text-[#B91C1C] font-mono tabular-nums">
                {loading ? '—' : (data?.stats.highSeverityCount ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-500">Elevated risk classifications</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Published Last 30 Days</p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold text-[#0B1F3A] font-mono tabular-nums">
                {loading ? '—' : (data?.stats.recent30Days ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-500">From {data?.stats.activeSources ?? 0} synced federal agencies</p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="p-4 bg-[#FEF2F2] border border-red-200 rounded-md text-sm text-[#B91C1C]">
            {error}
          </div>
        </div>
      )}

      {/* Latest Official Safety Notices + Recently Updated Recalls */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 items-start">
          {/* Primary Column: Latest Official Safety Notices */}
          <div className="lg:col-span-2">
            <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-xl font-bold text-[#0B1F3A]">Latest Official Safety Notices</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Most recent recall notices imported directly from federal agency feeds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('recalls')}
                className="text-sm font-semibold text-[#0B1F3A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View all recalls →
              </button>
            </div>

            {loading ? (
              <div className="divide-y divide-slate-200">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="py-5 animate-pulse space-y-2">
                    <div className="h-3 w-48 bg-slate-200 rounded" />
                    <div className="h-5 w-4/5 bg-slate-200 rounded" />
                    <div className="h-4 w-2/3 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : !data || data.latestNotices.length === 0 ? (
              <div className="py-10 text-sm text-slate-600">
                No official recall notices are currently stored. Administrators can run a manual source sync from the Administration console.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-md mt-4">
                {data.latestNotices.map((notice) => (
                  <li key={notice.id} className="p-5 hover:bg-slate-50/80 transition-colors">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mb-1.5">
                      <span className="font-mono font-semibold text-[#0B1F3A]">
                        {notice.sourceAgency}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">#{notice.recallNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatShortDate(notice.publishedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getCategoryLabel(notice.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={severityTextClass(notice.severity)}>{notice.severity}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('recall-detail', { recallId: notice.id })}
                      className="text-left block w-full group cursor-pointer"
                    >
                      <h3 className="text-base font-semibold text-[#0B1F3A] group-hover:text-[#1D4ED8] transition-colors leading-snug">
                        {notice.title}
                      </h3>
                    </button>

                    <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                      {notice.hazardDescription}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>Manufacturer / Firm: {notice.manufacturer}</span>
                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => onNavigate('recall-detail', { recallId: notice.id })}
                          className="font-medium text-[#0B1F3A] hover:underline cursor-pointer"
                        >
                          Inspect details
                        </button>
                        <a
                          href={safeExternalUrl(notice.officialUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1F3A]"
                        >
                          Official notice
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Secondary Column: Recently Updated Recalls */}
          <div>
            <div className="pb-4 border-b border-slate-200">
              <h2 className="text-xl font-bold text-[#0B1F3A]">Recently Updated</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Latest synchronized and amended notices.
              </p>
            </div>

            <div className="mt-4 bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
              {loading ? (
                <div className="p-5 text-sm text-slate-500">Loading updates…</div>
              ) : (
                (data?.recentlyUpdated ?? []).map((item) => (
                  <div key={item.id} className="p-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-mono font-semibold text-[#0B1F3A]">
                        {item.sourceAgency} · #{item.recallNumber}
                      </span>
                      <span className="tabular-nums">{formatShortDate(item.sourceUpdatedAt ?? item.publishedAt)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('recall-detail', { recallId: item.id })}
                      className="text-left text-sm font-medium text-[#0B1F3A] hover:text-[#1D4ED8] leading-snug line-clamp-2 cursor-pointer"
                    >
                      {item.title}
                    </button>
                    <p className="mt-1 text-xs text-slate-500 truncate">{item.manufacturer}</p>
                  </div>
                ))
              )}
            </div>

            {/* Product Checker Direct Callout */}
            <div className="mt-6 p-6 bg-white border border-slate-200 rounded-md">
              <h3 className="text-base font-bold text-[#0B1F3A]">Check a Specific Product</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Enter a model number, UPC barcode, lot code, or serial number for deterministic matching against official notices.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('checker')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors cursor-pointer"
              >
                Open Product Checker
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Browse by Category — All 14 Canonical Categories */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl font-bold text-[#0B1F3A]">Browse by Category</h2>
              <p className="text-sm text-slate-600 mt-1">
                Every category count is calculated directly from imported federal recall records.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-sm font-semibold text-[#0B1F3A] hover:underline whitespace-nowrap cursor-pointer"
            >
              Explore all 14 categories →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(data?.categories ?? []).map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => onNavigate('categories', { category: cat.slug })}
                className="text-left p-4 bg-[#F8FAFC] border border-slate-200 rounded-md hover:border-[#0B1F3A] hover:bg-white transition-colors cursor-pointer group"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0B1F3A] group-hover:text-[#1D4ED8]">
                    {cat.label}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                    {cat.count}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                  {cat.description}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* How Recall Intelligence Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl font-bold text-[#0B1F3A]">How Recall Intelligence Works</h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Built for accuracy and auditability: deterministic matching comes first, and AI is strictly limited to structured field extraction and plain-language explanations of official notices.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: '01.',
              title: 'Collect Official Notices',
              body: 'Dedicated connectors ingest structured notices from CPSC, openFDA, NHTSA, and USDA FSIS with deduplication and original JSON preservation.',
            },
            {
              step: '02.',
              title: 'Understand Identifiers',
              body: 'Model numbers, UPC/GTIN barcodes, lot codes, and serial ranges are extracted and normalized into indexed product identifier records.',
            },
            {
              step: '03.',
              title: 'Deterministic Matching',
              body: 'Saved products and checks are evaluated deterministically into Confirmed Match, Possible Match requiring verification, or No Match Found.',
            },
            {
              step: '04.',
              title: 'Timely Alerts & Action',
              body: 'Receive deduplicated safety notifications for your household or business inventory with direct links to official agency remedy instructions.',
            },
          ].map((item) => (
            <div key={item.step} className="p-6 bg-white border border-slate-200 rounded-md">
              <p className="font-mono text-xs font-semibold text-slate-400 mb-2">{item.step}</p>
              <h3 className="text-base font-bold text-[#0B1F3A] mb-2">{item.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Product Monitoring & Family Safety Explanation */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          <div className="p-8 bg-[#F8FAFC] border border-slate-200 rounded-md flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#0B1F3A] mb-3">
                <Bell className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-xl font-bold">Continuous Product Monitoring</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                Register appliances, nursery gear, medications, electronics, or vehicles once in My Products. Whenever new federal recall records are synchronized, Recall Intelligence checks your saved identifiers automatically and explains exactly which field matched.
              </p>
              <ul className="space-y-2 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Stores brand, model number, UPC barcode, serial number, and lot code</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Clearly separates confirmed identifier hits from possible keyword matches</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Deduplicated in-app alerts with direct official agency source URLs</span>
                </li>
              </ul>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate(user ? 'my-products' : 'auth', { authMode: 'register' })}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors cursor-pointer"
              >
                {user ? 'Open My Products' : 'Start Monitoring Your Products'}
              </button>
            </div>
          </div>

          <div className="p-8 bg-[#F8FAFC] border border-slate-200 rounded-md flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#0B1F3A] mb-3">
                <Users className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-xl font-bold">Family Safety Groups</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                Protect children, aging parents, and shared households without exposing private personal items. Create an optional family group, invite members, and explicitly choose which products are shared for household alerts.
              </p>
              <ul className="space-y-2 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Strict opt-in product sharing — private items remain invisible to other members</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Per-member notification permission controls managed by owner or member</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Shared alerts reach everyone in the household when a shared item is affected</span>
                </li>
              </ul>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate(user ? 'family' : 'auth', { authMode: 'register' })}
                className="px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {user ? 'Manage Family Safety' : 'Set Up Family Safety'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Official Data Sources */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-[#15803D] text-xs font-semibold mb-1">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Traceable Provenance</span>
            </div>
            <h2 className="text-2xl font-bold text-[#0B1F3A]">Official Data Sources</h2>
            <p className="text-sm text-slate-600 mt-1">
              Every record preserves its originating agency URL, publication timestamp, and raw notice payload.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="text-sm font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
          >
            Read data integrity methodology →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {(data?.sources ?? []).map((src) => (
            <div key={src.code} className="p-5 bg-white border border-slate-200 rounded-md flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono text-sm font-bold text-[#0B1F3A]">{src.code}</span>
                  <span
                    className={`text-xs font-medium ${
                      src.healthStatus === 'healthy'
                        ? 'text-[#15803D]'
                        : src.healthStatus === 'degraded'
                          ? 'text-[#B45309]'
                          : 'text-slate-500'
                    }`}
                  >
                    {src.healthStatus === 'healthy'
                      ? 'Synced'
                      : src.healthStatus === 'degraded'
                        ? 'Upstream Notice'
                        : 'Pending'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#0B1F3A] leading-snug">{src.name}</h3>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">{src.description}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono tabular-nums">{src.totalRecords} records</span>
                <a
                  href={safeExternalUrl(src.baseUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#0B1F3A] font-medium hover:underline"
                >
                  Official site
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
