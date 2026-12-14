import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ingestionLogs, recallProducts, recalls, recallSources } from '../db/schema.ts';
import { AGENCIES, classifyRecallCategory } from '../shared/categories.ts';

export interface NormalizedRecallProduct {
  productName: string;
  brand?: string | null;
  manufacturer?: string | null;
  affectedModels?: string | null;
  modelNumber?: string | null;
  upc?: string | null;
  gtin?: string | null;
  serialNumberRange?: string | null;
  lotNumber?: string | null;
  unitsAffected?: string | null;
}

export interface NormalizedRecallRecord {
  sourceAgency: 'CPSC' | 'FDA' | 'NHTSA' | 'USDA_FSIS';
  externalId: string;
  recallNumber: string;
  title: string;
  description: string;
  manufacturer: string;
  brand: string | null;
  category: string;
  productType: string | null;
  severity: string;
  hazardDescription: string;
  reportedIncidents: string | null;
  reportedInjuries: string | null;
  remedy: string | null;
  consumerInstructions: string | null;
  distributionLocations: string | null;
  geographicScope: string | null;
  productionDates: string | null;
  publishedAt: Date;
  sourceUpdatedAt: Date | null;
  officialUrl: string;
  rawSourceData: Record<string, unknown>;
  products: NormalizedRecallProduct[];
}

export interface SourceConnector {
  code: 'CPSC' | 'FDA' | 'NHTSA' | 'USDA_FSIS';
  name: string;
  baseUrl: string;
  apiEndpoint: string;
  description: string;
  fetchRecords: () => Promise<NormalizedRecallRecord[]>;
}

export function extractCodesFromText(text: string): {
  models: string[];
  upcs: string[];
  lots: string[];
  serials: string[];
} {
  const models = new Set<string>();
  const upcs = new Set<string>();
  const lots = new Set<string>();
  const serials = new Set<string>();

  if (!text) return { models: [], upcs: [], lots: [], serials: [] };

  // Model numbers e.g. "model HAL-PBK-0060", "Model #AB-1234", "Model Numbers: X100, X200"
  const modelRegex = /\bmodels?(?:\s+numbers?|\s+#|\s*:\s*|\s+)([A-Z0-9][A-Z0-9\-_/]{2,24})\b/gi;
  for (const match of text.matchAll(modelRegex)) {
    const candidate = match[1]?.trim();
    if (candidate && /\d/.test(candidate)) {
      models.add(candidate.toUpperCase());
    }
  }

  // UPC / GTIN 11-14 digit codes
  const upcRegex = /\b(?:UPC|GTIN|EAN)[:#\s-]*(\d[\d\s-]{9,16}\d)\b/gi;
  for (const match of text.matchAll(upcRegex)) {
    const digits = match[1].replace(/\D/g, '');
    if (digits.length >= 11 && digits.length <= 14) {
      upcs.add(digits);
    }
  }

  // Lot numbers e.g. "Lot: NFI26265ODP", "Lot # 12345A"
  const lotRegex = /\blots?(?:\s+numbers?|\s+#|\s*:\s*|\s+)([A-Z0-9][A-Z0-9\-_/]{3,28})\b/gi;
  for (const match of text.matchAll(lotRegex)) {
    const candidate = match[1]?.trim();
    if (candidate && candidate.toLowerCase() !== 'number' && candidate.toLowerCase() !== 'code') {
      lots.add(candidate.toUpperCase());
    }
  }

  // Serial numbers / ranges
  const serialRegex =
    /\bserial(?:\s+numbers?|\s+ranges?|\s+#|\s*:\s*|\s+)([A-Z0-9][A-Z0-9\-_/\s]{3,32}?)(?=[.,;\n]|$)/gi;
  for (const match of text.matchAll(serialRegex)) {
    const candidate = match[1]?.trim();
    if (candidate && /\d/.test(candidate)) {
      serials.add(candidate.toUpperCase());
    }
  }

  return {
    models: Array.from(models).slice(0, 15),
    upcs: Array.from(upcs).slice(0, 15),
    lots: Array.from(lots).slice(0, 15),
    serials: Array.from(serials).slice(0, 10),
  };
}

function parseYyyyMmDd(raw: string | undefined): Date {
  if (!raw || raw.length !== 8) return new Date();
  const y = Number(raw.slice(0, 4));
  const m = Number(raw.slice(4, 6)) - 1;
  const d = Number(raw.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d));
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function parseNhtsaDate(raw: string | undefined): Date {
  if (!raw) return new Date();
  // Format DD/MM/YYYY in NHTSA API
  const parts = raw.split('/');
  if (parts.length === 3) {
    const day = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const year = Number(parts[2]);
    const dt = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

function inferGeographicScope(text: string | null | undefined): string {
  if (!text) return 'United States';
  const lower = text.toLowerCase();
  if (lower.includes('nationwide') || lower.includes('all 50 states') || lower.includes('national')) {
    return 'Nationwide (US)';
  }
  if (lower.includes('canada') || lower.includes('mexico') || lower.includes('international')) {
    return 'United States & International';
  }
  const states = text.match(
    /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|California|Texas|Florida|New York|Illinois|Ohio|Pennsylvania|Georgia|North Carolina|Michigan)\b/g,
  );
  if (states && states.length > 0) {
    return states.length > 5 ? 'Multi-State (US)' : `Regional (${Array.from(new Set(states)).slice(0, 4).join(', ')})`;
  }
  return 'United States';
}

// 1. Official CPSC SaferProducts REST API Connector
const CPSCConnector: SourceConnector = {
  code: 'CPSC',
  name: 'U.S. Consumer Product Safety Commission',
  baseUrl: 'https://www.cpsc.gov/Recalls',
  apiEndpoint: 'https://www.saferproducts.gov/RestWebServices/Recall?format=json',
  description: 'Official CPSC SaferProducts REST API covering consumer products, toys, electronics, appliances, and nursery items.',
  async fetchRecords(): Promise<NormalizedRecallRecord[]> {
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - 10);
    const startIso = startDate.toISOString().slice(0, 10);
    const url = `https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=${startIso}`;

    const resp = await fetch(url, {
      headers: { 'User-Agent': 'RecallIntelligence/1.0 (Public Safety Aggregator)' },
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) {
      throw new Error(`CPSC API returned HTTP ${resp.status}`);
    }
    const items = (await resp.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(items)) return [];

    return items.slice(0, 65).map((item) => {
      const recallId = String(item['RecallID'] ?? item['RecallNumber'] ?? '');
      const recallNumber = String(item['RecallNumber'] ?? recallId);
      const title = String(item['Title'] ?? 'CPSC Consumer Product Recall').trim();
      const description = String(item['Description'] ?? '').trim();
      const officialUrl = String(item['URL'] ?? 'https://www.cpsc.gov/Recalls').trim();

      const manufacturers = Array.isArray(item['Manufacturers'])
        ? (item['Manufacturers'] as Array<{ Name?: string }>).map((m) => m.Name).filter(Boolean)
        : [];
      const importers = Array.isArray(item['Importers'])
        ? (item['Importers'] as Array<{ Name?: string }>).map((m) => m.Name).filter(Boolean)
        : [];
      const distributors = Array.isArray(item['Distributors'])
        ? (item['Distributors'] as Array<{ Name?: string }>).map((m) => m.Name).filter(Boolean)
        : [];
      const retailers = Array.isArray(item['Retailers'])
        ? (item['Retailers'] as Array<{ Name?: string }>).map((m) => m.Name).filter(Boolean)
        : [];

      const manufacturer =
        (manufacturers[0] || importers[0] || distributors[0] || 'Manufacturer not specified in notice') as string;

      const hazards = Array.isArray(item['Hazards'])
        ? (item['Hazards'] as Array<{ Name?: string }>).map((h) => h.Name).filter(Boolean).join(' ')
        : 'Hazard details provided in official CPSC notice.';

      const injuries = Array.isArray(item['Injuries'])
        ? (item['Injuries'] as Array<{ Name?: string }>).map((i) => i.Name).filter(Boolean).join(' ')
        : null;

      const remedies = Array.isArray(item['Remedies'])
        ? (item['Remedies'] as Array<{ Name?: string }>).map((r) => r.Name).filter(Boolean).join(' ')
        : null;

      const consumerContact = item['ConsumerContact'] ? String(item['ConsumerContact']) : null;

      const upcsFromField = Array.isArray(item['ProductUPCs'])
        ? (item['ProductUPCs'] as Array<{ UPC?: string }>)
            .map((u) => u.UPC?.trim())
            .filter((u): u is string => Boolean(u))
        : [];

      const extracted = extractCodesFromText(`${title} ${description}`);
      const allUpcs = Array.from(new Set([...upcsFromField, ...extracted.upcs]));

      const rawProducts = Array.isArray(item['Products'])
        ? (item['Products'] as Array<{
            Name?: string;
            Description?: string;
            Model?: string;
            Type?: string;
            NumberOfUnits?: string;
          }>)
        : [];

      const firstType = rawProducts[0]?.Type ?? null;
      const category = classifyRecallCategory({
        sourceAgency: 'CPSC',
        productType: firstType,
        title,
        description,
      });

      const severity = /death|fire|burn|chok|entrap|suffocat|strangul|electroc|serious injury/i.test(
        `${hazards} ${title}`,
      )
        ? 'High Hazard'
        : 'Safety Recall';

      const products: NormalizedRecallProduct[] =
        rawProducts.length > 0
          ? rawProducts.map((p, idx) => {
              const combinedModels = [p.Model, idx === 0 ? extracted.models.join(', ') : '']
                .filter(Boolean)
                .join(', ');
              return {
                productName: p.Name?.trim() || title,
                brand: null,
                manufacturer,
                affectedModels: p.Description?.slice(0, 300) ?? null,
                modelNumber: combinedModels || null,
                upc: idx === 0 && allUpcs.length > 0 ? allUpcs.join(', ') : null,
                gtin: null,
                serialNumberRange: idx === 0 && extracted.serials.length > 0 ? extracted.serials.join(', ') : null,
                lotNumber: idx === 0 && extracted.lots.length > 0 ? extracted.lots.join(', ') : null,
                unitsAffected: p.NumberOfUnits ?? null,
              };
            })
          : [
              {
                productName: title,
                manufacturer,
                modelNumber: extracted.models.length > 0 ? extracted.models.join(', ') : null,
                upc: allUpcs.length > 0 ? allUpcs.join(', ') : null,
                serialNumberRange: extracted.serials.length > 0 ? extracted.serials.join(', ') : null,
                lotNumber: extracted.lots.length > 0 ? extracted.lots.join(', ') : null,
              },
            ];

      const publishedAt = item['RecallDate'] ? new Date(String(item['RecallDate'])) : new Date();
      const sourceUpdatedAt = item['LastPublishDate'] ? new Date(String(item['LastPublishDate'])) : null;

      return {
        sourceAgency: 'CPSC',
        externalId: `CPSC-${recallId}`,
        recallNumber,
        title,
        description: description || title,
        manufacturer,
        brand: rawProducts[0]?.Name?.split(' ')[0] ?? null,
        category,
        productType: firstType,
        severity,
        hazardDescription: hazards || 'See official CPSC recall notice.',
        reportedIncidents: injuries,
        reportedInjuries: injuries,
        remedy: remedies,
        consumerInstructions: consumerContact,
        distributionLocations: retailers.length > 0 ? `Sold at: ${retailers.join(', ')}` : 'Nationwide retail and online',
        geographicScope: 'Nationwide (US)',
        productionDates: null,
        publishedAt: Number.isNaN(publishedAt.getTime()) ? new Date() : publishedAt,
        sourceUpdatedAt: sourceUpdatedAt && !Number.isNaN(sourceUpdatedAt.getTime()) ? sourceUpdatedAt : null,
        officialUrl,
        rawSourceData: item,
        products,
      };
    });
  },
};

// 2. Official FDA openFDA Enforcement API Connector (Food, Drugs, Devices)
const FDAConnector: SourceConnector = {
  code: 'FDA',
  name: 'U.S. Food and Drug Administration',
  baseUrl: 'https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts',
  apiEndpoint: 'https://api.fda.gov/{food|drug|device}/enforcement.json',
  description: 'Official openFDA Enforcement Reports covering food, beverages, pharmaceuticals, dietary supplements, and medical devices.',
  async fetchRecords(): Promise<NormalizedRecallRecord[]> {
    const endpoints: Array<{ url: string; defaultType: string }> = [
      { url: 'https://api.fda.gov/food/enforcement.json?sort=report_date:desc&limit=30', defaultType: 'Food' },
      { url: 'https://api.fda.gov/drug/enforcement.json?sort=report_date:desc&limit=20', defaultType: 'Drugs' },
      { url: 'https://api.fda.gov/device/enforcement.json?sort=report_date:desc&limit=20', defaultType: 'Devices' },
    ];

    const collected: NormalizedRecallRecord[] = [];
    const errors: string[] = [];

    for (const ep of endpoints) {
      try {
        const resp = await fetch(ep.url, {
          headers: { 'User-Agent': 'RecallIntelligence/1.0' },
          signal: AbortSignal.timeout(15000),
        });
        if (!resp.ok) {
          errors.push(`${ep.defaultType}: HTTP ${resp.status}`);
          continue;
        }
        const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
        const rows = Array.isArray(json.results) ? json.results : [];

        for (const row of rows) {
          const recallNumber = String(row['recall_number'] ?? row['event_id'] ?? '').trim();
          const eventId = String(row['event_id'] ?? recallNumber).trim();
          const firm = String(row['recalling_firm'] ?? 'Recalling firm not specified').trim();
          const productDesc = String(row['product_description'] ?? '').trim();
          const reason = String(row['reason_for_recall'] ?? 'Safety recall issued by FDA.').trim();
          const productType = String(row['product_type'] ?? ep.defaultType).trim();
          const classification = String(row['classification'] ?? 'Unspecified').trim();
          const codeInfo = String(row['code_info'] ?? '').trim();
          const moreCodeInfo = String(row['more_code_info'] ?? '').trim();
          const distribution = String(row['distribution_pattern'] ?? '').trim();
          const quantity = row['product_quantity'] ? String(row['product_quantity']) : null;

          const shortProduct = productDesc.split(/[;,]/)[0]?.trim().slice(0, 95) || `${productType} Product`;
          const title = `${firm} — ${shortProduct}`;

          const combinedCodeText = `${productDesc} ${codeInfo} ${moreCodeInfo}`;
          const extracted = extractCodesFromText(combinedCodeText);

          const category = classifyRecallCategory({
            sourceAgency: 'FDA',
            productType,
            title,
            description: `${productDesc} ${reason}`,
          });

          const officialUrl = eventId
            ? `https://www.accessdata.fda.gov/scripts/ires/?Event=${encodeURIComponent(eventId)}`
            : 'https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts';

          const publishedAt = parseYyyyMmDd(String(row['report_date'] ?? row['recall_initiation_date'] ?? ''));
          const updatedAt = row['center_classification_date']
            ? parseYyyyMmDd(String(row['center_classification_date']))
            : null;

          const consumerInstructions =
            classification === 'Class I'
              ? 'Class I recall (highest risk): Do not consume or use the affected lot/product. Follow recalling firm return or disposal guidance immediately.'
              : `Status: ${String(row['status'] ?? 'Ongoing')}. ${String(row['voluntary_mandated'] ?? '')}. Verify lot/code information against the official FDA enforcement report.`;

          collected.push({
            sourceAgency: 'FDA',
            externalId: `FDA-${recallNumber || eventId}`,
            recallNumber: recallNumber || eventId,
            title,
            description: productDesc || title,
            manufacturer: firm,
            brand: firm.split(' ').slice(0, 2).join(' '),
            category,
            productType,
            severity: classification || 'Unspecified',
            hazardDescription: reason,
            reportedIncidents: null,
            reportedInjuries: null,
            remedy: `Initial notification method: ${String(row['initial_firm_notification'] ?? 'Direct firm notice')}. Contact ${firm} (${[row['city'], row['state']].filter(Boolean).join(', ')}).`,
            consumerInstructions,
            distributionLocations: distribution || null,
            geographicScope: inferGeographicScope(distribution),
            productionDates: codeInfo ? codeInfo.slice(0, 250) : null,
            publishedAt,
            sourceUpdatedAt: updatedAt,
            officialUrl,
            rawSourceData: row,
            products: [
              {
                productName: shortProduct,
                brand: firm.split(' ').slice(0, 2).join(' '),
                manufacturer: firm,
                affectedModels: productDesc.slice(0, 280),
                modelNumber: extracted.models.length > 0 ? extracted.models.join(', ') : null,
                upc: extracted.upcs.length > 0 ? extracted.upcs.join(', ') : null,
                gtin: null,
                serialNumberRange: extracted.serials.length > 0 ? extracted.serials.join(', ') : null,
                lotNumber:
                  extracted.lots.length > 0
                    ? extracted.lots.join(', ')
                    : codeInfo
                      ? codeInfo.slice(0, 140)
                      : null,
                unitsAffected: quantity,
              },
            ],
          });
        }
      } catch (err) {
        errors.push(`${ep.defaultType}: ${err instanceof Error ? err.message : 'Fetch error'}`);
      }
    }

    if (collected.length === 0 && errors.length > 0) {
      throw new Error(`openFDA sync failed: ${errors.join('; ')}`);
    }

    return collected;
  },
};

// 3. Official NHTSA Vehicle Recalls API Connector
const NHTSAConnector: SourceConnector = {
  code: 'NHTSA',
  name: 'National Highway Traffic Safety Administration',
  baseUrl: 'https://www.nhtsa.gov/recalls',
  apiEndpoint: 'https://api.nhtsa.gov/recalls/recallsByVehicle',
  description: 'Official NHTSA Recalls API covering motor vehicle safety campaigns, components, and Do Not Drive / Park Outside warnings.',
  async fetchRecords(): Promise<NormalizedRecallRecord[]> {
    const queries = [
      { make: 'Ford', model: 'F-150', year: 2024 },
      { make: 'Toyota', model: 'RAV4', year: 2024 },
      { make: 'Honda', model: 'CR-V', year: 2024 },
      { make: 'Chevrolet', model: 'Silverado 1500', year: 2024 },
      { make: 'Tesla', model: 'Model Y', year: 2024 },
      { make: 'Hyundai', model: 'Tucson', year: 2024 },
      { make: 'Jeep', model: 'Grand Cherokee', year: 2024 },
    ];

    const byCampaign = new Map<string, NormalizedRecallRecord>();

    for (const q of queries) {
      const url = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(q.make)}&model=${encodeURIComponent(q.model)}&modelYear=${q.year}`;
      try {
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'RecallIntelligence/1.0' },
          signal: AbortSignal.timeout(12000),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
        const rows = Array.isArray(json.results) ? json.results : [];

        for (const row of rows.slice(0, 8)) {
          const campaign = String(row['NHTSACampaignNumber'] ?? '').trim();
          if (!campaign || byCampaign.has(campaign)) continue;

          const make = String(row['Make'] ?? q.make).trim();
          const model = String(row['Model'] ?? q.model).trim();
          const modelYear = String(row['ModelYear'] ?? q.year).trim();
          const manufacturer = String(row['Manufacturer'] ?? make).trim();
          const component = String(row['Component'] ?? 'Vehicle Component').trim();
          const summary = String(row['Summary'] ?? '').trim();
          const consequence = String(row['Consequence'] ?? 'Safety hazard described in NHTSA notice.').trim();
          const remedy = String(row['Remedy'] ?? '').trim();
          const notes = String(row['Notes'] ?? '').trim();
          const parkIt = Boolean(row['parkIt']);
          const parkOutSide = Boolean(row['parkOutSide']);

          const severity = parkIt
            ? 'Class I'
            : parkOutSide
              ? 'High Hazard'
              : 'Safety Recall';

          const title = `${modelYear} ${make} ${model} — ${component}`;
          const category = classifyRecallCategory({
            sourceAgency: 'NHTSA',
            productType: component,
            title,
            description: summary,
          });

          const publishedAt = parseNhtsaDate(String(row['ReportReceivedDate'] ?? ''));

          byCampaign.set(campaign, {
            sourceAgency: 'NHTSA',
            externalId: `NHTSA-${campaign}`,
            recallNumber: campaign,
            title,
            description: summary || title,
            manufacturer,
            brand: make,
            category,
            productType: component,
            severity,
            hazardDescription: consequence,
            reportedIncidents: parkIt
              ? 'NHTSA Do Not Drive Advisory issued.'
              : parkOutSide
                ? 'NHTSA Park Outside Advisory issued.'
                : null,
            reportedInjuries: null,
            remedy: remedy || null,
            consumerInstructions: notes || 'Check your 17-digit VIN on nhtsa.gov/recalls or contact your authorized dealer.',
            distributionLocations: 'United States authorized dealerships',
            geographicScope: 'Nationwide (US)',
            productionDates: `Model Year ${modelYear}`,
            publishedAt,
            sourceUpdatedAt: null,
            officialUrl: `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(campaign)}`,
            rawSourceData: row,
            products: [
              {
                productName: `${modelYear} ${make} ${model}`,
                brand: make,
                manufacturer,
                affectedModels: `${modelYear} ${make} ${model} (${component})`,
                modelNumber: `${make}-${model}-${modelYear}`.toUpperCase().replace(/\s+/g, '-'),
                upc: null,
                gtin: null,
                serialNumberRange: 'Verify specific 17-character VIN on NHTSA.gov',
                lotNumber: null,
                unitsAffected: null,
              },
            ],
          });
        }
      } catch {
        // Continue to next vehicle query so one transient timeout doesn't abort all NHTSA records
      }
    }

    if (byCampaign.size === 0) {
      throw new Error('NHTSA Recalls API returned no records or was unreachable.');
    }

    return Array.from(byCampaign.values());
  },
};

// 4. Official USDA FSIS Recalls API Connector
const USDAFSISConnector: SourceConnector = {
  code: 'USDA_FSIS',
  name: 'USDA Food Safety and Inspection Service',
  baseUrl: 'https://www.fsis.usda.gov/recalls',
  apiEndpoint: 'https://www.fsis.usda.gov/fsis/api/recall/v/1',
  description: 'Official USDA FSIS JSON API covering meat, poultry, and processed egg safety recalls and public health alerts.',
  async fetchRecords(): Promise<NormalizedRecallRecord[]> {
    const url = 'https://www.fsis.usda.gov/fsis/api/recall/v/1';
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'RecallIntelligence/1.0 (Public Safety Aggregator)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!resp.ok) {
      throw new Error(`USDA FSIS API unavailable (HTTP ${resp.status}). Official portal may be undergoing maintenance.`);
    }

    const contentType = resp.headers.get('content-type') ?? '';
    if (!contentType.includes('json')) {
      throw new Error('USDA FSIS endpoint returned non-JSON maintenance response.');
    }

    const rows = (await resp.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows)) return [];

    return rows.slice(0, 40).map((row) => {
      const recallNumber = String(row['field_recall_number'] ?? row['id'] ?? '').trim();
      const title = String(row['field_title'] ?? 'USDA FSIS Food Safety Recall').trim();
      const summary = String(row['field_summary'] ?? row['field_product_items'] ?? title)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const establishment = String(row['field_establishment'] ?? 'USDA Inspected Establishment').trim();
      const classification = String(row['field_recall_classification'] ?? 'Class I').trim();
      const reason = String(row['field_recall_reason'] ?? 'USDA FSIS safety recall').trim();
      const states = String(row['field_states'] ?? 'Nationwide').trim();
      const rawUrl = String(row['field_recall_url'] ?? '').trim();
      const officialUrl = rawUrl.startsWith('http')
        ? rawUrl
        : rawUrl
          ? `https://www.fsis.usda.gov${rawUrl}`
          : 'https://www.fsis.usda.gov/recalls';
      const publishedAt = row['field_recall_date']
        ? new Date(String(row['field_recall_date']))
        : new Date();
      const extracted = extractCodesFromText(summary);

      return {
        sourceAgency: 'USDA_FSIS',
        externalId: `USDA-${recallNumber || title.slice(0, 32)}`,
        recallNumber: recallNumber || 'FSIS-NOTICE',
        title,
        description: summary,
        manufacturer: establishment,
        brand: establishment.split(',')[0]?.trim() || null,
        category: 'food-and-beverages',
        productType: 'Meat, Poultry, or Egg Products',
        severity: classification.includes('I') ? classification : 'Safety Recall',
        hazardDescription: reason,
        reportedIncidents: null,
        reportedInjuries: null,
        remedy: 'Do not consume affected products. Throw away or return to place of purchase.',
        consumerInstructions: 'Check establishment number inside the USDA mark of inspection and product dates against the official FSIS recall notice.',
        distributionLocations: states,
        geographicScope: inferGeographicScope(states),
        productionDates: null,
        publishedAt: Number.isNaN(publishedAt.getTime()) ? new Date() : publishedAt,
        sourceUpdatedAt: null,
        officialUrl,
        rawSourceData: row,
        products: [
          {
            productName: title,
            brand: establishment.split(',')[0]?.trim() || null,
            manufacturer: establishment,
            affectedModels: null,
            modelNumber: null,
            upc: extracted.upcs.length > 0 ? extracted.upcs.join(', ') : null,
            gtin: null,
            serialNumberRange: null,
            lotNumber: extracted.lots.length > 0 ? extracted.lots.join(', ') : null,
            unitsAffected: row['field_qty_recovered'] ? String(row['field_qty_recovered']) : null,
          },
        ],
      };
    });
  },
};

export const CONNECTORS: Record<string, SourceConnector> = {
  CPSC: CPSCConnector,
  FDA: FDAConnector,
  NHTSA: NHTSAConnector,
  USDA_FSIS: USDAFSISConnector,
};

export async function ensureRecallSourcesSeeded(): Promise<void> {
  for (const agency of AGENCIES) {
    const connector = CONNECTORS[agency.code];
    await db
      .insert(recallSources)
      .values({
        code: agency.code,
        name: agency.name,
        baseUrl: agency.url,
        apiEndpoint: connector?.apiEndpoint ?? agency.apiUrl,
        description: connector?.description ?? agency.scope,
        healthStatus: 'unknown',
        enabled: true,
      })
      .onConflictDoNothing({ target: recallSources.code });
  }
}

export interface SyncResultSummary {
  sourceCode: string;
  status: 'success' | 'failed';
  recordsFetched: number;
  recordsInserted: number;
  recordsUpdated: number;
  duplicatesSkipped: number;
  errorMessage?: string;
}

export async function syncRecallSource(
  sourceCode: string,
  triggeredBy: string,
): Promise<SyncResultSummary> {
  await ensureRecallSourcesSeeded();
  const connector = CONNECTORS[sourceCode];
  if (!connector) {
    throw new Error(`Unknown recall source: ${sourceCode}`);
  }

  const [sourceRow] = await db
    .select()
    .from(recallSources)
    .where(eq(recallSources.code, sourceCode))
    .limit(1);

  const [logRow] = await db
    .insert(ingestionLogs)
    .values({
      sourceCode,
      triggeredBy,
      status: 'running',
      startedAt: new Date(),
    })
    .returning();

  let recordsFetched = 0;
  let recordsInserted = 0;
  let recordsUpdated = 0;
  let duplicatesSkipped = 0;

  try {
    const fetched = await connector.fetchRecords();
    recordsFetched = fetched.length;

    for (const rec of fetched) {
      await db.transaction(async (tx) => {
        const existing = await tx
          .select({ id: recalls.id, updatedAt: recalls.sourceUpdatedAt, title: recalls.title })
          .from(recalls)
          .where(
            and(
              eq(recalls.sourceAgency, rec.sourceAgency),
              eq(recalls.externalId, rec.externalId),
            ),
          )
          .limit(1);

        if (existing.length === 0) {
          const [inserted] = await tx
            .insert(recalls)
            .values({
              sourceId: sourceRow?.id ?? null,
              sourceAgency: rec.sourceAgency,
              externalId: rec.externalId,
              recallNumber: rec.recallNumber,
              title: rec.title,
              description: rec.description,
              manufacturer: rec.manufacturer,
              brand: rec.brand,
              category: rec.category,
              productType: rec.productType,
              severity: rec.severity,
              hazardDescription: rec.hazardDescription,
              reportedIncidents: rec.reportedIncidents,
              reportedInjuries: rec.reportedInjuries,
              remedy: rec.remedy,
              consumerInstructions: rec.consumerInstructions,
              distributionLocations: rec.distributionLocations,
              geographicScope: rec.geographicScope,
              productionDates: rec.productionDates,
              publishedAt: rec.publishedAt,
              sourceUpdatedAt: rec.sourceUpdatedAt,
              officialUrl: rec.officialUrl,
              rawSourceData: rec.rawSourceData,
              verificationStatus: 'verified',
              importedAt: new Date(),
              updatedAt: new Date(),
            })
            .returning({ id: recalls.id });

          if (rec.products.length > 0) {
            await tx.insert(recallProducts).values(
              rec.products.map((p) => ({
                recallId: inserted.id,
                productName: p.productName,
                brand: p.brand ?? null,
                manufacturer: p.manufacturer ?? null,
                affectedModels: p.affectedModels ?? null,
                modelNumber: p.modelNumber ?? null,
                upc: p.upc ?? null,
                gtin: p.gtin ?? null,
                serialNumberRange: p.serialNumberRange ?? null,
                lotNumber: p.lotNumber ?? null,
                unitsAffected: p.unitsAffected ?? null,
              })),
            );
          }
          recordsInserted += 1;
        } else {
          const prev = existing[0];
          const hasChanged =
            prev.title !== rec.title ||
            (rec.sourceUpdatedAt &&
              (!prev.updatedAt || rec.sourceUpdatedAt.getTime() > prev.updatedAt.getTime()));

          if (hasChanged) {
            await tx
              .update(recalls)
              .set({
                title: rec.title,
                description: rec.description,
                hazardDescription: rec.hazardDescription,
                remedy: rec.remedy,
                consumerInstructions: rec.consumerInstructions,
                sourceUpdatedAt: rec.sourceUpdatedAt,
                rawSourceData: rec.rawSourceData,
                updatedAt: new Date(),
              })
              .where(eq(recalls.id, prev.id));
            recordsUpdated += 1;
          } else {
            duplicatesSkipped += 1;
          }
        }
      });
    }

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(recalls)
      .where(eq(recalls.sourceAgency, sourceCode));

    await db
      .update(recallSources)
      .set({
        healthStatus: 'healthy',
        lastSyncAt: new Date(),
        lastSuccessAt: new Date(),
        lastError: null,
        totalRecords: count,
        updatedAt: new Date(),
      })
      .where(eq(recallSources.code, sourceCode));

    await db
      .update(ingestionLogs)
      .set({
        status: 'success',
        recordsFetched,
        recordsInserted,
        recordsUpdated,
        duplicatesSkipped,
        completedAt: new Date(),
      })
      .where(eq(ingestionLogs.id, logRow.id));

    return {
      sourceCode,
      status: 'success',
      recordsFetched,
      recordsInserted,
      recordsUpdated,
      duplicatesSkipped,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown ingestion failure';

    await db
      .update(recallSources)
      .set({
        healthStatus: 'degraded',
        lastSyncAt: new Date(),
        lastError: errorMessage,
        updatedAt: new Date(),
      })
      .where(eq(recallSources.code, sourceCode));

    await db
      .update(ingestionLogs)
      .set({
        status: 'failed',
        recordsFetched,
        recordsInserted,
        recordsUpdated,
        duplicatesSkipped,
        errorMessage,
        completedAt: new Date(),
      })
      .where(eq(ingestionLogs.id, logRow.id));

    return {
      sourceCode,
      status: 'failed',
      recordsFetched,
      recordsInserted,
      recordsUpdated,
      duplicatesSkipped,
      errorMessage,
    };
  }
}

export async function syncAllRecallSources(triggeredBy: string): Promise<SyncResultSummary[]> {
  const results: SyncResultSummary[] = [];
  for (const code of ['CPSC', 'FDA', 'NHTSA', 'USDA_FSIS']) {
    results.push(await syncRecallSource(code, triggeredBy));
  }
  return results;
}

export interface LiveVehicleLookupResult {
  vehicle: {
    vin: string | null;
    make: string;
    model: string;
    modelYear: number;
    manufacturer: string | null;
    vehicleType: string | null;
  };
  campaigns: Array<{
    recallId: number;
    campaignNumber: string;
    title: string;
    component: string;
    severity: string;
    summary: string;
    consequence: string;
    remedy: string | null;
    publishedAt: string;
    parkIt: boolean;
    parkOutside: boolean;
    officialUrl: string;
  }>;
  safetyDisclaimer: string;
}

export async function lookupLiveNhtsaVehicleRecalls(input: {
  vin?: string;
  make?: string;
  model?: string;
  modelYear?: number;
}): Promise<LiveVehicleLookupResult> {
  let make = input.make?.trim() ?? '';
  let model = input.model?.trim() ?? '';
  let modelYear = input.modelYear ?? 0;
  let manufacturer: string | null = null;
  let vehicleType: string | null = null;
  const cleanedVin = input.vin ? input.vin.trim().toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '') : '';

  if (cleanedVin) {
    if (cleanedVin.length !== 17) {
      throw new Error('A standard VIN must be exactly 17 characters (excluding I, O, and Q).');
    }
    const vpicUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(cleanedVin)}?format=json`;
    const vpicResp = await fetch(vpicUrl, {
      headers: { 'User-Agent': 'RecallIntelligence/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!vpicResp.ok) {
      throw new Error(`Official NHTSA vPIC VIN decoder returned HTTP ${vpicResp.status}.`);
    }
    const vpicJson = (await vpicResp.json()) as { Results?: Array<Record<string, string>> };
    const decoded = vpicJson.Results?.[0];
    if (!decoded || !decoded.Make || !decoded.Model || !decoded.ModelYear) {
      throw new Error('NHTSA could not decode Make, Model, and Year for this VIN. Double-check the 17 characters or search by Year, Make, and Model.');
    }
    make = decoded.Make.trim();
    model = decoded.Model.trim();
    modelYear = Number.parseInt(decoded.ModelYear, 10) || modelYear;
    manufacturer = decoded.Manufacturer?.trim() || null;
    vehicleType = decoded.VehicleType?.trim() || null;
  }

  if (!make || !model || !modelYear || modelYear < 1966 || modelYear > new Date().getFullYear() + 2) {
    throw new Error('Provide either a valid 17-character VIN or Vehicle Year, Make, and Model.');
  }

  const recallsUrl = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${modelYear}`;
  const resp = await fetch(recallsUrl, {
    headers: { 'User-Agent': 'RecallIntelligence/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    throw new Error(`Official NHTSA Recalls API returned HTTP ${resp.status}.`);
  }
  const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
  const rows = Array.isArray(json.results) ? json.results : [];

  await ensureRecallSourcesSeeded();
  const [nhtsaSource] = await db
    .select({ id: recallSources.id })
    .from(recallSources)
    .where(eq(recallSources.code, 'NHTSA'))
    .limit(1);

  const campaigns: LiveVehicleLookupResult['campaigns'] = [];
  const seenCampaigns = new Set<string>();

  for (const row of rows) {
    const campaign = String(row['NHTSACampaignNumber'] ?? '').trim();
    if (!campaign || seenCampaigns.has(campaign)) continue;
    seenCampaigns.add(campaign);

    const rowMake = String(row['Make'] ?? make).trim();
    const rowModel = String(row['Model'] ?? model).trim();
    const rowYear = String(row['ModelYear'] ?? modelYear).trim();
    const rowMfg = String(row['Manufacturer'] ?? manufacturer ?? rowMake).trim();
    const component = String(row['Component'] ?? 'Vehicle Component').trim();
    const summary = String(row['Summary'] ?? '').trim();
    const consequence = String(row['Consequence'] ?? 'Safety hazard described in official NHTSA notice.').trim();
    const remedy = String(row['Remedy'] ?? '').trim() || null;
    const notes = String(row['Notes'] ?? '').trim();
    const parkIt = Boolean(row['parkIt']);
    const parkOutside = Boolean(row['parkOutSide']);
    const severity = parkIt ? 'Class I' : parkOutside ? 'High Hazard' : 'Safety Recall';
    const title = `${rowYear} ${rowMake} ${rowModel} — ${component}`;
    const publishedAt = parseNhtsaDate(String(row['ReportReceivedDate'] ?? ''));
    const officialUrl = `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(campaign)}`;
    const externalId = `NHTSA-${campaign}`;

    const category = classifyRecallCategory({
      sourceAgency: 'NHTSA',
      productType: component,
      title,
      description: summary,
    });

    const recallId = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: recalls.id })
        .from(recalls)
        .where(and(eq(recalls.sourceAgency, 'NHTSA'), eq(recalls.externalId, externalId)))
        .limit(1);

      if (existing.length > 0) {
        return existing[0].id;
      }

      const [inserted] = await tx
        .insert(recalls)
        .values({
          sourceId: nhtsaSource?.id ?? null,
          sourceAgency: 'NHTSA',
          externalId,
          recallNumber: campaign,
          title,
          description: summary || title,
          manufacturer: rowMfg,
          brand: rowMake,
          category,
          productType: component,
          severity,
          hazardDescription: consequence,
          reportedIncidents: parkIt
            ? 'NHTSA Do Not Drive Advisory issued.'
            : parkOutside
              ? 'NHTSA Park Outside Advisory issued.'
              : null,
          reportedInjuries: null,
          remedy,
          consumerInstructions:
            notes || 'Verify your specific 17-character VIN on nhtsa.gov/recalls or contact your authorized dealer.',
          distributionLocations: 'United States authorized dealerships',
          geographicScope: 'Nationwide (US)',
          productionDates: `Model Year ${rowYear}`,
          publishedAt,
          sourceUpdatedAt: null,
          officialUrl,
          rawSourceData: row,
          verificationStatus: 'verified',
          importedAt: new Date(),
          updatedAt: new Date(),
        })
        .returning({ id: recalls.id });

      await tx.insert(recallProducts).values({
        recallId: inserted.id,
        productName: `${rowYear} ${rowMake} ${rowModel}`,
        brand: rowMake,
        manufacturer: rowMfg,
        affectedModels: `${rowYear} ${rowMake} ${rowModel} (${component})`,
        modelNumber: `${rowMake}-${rowModel}-${rowYear}`.toUpperCase().replace(/\s+/g, '-'),
        serialNumberRange: 'Verify specific 17-character VIN on NHTSA.gov',
      });

      return inserted.id;
    });

    campaigns.push({
      recallId,
      campaignNumber: campaign,
      title,
      component,
      severity,
      summary: summary || title,
      consequence,
      remedy,
      publishedAt: publishedAt.toISOString(),
      parkIt,
      parkOutside,
      officialUrl,
    });
  }

  if (campaigns.length > 0) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(recalls)
      .where(eq(recalls.sourceAgency, 'NHTSA'));
    await db
      .update(recallSources)
      .set({ totalRecords: count, updatedAt: new Date() })
      .where(eq(recallSources.code, 'NHTSA'));
  }

  return {
    vehicle: {
      vin: cleanedVin || null,
      make,
      model,
      modelYear,
      manufacturer,
      vehicleType,
    },
    campaigns,
    safetyDisclaimer:
      'Campaigns shown match the vehicle Year, Make, and Model directly from the official NHTSA Recalls API. Individual vehicle recall completion status depends on your specific 17-character VIN — verify unrepaired recall status directly on NHTSA.gov/recalls or with an authorized dealer.',
  };
}
