import React from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { AGENCIES } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

interface AboutViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function AboutView({ onNavigate }: AboutViewProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <header className="pb-6 border-b border-slate-200">
        <div className="flex items-center gap-2 text-[#15803D] text-xs font-semibold mb-2">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Public Safety Architecture &amp; Provenance</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0B1F3A] tracking-tight">
          About Recall Intelligence
        </h1>
        <p className="mt-3 text-base text-slate-600 leading-relaxed">
          Collect the information. Understand the information. Match it to the people affected. Get it to them in time.
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[#0B1F3A]">Official U.S. Federal Data Sources</h2>
        <p className="text-sm text-slate-700 leading-relaxed">
          Recall Intelligence connects directly to official public agency feeds and preserves every originating notice URL, publication date, modification date, and raw JSON payload. We never fabricate records when an agency API is undergoing maintenance or omits an identifier.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          {AGENCIES.map((a) => (
            <div key={a.code} className="p-5 bg-white border border-slate-200 rounded-md space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-[#0B1F3A]">{a.shortName}</span>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1F3A] hover:underline"
                >
                  Official Portal
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
              <h3 className="text-sm font-semibold text-[#0B1F3A]">{a.name}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{a.scope}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3 bg-white border border-slate-200 rounded-md p-6">
        <h2 className="text-lg font-bold text-[#0B1F3A]">Deterministic Matching vs. Scoped AI Assistance</h2>
        <p className="text-sm text-slate-700 leading-relaxed">
          Consumer safety requires strict accountability. All product recall matching in Recall Intelligence is executed deterministically against normalized UPC/GTIN barcodes, model numbers, lot numbers, serial ranges, brands, and manufacturers stored in PostgreSQL.
        </p>
        <p className="text-sm text-slate-700 leading-relaxed">
          Gemini AI is invoked strictly server-side for two bounded assistance tasks: extracting structured product identifiers from free-text descriptions for user review, and translating dense agency notices into plain-language consumer checklists. AI never independently declares a product safe or recalled.
        </p>
      </section>

      <section className="space-y-3 bg-white border border-slate-200 rounded-md p-6">
        <h2 className="text-lg font-bold text-[#0B1F3A]">Data Integrity &amp; Privacy Guarantees</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700">
          <li>Every recall record links directly to its originating government notice URL and stores the raw agency payload for auditability.</li>
          <li>Every product check clearly lists which identifiers matched, which identifiers were unavailable, and emphasizes that no matching record does not guarantee a product is safe.</li>
          <li>Personal saved product lists are strictly scoped to the authenticated account; family sharing is explicit opt-in per item.</li>
          <li>Business inventory ledgers are architecturally isolated per organization so one business can never inspect another organization’s records.</li>
        </ul>
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => onNavigate('recalls')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
        >
          Browse Official Recalls
        </button>
        <button
          type="button"
          onClick={() => onNavigate('checker')}
          className="px-5 py-2.5 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
        >
          Check a Product
        </button>
      </div>
    </div>
  );
}
