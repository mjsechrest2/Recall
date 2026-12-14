export interface ProductCheckInput {
  productName?: string;
  brand?: string;
  manufacturer?: string;
  modelNumber?: string;
  barcode?: string; // UPC or GTIN
  serialNumber?: string;
  lotNumber?: string;
}

export interface RecallProductCandidate {
  productName: string;
  brand?: string | null;
  manufacturer?: string | null;
  affectedModels?: string | null;
  modelNumber?: string | null;
  upc?: string | null;
  gtin?: string | null;
  serialNumberRange?: string | null;
  lotNumber?: string | null;
}

export interface RecallMatchCandidate {
  id: number;
  recallNumber: string;
  sourceAgency: string;
  title: string;
  description: string;
  manufacturer: string;
  brand?: string | null;
  category: string;
  severity: string;
  hazardDescription: string;
  remedy?: string | null;
  consumerInstructions?: string | null;
  publishedAt: string | Date;
  officialUrl: string;
  products: RecallProductCandidate[];
}

export type MatchTier = 'confirmed' | 'possible' | 'none';

export interface RecallMatchEvaluation {
  recallId: number;
  recallNumber: string;
  sourceAgency: string;
  title: string;
  manufacturer: string;
  brand: string | null;
  category: string;
  severity: string;
  hazardDescription: string;
  remedy: string | null;
  publishedAt: string;
  officialUrl: string;
  tier: Exclude<MatchTier, 'none'>;
  score: number;
  matchedIdentifiers: string[];
  unavailableIdentifiers: string[];
  explanation: string;
}

export interface ProductCheckResult {
  overallStatus: MatchTier;
  confirmedCount: number;
  possibleCount: number;
  matches: RecallMatchEvaluation[];
  unavailableIdentifiers: string[];
  safetyDisclaimer: string;
}

export const SAFETY_DISCLAIMER =
  'No matching recall record does not guarantee that a product is safe or unaffected. Always verify model, serial, lot, and UPC identifiers directly against the official agency notice and manufacturer website.';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'inc',
  'llc',
  'corp',
  'ltd',
  'company',
  'group',
  'products',
  'product',
  'usa',
  'model',
  'models',
  'series',
  'brand',
  'pack',
  'size',
]);

export function normalizeCode(value: string | null | undefined): string {
  if (!value) return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeBarcode(value: string | null | undefined): string {
  if (!value) return '';
  const digits = value.replace(/\D/g, '');
  // Strip leading zeros for UPC-A (12) vs EAN-13 (13) vs GTIN-14 equivalence
  return digits.replace(/^0+/, '');
}

export function tokenize(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function extractIdentifierTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  const parts = text
    .split(/[,;\n|]+/)
    .map((p) => normalizeCode(p))
    .filter((p) => p.length >= 3);
  return Array.from(new Set(parts));
}

export function evaluateRecallMatch(
  input: ProductCheckInput,
  recall: RecallMatchCandidate,
): RecallMatchEvaluation | null {
  const inputBarcode = normalizeBarcode(input.barcode);
  const inputModel = normalizeCode(input.modelNumber);
  const inputSerial = normalizeCode(input.serialNumber);
  const inputLot = normalizeCode(input.lotNumber);
  const inputBrandTokens = tokenize(input.brand);
  const inputMfgTokens = tokenize(input.manufacturer);
  const inputNameTokens = tokenize(input.productName);

  const recallText = [
    recall.title,
    recall.description,
    recall.manufacturer,
    recall.brand ?? '',
    ...recall.products.map((p) =>
      [p.productName, p.brand, p.manufacturer, p.affectedModels, p.modelNumber].filter(Boolean).join(' '),
    ),
  ].join(' ');

  const recallNormalizedBlob = normalizeCode(recallText);
  const recallTokens = new Set(tokenize(recallText));
  const recallBrandMfgTokens = new Set(
    tokenize(
      [
        recall.manufacturer,
        recall.brand ?? '',
        ...recall.products.map((p) => `${p.brand ?? ''} ${p.manufacturer ?? ''}`),
      ].join(' '),
    ),
  );

  // Collect structured identifiers published in the recall
  const recallBarcodes = new Set<string>();
  const recallModels = new Set<string>();
  const recallLots = new Set<string>();
  const recallSerials = new Set<string>();

  for (const p of recall.products) {
    for (const raw of [p.upc, p.gtin]) {
      if (raw) {
        for (const piece of raw.split(/[,;\s]+/)) {
          const norm = normalizeBarcode(piece);
          if (norm.length >= 8) recallBarcodes.add(norm);
        }
      }
    }
    for (const m of extractIdentifierTokens(p.modelNumber)) recallModels.add(m);
    for (const m of extractIdentifierTokens(p.affectedModels)) recallModels.add(m);
    for (const l of extractIdentifierTokens(p.lotNumber)) recallLots.add(l);
    for (const s of extractIdentifierTokens(p.serialNumberRange)) recallSerials.add(s);
  }

  const matchedIdentifiers: string[] = [];
  const unavailableIdentifiers: string[] = [];
  let confirmed = false;
  let score = 0;

  // 1. Barcode / UPC / GTIN matching
  if (inputBarcode.length >= 8) {
    if (recallBarcodes.size === 0) {
      unavailableIdentifiers.push('UPC/GTIN barcode not published in official recall notice');
    } else if (recallBarcodes.has(inputBarcode)) {
      confirmed = true;
      score += 100;
      matchedIdentifiers.push(`UPC/GTIN barcode (${input.barcode?.trim()})`);
    }
  } else if (recallBarcodes.size > 0) {
    unavailableIdentifiers.push('UPC/barcode not provided by user');
  }

  // 2. Model number matching
  if (inputModel.length >= 3) {
    const exactStructuredModel = recallModels.has(inputModel);
    const exactInNoticeText = inputModel.length >= 4 && recallNormalizedBlob.includes(inputModel);
    if (exactStructuredModel || exactInNoticeText) {
      score += exactStructuredModel ? 80 : 65;
      matchedIdentifiers.push(`Model number (${input.modelNumber?.trim()})`);
      // Confirm if strong model identifier (>=5 chars with digits) or paired with brand/mfg match
      const looksSpecificCode = inputModel.length >= 5 && /\d/.test(inputModel);
      const brandMatches =
        inputBrandTokens.some((t) => recallBrandMfgTokens.has(t) || recallTokens.has(t)) ||
        inputMfgTokens.some((t) => recallBrandMfgTokens.has(t) || recallTokens.has(t));
      if (looksSpecificCode || brandMatches) {
        confirmed = true;
      }
    } else if (recallModels.size === 0) {
      unavailableIdentifiers.push('Structured model numbers not listed in official notice');
    }
  } else if (recallModels.size > 0) {
    unavailableIdentifiers.push('Model number not provided by user');
  }

  // 3. Lot number matching
  if (inputLot.length >= 3) {
    const exactLot =
      recallLots.has(inputLot) || (inputLot.length >= 5 && recallNormalizedBlob.includes(inputLot));
    if (exactLot) {
      score += 75;
      matchedIdentifiers.push(`Lot number (${input.lotNumber?.trim()})`);
      if (inputLot.length >= 5) {
        confirmed = true;
      }
    } else if (recallLots.size === 0) {
      unavailableIdentifiers.push('Lot numbers not published in official notice');
    }
  } else if (recallLots.size > 0) {
    unavailableIdentifiers.push('Lot number not provided by user');
  }

  // 4. Serial number matching
  if (inputSerial.length >= 4) {
    const exactSerial =
      recallSerials.has(inputSerial) ||
      (inputSerial.length >= 6 && recallNormalizedBlob.includes(inputSerial));
    if (exactSerial) {
      score += 80;
      confirmed = true;
      matchedIdentifiers.push(`Serial number (${input.serialNumber?.trim()})`);
    } else if (recallSerials.size === 0) {
      unavailableIdentifiers.push('Serial number range not published in official notice');
    }
  } else if (recallSerials.size > 0) {
    unavailableIdentifiers.push('Serial number not provided by user');
  }

  // 5. Brand and manufacturer token matching
  const matchedBrandTokens = inputBrandTokens.filter(
    (t) => recallBrandMfgTokens.has(t) || recallTokens.has(t),
  );
  if (matchedBrandTokens.length > 0) {
    score += 25;
    matchedIdentifiers.push(`Brand (${input.brand?.trim()})`);
  }

  const matchedMfgTokens = inputMfgTokens.filter(
    (t) => recallBrandMfgTokens.has(t) || recallTokens.has(t),
  );
  if (matchedMfgTokens.length > 0) {
    score += 20;
    matchedIdentifiers.push(`Manufacturer (${input.manufacturer?.trim()})`);
  }

  // 6. Product name token overlap
  const matchedNameTokens = inputNameTokens.filter((t) => recallTokens.has(t));
  const nameOverlapRatio =
    inputNameTokens.length > 0 ? matchedNameTokens.length / inputNameTokens.length : 0;

  if (matchedNameTokens.length >= 2 || (inputNameTokens.length === 1 && matchedNameTokens.length === 1)) {
    score += Math.round(nameOverlapRatio * 35);
    matchedIdentifiers.push(`Product keywords (${matchedNameTokens.slice(0, 4).join(', ')})`);
  }

  // Filter out weak/irrelevant noise
  const hasMeaningfulSignal =
    confirmed ||
    score >= 40 ||
    (matchedNameTokens.length >= 2 && nameOverlapRatio >= 0.5) ||
    (matchedBrandTokens.length > 0 && matchedNameTokens.length >= 1) ||
    (matchedMfgTokens.length > 0 && matchedNameTokens.length >= 1);

  if (!hasMeaningfulSignal || matchedIdentifiers.length === 0) {
    return null;
  }

  const tier: 'confirmed' | 'possible' = confirmed ? 'confirmed' : 'possible';
  const explanation =
    tier === 'confirmed'
      ? `Confirmed deterministic identifier match on ${matchedIdentifiers.join('; ')}. Review the official ${recall.sourceAgency} recall notice #${recall.recallNumber} for exact remedy instructions.`
      : `Possible match based on ${matchedIdentifiers.join('; ')}. Specific unit identifiers require manual verification against the official ${recall.sourceAgency} notice #${recall.recallNumber}.`;

  return {
    recallId: recall.id,
    recallNumber: recall.recallNumber,
    sourceAgency: recall.sourceAgency,
    title: recall.title,
    manufacturer: recall.manufacturer,
    brand: recall.brand ?? null,
    category: recall.category,
    severity: recall.severity,
    hazardDescription: recall.hazardDescription,
    remedy: recall.remedy ?? null,
    publishedAt:
      recall.publishedAt instanceof Date
        ? recall.publishedAt.toISOString()
        : String(recall.publishedAt),
    officialUrl: recall.officialUrl,
    tier,
    score,
    matchedIdentifiers,
    unavailableIdentifiers,
    explanation,
  };
}

export function runDeterministicProductCheck(
  input: ProductCheckInput,
  recalls: RecallMatchCandidate[],
): ProductCheckResult {
  const evaluations: RecallMatchEvaluation[] = [];

  for (const recall of recalls) {
    const result = evaluateRecallMatch(input, recall);
    if (result) {
      evaluations.push(result);
    }
  }

  evaluations.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === 'confirmed' ? -1 : 1;
    return b.score - a.score;
  });

  const confirmedCount = evaluations.filter((e) => e.tier === 'confirmed').length;
  const possibleCount = evaluations.filter((e) => e.tier === 'possible').length;
  const overallStatus: MatchTier =
    confirmedCount > 0 ? 'confirmed' : possibleCount > 0 ? 'possible' : 'none';

  const globalUnavailable: string[] = [];
  if (!normalizeBarcode(input.barcode)) globalUnavailable.push('UPC / Barcode not entered');
  if (!normalizeCode(input.modelNumber)) globalUnavailable.push('Model number not entered');
  if (!normalizeCode(input.serialNumber)) globalUnavailable.push('Serial number not entered');
  if (!normalizeCode(input.lotNumber)) globalUnavailable.push('Lot number not entered');

  return {
    overallStatus,
    confirmedCount,
    possibleCount,
    matches: evaluations.slice(0, 25),
    unavailableIdentifiers: globalUnavailable,
    safetyDisclaimer: SAFETY_DISCLAIMER,
  };
}
