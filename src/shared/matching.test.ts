import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRecallMatch,
  normalizeBarcode,
  runDeterministicProductCheck,
  SAFETY_DISCLAIMER,
  type RecallMatchCandidate,
} from './matching';
import { classifyRecallCategory, RECALL_CATEGORIES } from './categories';

const SAMPLE_CPSC_RECALL: RecallMatchCandidate = {
  id: 1,
  recallNumber: '27131',
  sourceAgency: 'CPSC',
  title: 'Alliance Sports Group Recalls HALO Power Banks Due to Fire Hazard',
  description: 'Portable power banks model HAL-PBK-0060 and HAL-PBK-0061 with folding plug.',
  manufacturer: 'Alliance Sports Group',
  brand: 'HALO',
  category: 'electronics',
  severity: 'High Hazard',
  hazardDescription: 'Lithium-ion battery can overheat and ignite, posing fire and burn hazards.',
  remedy: 'Stop using immediately and request a replacement.',
  publishedAt: '2026-12-10T00:00:00.000Z',
  officialUrl: 'https://cpsc.gov/Recalls/2027/halo-power-banks',
  products: [
    {
      productName: 'HALO Lipstick Power Bank',
      brand: 'HALO',
      manufacturer: 'Alliance Sports Group',
      modelNumber: 'HAL-PBK-0060, HAL-PBK-0061',
      upc: '0840005612345',
      lotNumber: null,
      serialNumberRange: null,
    },
  ],
};

const SAMPLE_FDA_RECALL: RecallMatchCandidate = {
  id: 2,
  recallNumber: 'H-0232-2027',
  sourceAgency: 'FDA',
  title: 'Natural Food Ingredients Recalls Organic Fine Date Powder Due to Salmonella',
  description: 'Organic Fine Date Powder bulk packaging, Lot NFI26265ODP.',
  manufacturer: 'NATURAL FOOD INGREDIENTS INC',
  brand: 'Natural Food Ingredients',
  category: 'food-and-beverages',
  severity: 'Class I',
  hazardDescription: 'Positive for Salmonella.',
  remedy: 'Do not consume; return or discard.',
  publishedAt: '2026-12-02T00:00:00.000Z',
  officialUrl: 'https://www.accessdata.fda.gov/scripts/ires/?Event=100272',
  products: [
    {
      productName: 'Organic Fine Date Powder',
      brand: 'Natural Food Ingredients',
      manufacturer: 'NATURAL FOOD INGREDIENTS INC',
      modelNumber: null,
      upc: null,
      lotNumber: 'NFI26265ODP',
      serialNumberRange: null,
    },
  ],
};

test('normalizeBarcode handles UPC-A and EAN-13 leading zero equivalence', () => {
  assert.equal(normalizeBarcode('0840005612345'), normalizeBarcode('840005612345'));
  assert.equal(normalizeBarcode('00-84000-56123-45'), '840005612345');
});

test('confirmed match triggers on exact UPC match', () => {
  const result = evaluateRecallMatch({ barcode: '840005612345' }, SAMPLE_CPSC_RECALL);
  assert.ok(result);
  assert.equal(result.tier, 'confirmed');
  assert.ok(result.matchedIdentifiers.some((m) => m.includes('UPC/GTIN')));
});

test('confirmed match triggers on specific model number match', () => {
  const result = evaluateRecallMatch(
    { brand: 'HALO', modelNumber: 'HAL-PBK-0060' },
    SAMPLE_CPSC_RECALL,
  );
  assert.ok(result);
  assert.equal(result.tier, 'confirmed');
  assert.ok(result.matchedIdentifiers.some((m) => m.includes('Model number')));
});

test('confirmed match triggers on exact lot number match', () => {
  const result = evaluateRecallMatch(
    { productName: 'Organic Date Powder', lotNumber: 'NFI26265ODP' },
    SAMPLE_FDA_RECALL,
  );
  assert.ok(result);
  assert.equal(result.tier, 'confirmed');
  assert.ok(result.matchedIdentifiers.some((m) => m.includes('Lot number')));
});

test('possible match triggers on brand and product keywords without exact unit identifier', () => {
  const result = evaluateRecallMatch(
    { brand: 'HALO', productName: 'Lipstick Power Bank' },
    SAMPLE_CPSC_RECALL,
  );
  assert.ok(result);
  assert.equal(result.tier, 'possible');
  assert.ok(result.unavailableIdentifiers.some((u) => u.includes('Model number not provided')));
});

test('no match returns clean status and mandatory safety disclaimer', () => {
  const check = runDeterministicProductCheck(
    { productName: 'Ceramic Coffee Mug', brand: 'Acme Pottery', modelNumber: 'MUG-999' },
    [SAMPLE_CPSC_RECALL, SAMPLE_FDA_RECALL],
  );
  assert.equal(check.overallStatus, 'none');
  assert.equal(check.matches.length, 0);
  assert.equal(check.safetyDisclaimer, SAFETY_DISCLAIMER);
});

test('category classifier routes all official agencies to valid canonical categories', () => {
  assert.equal(RECALL_CATEGORIES.length, 14);
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'NHTSA', title: '2024 Ford F-150 Steering Column' }),
    'vehicles',
  );
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'NHTSA', title: 'Goodyear Replacement Tire Sidewall' }),
    'tires-and-automotive-equipment',
  );
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'FDA', productType: 'Devices', title: 'Infusion Pump' }),
    'medical-devices',
  );
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'FDA', productType: 'Drugs', title: 'Ibuprofen 200mg Tablet' }),
    'medicine-and-pharmaceuticals',
  );
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'CPSC', title: 'Infant Stroller Restraint Buckle' }),
    'baby-and-childrens-products',
  );
  assert.equal(
    classifyRecallCategory({ sourceAgency: 'CPSC', title: 'Portable Lithium-Ion Power Bank' }),
    'electronics',
  );
});
