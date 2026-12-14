import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, FileCode2, ShieldAlert, Sparkles } from 'lucide-react';
import {
  apiFetch,
  formatDateTime,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type RecallSummary,
} from '../lib/api.ts';
import { getCategoryLabel } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface RecallDetailRecord extends RecallSummary {
  description: string;
  hazardDescription: string;
  reportedIncidents: string | null;
  reportedInjuries: string | null;
  remedy: string | null;
  consumerInstructions: string | null;
  distributionLocations: string | null;
  productionDates: string | null;
  importedAt: string;
  rawSourceData: Record<string, unknown>;
  aiPlainExplanation: string | null;
}

interface PlainLanguageGuide {
  summary: string;
  hazardInPlainTerms: string;
  howToCheckYourItem: string[];
  recommendedSteps: string[];
  extractedIdentifiers: string[];
  disclaimer: string;
}

interface RecallDetailResponse {
  recall: RecallDetailRecord;
  products: Array<{
    id: number;
    productName: string;
    brand: string | null;
    manufacturer: string | null;
    affectedModels: string | null;
    modelNumber: string | null;
    upc: string | null;
    gtin: string | null;
    serialNumberRange: string | null;
    lotNumber: string | null;
    unitsAffected: string | null;
  }>;
  related: RecallSummary[];
}

interface RecallDetailViewProps {
  recallId: number;
  onNavigate: (
    route: AppRoute,
    params?: { recallId?: number; category?: string; query?: string },
  ) => void;
}

export function RecallDetailView({ recallId, onNavigate }: RecallDetailViewProps) {
  const [data, setData] = useState<RecallDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const [guide, setGuide] = useState<PlainLanguageGuide | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setGuide(null);
    setExplainError(null);
    setShowRawJson(false);

    apiFetch<RecallDetailResponse>(`/api/recalls/${recallId}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
        if (res.recall.aiPlainExplanation) {
          try {
            setGuide(JSON.parse(res.recall.aiPlainExplanation) as PlainLanguageGuide);
          } catch {
            // ignore unparseable cached value
          }
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load recall notice.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [recallId]);

  const handleExplain = async () => {
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await apiFetch<{ guide: PlainLanguageGuide }>(`/api/recalls/${recallId}/explain`, {
        method: 'POST',
      });
      setGuide(res.guide);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Unable to generate plain-language guide.',
      );
    } finally {
      setExplaining(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-4 w-36 bg-slate-200 rounded" />
          <div className="h-8 w-3/4 bg-slate-200 rounded" />
          <div className="h-32 w-full bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <button
          type="button"
          onClick={() => onNavigate('recalls')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Recall Database
        </button>
        <div className="p-6 bg-[#FEF2F2] border border-red-200 rounded-md text-sm text-[#B91C1C]">
          {error ?? 'Recall record not found.'}
        </div>
      </div>
    );
  }

  const { recall, products, related } = data;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('recalls')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Recall Database
        </button>
        <a
          href={safeExternalUrl(recall.officialUrl)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors whitespace-nowrap"
        >
          View Official {recall.sourceAgency} Notice
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
        </a>
      </div>

      {/* Primary Official Notice Header */}
      <article className="bg-white border border-slate-200 rounded-md p-6 sm:p-8 space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mb-3">
            <span className="font-mono font-semibold text-[#0B1F3A]">{recall.sourceAgency}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Recall #{recall.recallNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{getCategoryLabel(recall.category)}</span>
            <span aria-hidden="true">·</span>
            <span className={severityTextClass(recall.severity)}>{recall.severity}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">Status: {recall.verificationStatus ?? 'verified'}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1F3A] leading-tight">
            {recall.title}
          </h1>
        </div>

        {/* Key Metadata Grid */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 py-5 border-y border-slate-200 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Manufacturer / Firm</dt>
            <dd className="mt-1 font-medium text-[#0B1F3A]">{recall.manufacturer}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Original Publication Date</dt>
            <dd className="mt-1 font-mono tabular-nums text-[#0B1F3A]">
              {formatShortDate(recall.publishedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Last Updated / Imported</dt>
            <dd className="mt-1 font-mono tabular-nums text-[#0B1F3A]">
              {formatShortDate(recall.sourceUpdatedAt ?? recall.importedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Geographic Scope</dt>
            <dd className="mt-1 text-[#0B1F3A]">{recall.geographicScope ?? 'United States'}</dd>
          </div>
        </dl>

        {/* Official Hazard Section */}
        <div className="p-5 bg-[#FEF2F2] border border-red-200 rounded-md">
          <div className="flex items-center gap-2 text-[#B91C1C] font-semibold text-sm mb-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Official Hazard Description</span>
          </div>
          <p className="text-sm text-[#0B1F3A] leading-relaxed">{recall.hazardDescription}</p>
          {(recall.reportedIncidents || recall.reportedInjuries) && (
            <p className="mt-2.5 text-xs text-slate-700">
              <strong className="font-semibold">Reported Incidents / Injuries:</strong>{' '}
              {recall.reportedInjuries || recall.reportedIncidents}
            </p>
          )}
        </div>

        {/* Official Description, Remedy & Consumer Instructions */}
        <div className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] mb-2">Official Product Description</h2>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {recall.description}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] mb-2">Recall Remedy</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {recall.remedy || 'Refer to the official agency notice for full remedy instructions.'}
              </p>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] mb-2">Consumer Instructions &amp; Contact</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {recall.consumerInstructions || 'Contact the recalling firm or consult the official government notice linked above.'}
              </p>
            </div>
          </div>

          {(recall.distributionLocations || recall.productionDates) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 text-sm">
              {recall.distributionLocations && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-1">Distribution &amp; Retail Locations</h3>
                  <p className="text-slate-700">{recall.distributionLocations}</p>
                </div>
              )}
              {recall.productionDates && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-1">Production / Code Dates</h3>
                  <p className="text-slate-700 font-mono text-xs">{recall.productionDates}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Affected Products & Identifiers Table */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="text-base font-bold text-[#0B1F3A] mb-3">
            Affected Products &amp; Published Identifiers
          </h2>
          {products.length === 0 ? (
            <p className="text-sm text-slate-500">
              No granular SKU or barcode identifiers were published separately in this official notice.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Product</th>
                    <th className="py-2.5 px-3 font-semibold">Model Numbers</th>
                    <th className="py-2.5 px-3 font-semibold">UPC / GTIN</th>
                    <th className="py-2.5 px-3 font-semibold">Lot / Serial</th>
                    <th className="py-2.5 px-3 font-semibold">Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-3 font-medium text-[#0B1F3A]">
                        <div>{p.productName}</div>
                        {p.affectedModels && (
                          <div className="text-slate-500 font-normal mt-0.5 line-clamp-2">
                            {p.affectedModels}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">{p.modelNumber || '—'}</td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {p.upc || p.gtin || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {[p.lotNumber, p.serialNumberRange].filter(Boolean).join(' / ') || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                        {p.unitsAffected || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Scoped Gemini Plain-Language Safety Guide */}
        <div className="pt-4 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Plain-Language Safety Guide</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                AI-assisted plain-language breakdown of this official notice. Clearly separated from official agency text.
              </p>
            </div>
            {!guide && (
              <button
                type="button"
                onClick={handleExplain}
                disabled={explaining}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {explaining ? 'Generating plain-language guide…' : 'Explain Official Notice in Plain Language'}
              </button>
            )}
          </div>

          {explainError && (
            <div className="mt-3 p-3 bg-[#FFFBEB] border border-amber-200 rounded-md text-xs text-[#B45309]">
              {explainError}
            </div>
          )}

          {guide && (
            <div className="mt-4 p-5 bg-[#F8FAFC] border border-slate-200 rounded-md space-y-4">
              <p className="text-xs font-semibold text-slate-500">
                AI-Assisted Plain-Language Interpretation (Non-Authoritative)
              </p>
              <p className="text-sm text-[#0B1F3A] font-medium leading-relaxed">{guide.summary}</p>
              <div>
                <h3 className="text-xs font-semibold text-slate-600 mb-1">Why It Matters</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{guide.hazardInPlainTerms}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="text-xs font-semibold text-slate-600 mb-1.5">How to Check Your Product</h3>
                  <ul className="list-disc pl-4 space-y-1 text-sm text-slate-700">
                    {guide.howToCheckYourItem.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-600 mb-1.5">Recommended Next Steps</h3>
                  <ul className="list-disc pl-4 space-y-1 text-sm text-slate-700">
                    {guide.recommendedSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-200">
                {guide.disclaimer}
              </p>
            </div>
          )}
        </div>

        {/* Traceable Provenance & Original Source Payload */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Imported: <span className="font-mono tabular-nums">{formatDateTime(recall.importedAt)}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowRawJson((v) => !v)}
            className="inline-flex items-center gap-1.5 font-medium text-[#0B1F3A] hover:underline cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            {showRawJson ? 'Hide Original Source Data' : 'Inspect Original Source Data (JSON)'}
          </button>
        </div>

        {showRawJson && (
          <pre className="p-4 bg-slate-900 text-slate-100 rounded-md text-xs overflow-x-auto max-h-80 font-mono">
            {JSON.stringify(recall.rawSourceData, null, 2)}
          </pre>
        )}
      </article>

      {/* Related Recalls */}
      {related.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-[#0B1F3A]">Related Official Recalls</h2>
          <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
            {related.map((item) => (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span className="font-mono font-semibold text-[#0B1F3A]">{item.sourceAgency}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">#{item.recallNumber}</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatShortDate(item.publishedAt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('recall-detail', { recallId: item.id })}
                    className="mt-1 text-left text-sm font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    {item.title}
                  </button>
                </div>
                <span className="text-xs text-slate-500 shrink-0">{item.manufacturer}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
