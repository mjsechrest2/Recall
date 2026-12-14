import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  apiFetch,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type RecallSummary,
} from '../lib/api.ts';
import type { CategoryDefinition } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface CategoryWithCount extends CategoryDefinition {
  count: number;
  latestPublishedAt: string | null;
}

interface CategoriesViewProps {
  selectedSlug?: string;
  onSelectCategory: (slug: string | undefined) => void;
  onNavigate: (
    route: AppRoute,
    params?: { recallId?: number; category?: string; query?: string },
  ) => void;
}

export function CategoriesView({
  selectedSlug,
  onSelectCategory,
  onNavigate,
}: CategoriesViewProps) {
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalls, setRecalls] = useState<RecallSummary[]>([]);
  const [recallsLoading, setRecallsLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ categories: CategoryWithCount[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedSlug) {
      setRecalls([]);
      return;
    }
    setRecallsLoading(true);
    apiFetch<{ items: RecallSummary[] }>(
      `/api/recalls?category=${encodeURIComponent(selectedSlug)}&pageSize=30`,
    )
      .then((res) => setRecalls(res.items))
      .finally(() => setRecallsLoading(false));
  }, [selectedSlug]);

  const activeCategory = categories.find((c) => c.slug === selectedSlug);

  if (selectedSlug && activeCategory) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <button
          type="button"
          onClick={() => onSelectCategory(undefined)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          All 14 Product Categories
        </button>

        <div className="bg-white border border-slate-200 rounded-md p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-slate-500">
              Primary Agencies: {activeCategory.primaryAgencies.join(' · ')}
            </p>
            <h1 className="text-3xl font-bold text-[#0B1F3A] mt-1">{activeCategory.label}</h1>
            <p className="text-sm text-slate-600 mt-2 max-w-2xl">{activeCategory.description}</p>
          </div>
          <div className="text-left md:text-right shrink-0">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0B1F3A]">
              {activeCategory.count}
            </p>
            <p className="text-xs text-slate-500">Official notices in category</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          {recallsLoading ? (
            <div className="p-8 text-sm text-slate-500">Loading category recall notices…</div>
          ) : recalls.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-base font-semibold text-[#0B1F3A]">
                No official notices imported in this category yet
              </p>
              <p className="text-sm text-slate-600">
                Category counts strictly reflect genuine imported government records. No placeholder or synthetic recalls are displayed.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {recalls.map((item) => (
                <li key={item.id} className="p-5 hover:bg-slate-50/80 transition-colors">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mb-1">
                    <span className="font-mono font-semibold text-[#0B1F3A]">{item.sourceAgency}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">#{item.recallNumber}</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatShortDate(item.publishedAt)}</span>
                    <span>·</span>
                    <span className={severityTextClass(item.severity)}>{item.severity}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('recall-detail', { recallId: item.id })}
                    className="text-left text-base font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    {item.title}
                  </button>
                  <p className="mt-1 text-sm text-slate-600 line-clamp-2">{item.hazardDescription}</p>
                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                    <span>Manufacturer: {item.manufacturer}</span>
                    <a
                      href={safeExternalUrl(item.officialUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0B1F3A] hover:underline"
                    >
                      Official notice
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Product Recall Categories</h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
          Explore all 14 public safety domains populated strictly from actual imported CPSC, FDA, NHTSA, and USDA FSIS notices.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-36 bg-white border border-slate-200 rounded-md animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className="text-left p-6 bg-white border border-slate-200 rounded-md hover:border-[#0B1F3A] transition-colors flex flex-col justify-between cursor-pointer group"
            >
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-bold text-[#0B1F3A] group-hover:text-[#1D4ED8]">
                    {cat.label}
                  </h2>
                  <span className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums shrink-0">
                    {cat.count}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{cat.description}</p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono">{cat.primaryAgencies.join(' · ')}</span>
                <span className="tabular-nums">
                  {cat.latestPublishedAt ? `Latest ${formatShortDate(cat.latestPublishedAt)}` : 'No notices yet'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
