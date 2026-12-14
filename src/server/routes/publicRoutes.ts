import { Router } from 'express';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { recallProducts, recalls, recallSources } from '../../db/schema.ts';
import { RECALL_CATEGORIES } from '../../shared/categories.ts';
import { createRateLimiter } from '../auth.ts';
import {
  ensureRecallSourcesSeeded,
  lookupLiveNhtsaVehicleRecalls,
  syncAllRecallSources,
} from '../connectors.ts';
import { explainRecallWithGemini, parseProductDescriptionWithGemini } from '../gemini.ts';
import { checkProductAgainstDatabase } from '../matchingService.ts';

export const publicRouter = Router();

const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'ai',
});

let initialSyncInFlight: Promise<void> | null = null;

async function ensureLiveDataBootstrap(): Promise<boolean> {
  await ensureRecallSourcesSeeded();
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(recalls);
  if (count > 0) return false;

  if (!initialSyncInFlight) {
    initialSyncInFlight = syncAllRecallSources('system:initial-bootstrap')
      .then(() => undefined)
      .catch((err) => {
        console.error('Initial official recall sync encountered an error:', err);
      })
      .finally(() => {
        initialSyncInFlight = null;
      });
  }
  await initialSyncInFlight;
  return true;
}

// GET /api/overview — Homepage stats, latest notices, recently updated, source status
publicRouter.get('/overview', async (_req, res) => {
  try {
    await ensureLiveDataBootstrap();

    const [{ totalRecalls }] = await db
      .select({ totalRecalls: sql<number>`count(*)::int` })
      .from(recalls);

    const [{ totalIdentifiers }] = await db
      .select({ totalIdentifiers: sql<number>`count(*)::int` })
      .from(recallProducts);

    const [{ highSeverityCount }] = await db
      .select({ highSeverityCount: sql<number>`count(*)::int` })
      .from(recalls)
      .where(inArray(recalls.severity, ['Class I', 'High Hazard']));

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const [{ recent30Days }] = await db
      .select({ recent30Days: sql<number>`count(*)::int` })
      .from(recalls)
      .where(gte(recalls.publishedAt, thirtyDaysAgo));

    const latestNotices = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        manufacturer: recalls.manufacturer,
        brand: recalls.brand,
        category: recalls.category,
        severity: recalls.severity,
        hazardDescription: recalls.hazardDescription,
        publishedAt: recalls.publishedAt,
        updatedAt: recalls.updatedAt,
        officialUrl: recalls.officialUrl,
        geographicScope: recalls.geographicScope,
      })
      .from(recalls)
      .orderBy(desc(recalls.publishedAt))
      .limit(8);

    const recentlyUpdated = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        manufacturer: recalls.manufacturer,
        category: recalls.category,
        severity: recalls.severity,
        publishedAt: recalls.publishedAt,
        sourceUpdatedAt: recalls.sourceUpdatedAt,
        updatedAt: recalls.updatedAt,
        officialUrl: recalls.officialUrl,
      })
      .from(recalls)
      .orderBy(desc(recalls.updatedAt), desc(recalls.publishedAt))
      .limit(6);

    const categoryRows = await db
      .select({
        category: recalls.category,
        count: sql<number>`count(*)::int`,
      })
      .from(recalls)
      .groupBy(recalls.category);

    const countByCat = new Map(categoryRows.map((r) => [r.category, r.count]));
    const categories = RECALL_CATEGORIES.map((c) => ({
      ...c,
      count: countByCat.get(c.slug) ?? 0,
    }));

    const sources = await db
      .select()
      .from(recallSources)
      .orderBy(asc(recallSources.code));

    res.json({
      stats: {
        totalRecalls,
        totalIdentifiers,
        highSeverityCount,
        recent30Days,
        activeSources: sources.filter((s) => s.totalRecords > 0).length,
      },
      latestNotices,
      recentlyUpdated,
      categories,
      sources,
    });
  } catch (error) {
    console.error('Overview endpoint failed:', error);
    res.status(500).json({ error: 'Failed to load public safety overview.' });
  }
});

// GET /api/categories — Canonical categories with real PostgreSQL counts
publicRouter.get('/categories', async (_req, res) => {
  try {
    await ensureLiveDataBootstrap();
    const rows = await db
      .select({
        category: recalls.category,
        count: sql<number>`count(*)::int`,
        latestPublishedAt: sql<string>`max(${recalls.publishedAt})`,
      })
      .from(recalls)
      .groupBy(recalls.category);

    const map = new Map(rows.map((r) => [r.category, r]));
    const categories = RECALL_CATEGORIES.map((c) => ({
      ...c,
      count: map.get(c.slug)?.count ?? 0,
      latestPublishedAt: map.get(c.slug)?.latestPublishedAt ?? null,
    }));

    res.json({ categories });
  } catch (error) {
    console.error('Categories endpoint failed:', error);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

// GET /api/recalls — Searchable, filterable, sortable, paginated recall database
publicRouter.get('/recalls', async (req, res) => {
  try {
    await ensureLiveDataBootstrap();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const agency = typeof req.query.agency === 'string' ? req.query.agency.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const severity = typeof req.query.severity === 'string' ? req.query.severity.trim() : '';
    const manufacturer =
      typeof req.query.manufacturer === 'string' ? req.query.manufacturer.trim() : '';
    const productType =
      typeof req.query.productType === 'string' ? req.query.productType.trim() : '';
    const geographicScope =
      typeof req.query.geographicScope === 'string' ? req.query.geographicScope.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(
      50,
      Math.max(5, Number.parseInt(String(req.query.pageSize ?? '20'), 10) || 20),
    );

    const conditions = [];

    if (q) {
      const pattern = `%${q}%`;
      const matchedProductRows = await db
        .select({ recallId: recallProducts.recallId })
        .from(recallProducts)
        .where(
          or(
            ilike(recallProducts.productName, pattern),
            ilike(recallProducts.modelNumber, pattern),
            ilike(recallProducts.upc, pattern),
            ilike(recallProducts.gtin, pattern),
            ilike(recallProducts.lotNumber, pattern),
            ilike(recallProducts.brand, pattern),
          ),
        )
        .limit(250);

      const matchedIds = Array.from(new Set(matchedProductRows.map((r) => r.recallId)));

      const textConds = [
        ilike(recalls.title, pattern),
        ilike(recalls.description, pattern),
        ilike(recalls.manufacturer, pattern),
        ilike(recalls.brand, pattern),
        ilike(recalls.recallNumber, pattern),
        ilike(recalls.hazardDescription, pattern),
      ];
      if (matchedIds.length > 0) {
        textConds.push(inArray(recalls.id, matchedIds));
      }
      conditions.push(or(...textConds));
    }

    if (agency && agency !== 'all') conditions.push(eq(recalls.sourceAgency, agency));
    if (category && category !== 'all') conditions.push(eq(recalls.category, category));
    if (severity && severity !== 'all') conditions.push(eq(recalls.severity, severity));
    if (manufacturer) conditions.push(ilike(recalls.manufacturer, `%${manufacturer}%`));
    if (productType) conditions.push(ilike(recalls.productType, `%${productType}%`));
    if (geographicScope && geographicScope !== 'all') {
      conditions.push(ilike(recalls.geographicScope, `%${geographicScope}%`));
    }
    if (dateFrom) {
      const parsed = new Date(dateFrom);
      if (!Number.isNaN(parsed.getTime())) conditions.push(gte(recalls.publishedAt, parsed));
    }
    if (dateTo) {
      const parsed = new Date(dateTo);
      if (!Number.isNaN(parsed.getTime())) conditions.push(lte(recalls.publishedAt, parsed));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(recalls)
      .where(whereClause);

    const orderBy =
      sort === 'oldest'
        ? [asc(recalls.publishedAt)]
        : sort === 'updated'
          ? [desc(recalls.updatedAt), desc(recalls.publishedAt)]
          : sort === 'manufacturer'
            ? [asc(recalls.manufacturer), desc(recalls.publishedAt)]
            : [desc(recalls.publishedAt)];

    const items = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        description: recalls.description,
        manufacturer: recalls.manufacturer,
        brand: recalls.brand,
        category: recalls.category,
        productType: recalls.productType,
        severity: recalls.severity,
        hazardDescription: recalls.hazardDescription,
        remedy: recalls.remedy,
        geographicScope: recalls.geographicScope,
        publishedAt: recalls.publishedAt,
        sourceUpdatedAt: recalls.sourceUpdatedAt,
        officialUrl: recalls.officialUrl,
        verificationStatus: recalls.verificationStatus,
      })
      .from(recalls)
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    // Fetch identifier counts/previews for current page
    const ids = items.map((i) => i.id);
    const prodRows =
      ids.length > 0
        ? await db.select().from(recallProducts).where(inArray(recallProducts.recallId, ids))
        : [];
    const prodByRecall = new Map<number, typeof prodRows>();
    for (const p of prodRows) {
      const list = prodByRecall.get(p.recallId) ?? [];
      list.push(p);
      prodByRecall.set(p.recallId, list);
    }

    res.json({
      items: items.map((item) => ({
        ...item,
        products: prodByRecall.get(item.id) ?? [],
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error('Recalls search failed:', error);
    res.status(500).json({ error: 'Failed to query recall database.' });
  }
});

// GET /api/recalls/:id — Complete official recall detail record + related notices
publicRouter.get('/recalls/:id', async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid recall ID.' });
      return;
    }

    const [record] = await db.select().from(recalls).where(eq(recalls.id, id)).limit(1);
    if (!record) {
      res.status(404).json({ error: 'Recall record not found.' });
      return;
    }

    const products = await db
      .select()
      .from(recallProducts)
      .where(eq(recallProducts.recallId, id));

    const related = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        manufacturer: recalls.manufacturer,
        category: recalls.category,
        severity: recalls.severity,
        publishedAt: recalls.publishedAt,
      })
      .from(recalls)
      .where(
        and(
          sql`${recalls.id} != ${id}`,
          or(
            eq(recalls.manufacturer, record.manufacturer),
            eq(recalls.category, record.category),
          ),
        ),
      )
      .orderBy(desc(recalls.publishedAt))
      .limit(5);

    res.json({
      recall: record,
      products,
      related,
    });
  } catch (error) {
    console.error('Recall detail failed:', error);
    res.status(500).json({ error: 'Failed to load recall record.' });
  }
});

// POST /api/recalls/:id/explain — Gemini plain-language safety explainer
publicRouter.post('/recalls/:id/explain', aiRateLimiter, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid recall ID.' });
      return;
    }

    const [record] = await db.select().from(recalls).where(eq(recalls.id, id)).limit(1);
    if (!record) {
      res.status(404).json({ error: 'Recall record not found.' });
      return;
    }

    if (record.aiPlainExplanation) {
      try {
        const cached = JSON.parse(record.aiPlainExplanation);
        res.json({ guide: cached, cached: true });
        return;
      } catch {
        // Regenerate if stored value wasn't structured JSON
      }
    }

    const guide = await explainRecallWithGemini({
      sourceAgency: record.sourceAgency,
      recallNumber: record.recallNumber,
      title: record.title,
      description: record.description,
      hazardDescription: record.hazardDescription,
      remedy: record.remedy,
      consumerInstructions: record.consumerInstructions,
      manufacturer: record.manufacturer,
    });

    await db
      .update(recalls)
      .set({ aiPlainExplanation: JSON.stringify(guide) })
      .where(eq(recalls.id, id));

    res.json({ guide, cached: false });
  } catch (error) {
    console.error('Gemini recall explanation error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to generate plain-language explanation.';
    res.status(502).json({ error: message });
  }
});

// POST /api/checker/check — Deterministic product check against database
const checkSchema = z.object({
  productName: z.string().max(200).optional(),
  brand: z.string().max(120).optional(),
  manufacturer: z.string().max(150).optional(),
  modelNumber: z.string().max(100).optional(),
  barcode: z.string().max(60).optional(),
  serialNumber: z.string().max(100).optional(),
  lotNumber: z.string().max(100).optional(),
});

publicRouter.post('/checker/check', async (req, res) => {
  try {
    const parsed = checkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product check fields.' });
      return;
    }
    const input = parsed.data;
    const hasAnyInput = Object.values(input).some((v) => typeof v === 'string' && v.trim().length > 0);
    if (!hasAnyInput) {
      res.status(400).json({
        error: 'Enter at least one product detail (product name, brand, model number, barcode, serial, or lot number).',
      });
      return;
    }

    await ensureLiveDataBootstrap();
    const result = await checkProductAgainstDatabase(input);
    res.json(result);
  } catch (error) {
    console.error('Product checker error:', error);
    res.status(500).json({ error: 'Failed to evaluate product against recall database.' });
  }
});

// POST /api/checker/parse — Gemini-assisted product description parsing
publicRouter.post('/checker/parse', aiRateLimiter, async (req, res) => {
  try {
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (description.length < 4 || description.length > 1500) {
      res.status(400).json({ error: 'Enter a product description between 4 and 1,500 characters.' });
      return;
    }

    const extracted = await parseProductDescriptionWithGemini(description);
    res.json({ extracted });
  } catch (error) {
    console.error('Gemini product parse error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to parse product description with AI.';
    res.status(502).json({ error: message });
  }
});

// POST /api/checker/vehicle — Live official NHTSA vPIC VIN decoder + RecallsByVehicle lookup
const vehicleLookupSchema = z.object({
  vin: z.string().max(24).optional(),
  make: z.string().max(60).optional(),
  model: z.string().max(80).optional(),
  modelYear: z.coerce.number().int().min(1966).max(2030).optional(),
});

publicRouter.post('/checker/vehicle', aiRateLimiter, async (req, res) => {
  try {
    const parsed = vehicleLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid 17-character VIN or Vehicle Year, Make, and Model.' });
      return;
    }

    const result = await lookupLiveNhtsaVehicleRecalls(parsed.data);
    res.json(result);
  } catch (error) {
    console.error('Live NHTSA vehicle lookup error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to query official NHTSA vehicle recalls.';
    const status = message.includes('VIN') || message.includes('Provide either') ? 400 : 502;
    res.status(status).json({ error: message });
  }
});

// GET /api/intelligence/summary — Real historical analytics from PostgreSQL
publicRouter.get('/intelligence/summary', async (_req, res) => {
  try {
    await ensureLiveDataBootstrap();

    const byAgency = await db
      .select({
        agency: recalls.sourceAgency,
        count: sql<number>`count(*)::int`,
        highSeverity: sql<number>`count(*) filter (where ${recalls.severity} in ('Class I', 'High Hazard'))::int`,
      })
      .from(recalls)
      .groupBy(recalls.sourceAgency)
      .orderBy(desc(sql`count(*)`));

    const byCategory = await db
      .select({
        category: recalls.category,
        count: sql<number>`count(*)::int`,
      })
      .from(recalls)
      .groupBy(recalls.category)
      .orderBy(desc(sql`count(*)`));

    const monthlyTrend = await db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${recalls.publishedAt}), 'YYYY-MM')`,
        total: sql<number>`count(*)::int`,
        cpsc: sql<number>`count(*) filter (where ${recalls.sourceAgency} = 'CPSC')::int`,
        fda: sql<number>`count(*) filter (where ${recalls.sourceAgency} = 'FDA')::int`,
        nhtsa: sql<number>`count(*) filter (where ${recalls.sourceAgency} = 'NHTSA')::int`,
        usda: sql<number>`count(*) filter (where ${recalls.sourceAgency} = 'USDA_FSIS')::int`,
      })
      .from(recalls)
      .groupBy(sql`date_trunc('month', ${recalls.publishedAt})`)
      .orderBy(asc(sql`date_trunc('month', ${recalls.publishedAt})`))
      .limit(24);

    const repeatManufacturers = await db
      .select({
        manufacturer: recalls.manufacturer,
        recallCount: sql<number>`count(*)::int`,
        agencies: sql<string>`string_agg(distinct ${recalls.sourceAgency}, ', ')`,
        latestNotice: sql<string>`max(${recalls.publishedAt})`,
      })
      .from(recalls)
      .groupBy(recalls.manufacturer)
      .having(sql`count(*) >= 2`)
      .orderBy(desc(sql`count(*)`))
      .limit(15);

    const byGeographicScope = await db
      .select({
        scope: sql<string>`coalesce(${recalls.geographicScope}, 'United States')`,
        count: sql<number>`count(*)::int`,
      })
      .from(recalls)
      .groupBy(sql`coalesce(${recalls.geographicScope}, 'United States')`)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const bySeverity = await db
      .select({
        severity: recalls.severity,
        count: sql<number>`count(*)::int`,
      })
      .from(recalls)
      .groupBy(recalls.severity)
      .orderBy(desc(sql`count(*)`));

    const [{ totalRecalls, earliestNotice, latestNotice }] = await db
      .select({
        totalRecalls: sql<number>`count(*)::int`,
        earliestNotice: sql<string>`min(${recalls.publishedAt})`,
        latestNotice: sql<string>`max(${recalls.publishedAt})`,
      })
      .from(recalls);

    res.json({
      metadata: {
        totalRecalls,
        earliestNotice,
        latestNotice,
        methodologyNote:
          'All charts and figures are descriptive historical aggregations computed strictly from imported official government recall notices. Counts reflect reporting volume in this database and do not imply causation or predict future defect rates.',
      },
      byAgency,
      byCategory,
      monthlyTrend,
      repeatManufacturers,
      byGeographicScope,
      bySeverity,
    });
  } catch (error) {
    console.error('Intelligence summary failed:', error);
    res.status(500).json({ error: 'Failed to compute recall intelligence metrics.' });
  }
});
