import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import {
  apiFetch,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type RecallSummary,
} from '../lib/api.ts';
import { AGENCIES, getCategoryLabel, RECALL_CATEGORIES } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface RecallsResponse {
  items: RecallSummary[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface RecallsViewProps {
  initialQuery?: string;
  initialCategory?: string;
  onNavigate: (
    route: AppRoute,
    params?: { recallId?: number; category?: string; query?: string },
  ) => void;
}

export function RecallsView({
  initialQuery = '',
  initialCategory = 'all',
  onNavigate,
}: RecallsViewProps) {
  const [q, setQ] = useState(initialQuery);
  const [appliedQ, setAppliedQ] = useState(initialQuery);
  const [agency, setAgency] = useState('all');
  const [category, setCategory] = useState(initialCategory || 'all');
  const [severity, setSeverity] = useState('all');
  const [manufacturer, setManufacturer] = useState('');
  const [productType, setProductType] = useState('');
  const [geographicScope, setGeographicScope] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [data, setData] = useState<RecallsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQ(initialQuery);
    setAppliedQ(initialQuery);
    setPage(1);
  }, [initialQuery]);

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
      setPage(1);
    }
  }, [initialCategory]);

  const fetchRecalls = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (appliedQ) params.set('q', appliedQ);
    if (agency !== 'all') params.set('agency', agency);
    if (category !== 'all') params.set('category', category);
    if (severity !== 'all') params.set('severity', severity);
    if (manufacturer.trim()) params.set('manufacturer', manufacturer.trim());
    if (productType.trim()) params.set('productType', productType.trim());
    if (geographicScope !== 'all') params.set('geographicScope', geographicScope);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    params.set('sort', sort);
    params.set('page', String(page));
    params.set('pageSize', '20');

    try {
      const res = await apiFetch<RecallsResponse>(`/api/recalls?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search recall records.');
    } finally {
      setLoading(false);
    }
  }, [appliedQ, agency, category, severity, manufacturer, productType, geographicScope, dateFrom, dateTo, sort, page]);

  useEffect(() => {
    void fetchRecalls();
  }, [fetchRecalls]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQ(q.trim());
    setPage(1);
  };

  const resetFilters = () => {
    setQ('');
    setAppliedQ('');
    setAgency('all');
    setCategory('all');
    setSeverity('all');
    setManufacturer('');
    setProductType('');
    setGeographicScope('all');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setPage(1);
  };

  const handleExportCsv = () => {
    if (!data || data.items.length === 0) return;
    const headers = [
      'Agency',
      'Recall Number',
      'Published Date',
      'Severity',
      'Category',
      'Manufacturer',
      'Geographic Scope',
      'Title',
      'Hazard',
      'Official Source URL',
    ];
    const rows = data.items.map((item) =>
      [
        item.sourceAgency,
        item.recallNumber,
        formatShortDate(item.publishedAt),
        item.severity,
        getCategoryLabel(item.category),
        item.manufacturer,
        item.geographicScope ?? 'United States',
        item.title,
        item.hazardDescription,
        item.officialUrl,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `recall-intelligence-export-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Official Recall Database</h1>
          <p className="mt-1 text-sm text-slate-600">
            Search verified federal recall notices by product name, brand, manufacturer, model number, UPC, lot code, or recall number.
          </p>
        </div>
        {data && (
          <p className="text-sm text-slate-600 font-mono tabular-nums whitespace-nowrap">
            {data.pagination.total.toLocaleString()} matching records
          </p>
        )}
      </div>

      {/* Search & Filter Controls */}
      <section className="mt-6 bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="recalls-db-search" className="sr-only">
              Search recall database
            </label>
            <input
              id="recalls-db-search"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search product, brand, model #, UPC, lot #, manufacturer, or recall ID..."
              className="w-full h-11 pl-10 pr-4 text-sm border border-slate-300 rounded-md text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
            />
          </div>
          <button
            type="submit"
            className="h-11 px-5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className="h-11 px-4 text-sm font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            {showAdvanced ? 'Hide Filters' : 'More Filters'}
          </button>
        </form>

        {/* Primary Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="filter-agency" className="block text-xs font-medium text-slate-600 mb-1">
              Agency
            </label>
            <select
              id="filter-agency"
              value={agency}
              onChange={(e) => {
                setAgency(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-[#0B1F3A]"
            >
              <option value="all">All Agencies</option>
              {AGENCIES.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.shortName} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600 mb-1">
              Category
            </label>
            <select
              id="filter-category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-[#0B1F3A]"
            >
              <option value="all">All Categories</option>
              {RECALL_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-severity" className="block text-xs font-medium text-slate-600 mb-1">
              Official Severity
            </label>
            <select
              id="filter-severity"
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-[#0B1F3A]"
            >
              <option value="all">All Severities</option>
              <option value="Class I">Class I (Highest Risk)</option>
              <option value="High Hazard">High Hazard (CPSC / NHTSA)</option>
              <option value="Class II">Class II</option>
              <option value="Class III">Class III</option>
              <option value="Safety Recall">Safety Recall</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-slate-600 mb-1">
              Sort Order
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-[#0B1F3A]"
            >
              <option value="newest">Newest Published</option>
              <option value="updated">Recently Updated</option>
              <option value="oldest">Oldest Published</option>
              <option value="manufacturer">Manufacturer (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Advanced Filter Row */}
        {showAdvanced && (
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="filter-manufacturer" className="block text-xs font-medium text-slate-600 mb-1">
                Manufacturer
              </label>
              <input
                id="filter-manufacturer"
                type="text"
                value={manufacturer}
                onChange={(e) => {
                  setManufacturer(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Ford, Alliance"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="filter-product-type" className="block text-xs font-medium text-slate-600 mb-1">
                Product Type
              </label>
              <input
                id="filter-product-type"
                type="text"
                value={productType}
                onChange={(e) => {
                  setProductType(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Food, Devices, Steering"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="filter-geo" className="block text-xs font-medium text-slate-600 mb-1">
                Geographic Scope
              </label>
              <select
                id="filter-geo"
                value={geographicScope}
                onChange={(e) => {
                  setGeographicScope(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="all">All Scopes</option>
                <option value="Nationwide">Nationwide (US)</option>
                <option value="Regional">Regional</option>
                <option value="Multi-State">Multi-State</option>
                <option value="International">US &amp; International</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-date-from" className="block text-xs font-medium text-slate-600 mb-1">
                Published From
              </label>
              <input
                id="filter-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="filter-date-to" className="block text-xs font-medium text-slate-600 mb-1">
                Published To
              </label>
              <input
                id="filter-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-slate-500">
            All records link directly to the originating CPSC, FDA, NHTSA, or USDA FSIS official notice.
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data || data.items.length === 0}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B1F3A] hover:underline disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Page CSV
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="mt-6 p-4 bg-[#FEF2F2] border border-red-200 rounded-md text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Results List */}
      <section className="mt-6 bg-white border border-slate-200 rounded-md overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-200 p-5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="py-4 animate-pulse space-y-2">
                <div className="h-3 w-56 bg-slate-200 rounded" />
                <div className="h-5 w-3/4 bg-slate-200 rounded" />
                <div className="h-4 w-1/2 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-12 text-center">
            <h2 className="text-lg font-semibold text-[#0B1F3A]">No matching recall records found</h2>
            <p className="mt-1.5 text-sm text-slate-600 max-w-lg mx-auto">
              Try broadening your search terms or clearing active filters. Note that no matching recall record does not guarantee that a product is unaffected.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 px-4 py-2 text-sm font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {data.items.map((item) => {
              const firstIdentifiers = (item.products ?? [])
                .map((p) => [p.modelNumber && `Model: ${p.modelNumber}`, p.upc && `UPC: ${p.upc}`, p.lotNumber && `Lot: ${p.lotNumber}`].filter(Boolean).join(' · '))
                .filter(Boolean)[0];

              return (
                <li key={item.id} className="p-5 hover:bg-slate-50/80 transition-colors">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mb-1.5">
                    <span className="font-mono font-semibold text-[#0B1F3A]">{item.sourceAgency}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">#{item.recallNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatShortDate(item.publishedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getCategoryLabel(item.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={severityTextClass(item.severity)}>{item.severity}</span>
                    {item.geographicScope && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.geographicScope}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('recall-detail', { recallId: item.id })}
                    className="text-left block w-full group cursor-pointer"
                  >
                    <h2 className="text-base font-semibold text-[#0B1F3A] group-hover:text-[#1D4ED8] transition-colors">
                      {item.title}
                    </h2>
                  </button>

                  <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                    {item.hazardDescription}
                  </p>

                  {firstIdentifiers && (
                    <p className="mt-2 text-xs font-mono text-slate-600 truncate">
                      Identifiers: {firstIdentifiers}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>Manufacturer: {item.manufacturer}</span>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => onNavigate('recall-detail', { recallId: item.id })}
                        className="font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                      >
                        Full Notice Details →
                      </button>
                      <a
                        href={safeExternalUrl(item.officialUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1F3A]"
                      >
                        Official Source
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Pagination */}
      {data && data.pagination.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total.toLocaleString()} records)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
