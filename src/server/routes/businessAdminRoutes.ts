import { Router } from 'express';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditEvents,
  businessAccounts,
  businessInventory,
  ingestionLogs,
  recalls,
  recallSources,
  users,
} from '../../db/schema.ts';
import { logAuditEvent, requireAdmin, requireAuth, type AuthRequest } from '../auth.ts';
import { ensureRecallSourcesSeeded, syncAllRecallSources, syncRecallSource } from '../connectors.ts';
import {
  recheckAllBusinessInventories,
  recheckAllMonitoredProducts,
  recheckBusinessInventory,
} from '../matchingService.ts';

export const businessAdminRouter = Router();

// ============================================================
// BUSINESS PORTAL ROUTES (strictly isolated per business owner)
// ============================================================

const businessAccountSchema = z.object({
  organizationName: z.string().min(2).max(160),
  industry: z.string().min(2).max(100),
  contactEmail: z.string().email().max(160),
  monitoredManufacturers: z.array(z.string().max(120)).max(50).optional(),
  monitoredSuppliers: z.array(z.string().max(120)).max(50).optional(),
  monitoredCategories: z.array(z.string().max(80)).max(14).optional(),
  subscriptionTier: z.enum(['starter', 'professional', 'enterprise']).optional(),
});

businessAdminRouter.get('/business/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.json({ account: null, inventorySummary: null });
      return;
    }

    const [{ totalSkus, totalUnits, confirmedCount, possibleCount, affectedUnits }] = await db
      .select({
        totalSkus: sql<number>`count(*)::int`,
        totalUnits: sql<number>`coalesce(sum(${businessInventory.quantityOnHand}), 0)::int`,
        confirmedCount: sql<number>`count(*) filter (where ${businessInventory.matchStatus} = 'confirmed')::int`,
        possibleCount: sql<number>`count(*) filter (where ${businessInventory.matchStatus} = 'possible')::int`,
        affectedUnits: sql<number>`coalesce(sum(${businessInventory.quantityOnHand}) filter (where ${businessInventory.matchStatus} in ('confirmed', 'possible')), 0)::int`,
      })
      .from(businessInventory)
      .where(eq(businessInventory.businessId, account.id));

    res.json({
      account,
      inventorySummary: {
        totalSkus,
        totalUnits,
        confirmedCount,
        possibleCount,
        affectedUnits,
      },
    });
  } catch (error) {
    console.error('Business account load error:', error);
    res.status(500).json({ error: 'Failed to load business account.' });
  }
});

businessAdminRouter.post('/business/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = businessAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid organization fields.' });
      return;
    }

    const d = parsed.data;
    const [account] = await db
      .insert(businessAccounts)
      .values({
        ownerUserId: req.authUser!.id,
        organizationName: d.organizationName.trim(),
        industry: d.industry.trim(),
        contactEmail: d.contactEmail.trim().toLowerCase(),
        monitoredManufacturers: d.monitoredManufacturers ?? [],
        monitoredSuppliers: d.monitoredSuppliers ?? [],
        monitoredCategories: d.monitoredCategories ?? [],
        subscriptionTier: d.subscriptionTier ?? 'starter',
      })
      .onConflictDoUpdate({
        target: businessAccounts.ownerUserId,
        set: {
          organizationName: d.organizationName.trim(),
          industry: d.industry.trim(),
          contactEmail: d.contactEmail.trim().toLowerCase(),
          monitoredManufacturers: d.monitoredManufacturers ?? [],
          monitoredSuppliers: d.monitoredSuppliers ?? [],
          monitoredCategories: d.monitoredCategories ?? [],
          subscriptionTier: d.subscriptionTier ?? 'starter',
          updatedAt: new Date(),
        },
      })
      .returning();

    await logAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'business.account_saved',
      entityType: 'business_account',
      entityId: account.id,
      details: { organizationName: account.organizationName },
      ipAddress: req.ip,
    });

    res.status(201).json({ account });
  } catch (error) {
    console.error('Save business account error:', error);
    res.status(500).json({ error: 'Failed to save business organization.' });
  }
});

const inventoryItemSchema = z.object({
  sku: z.string().min(1).max(80),
  productName: z.string().min(2).max(180),
  brand: z.string().max(120).optional().nullable(),
  manufacturer: z.string().max(150).optional().nullable(),
  supplier: z.string().max(150).optional().nullable(),
  modelNumber: z.string().max(100).optional().nullable(),
  upc: z.string().max(50).optional().nullable(),
  lotNumber: z.string().max(100).optional().nullable(),
  category: z.string().min(2).max(80),
  quantityOnHand: z.number().int().min(0).max(10_000_000).default(0),
  warehouseLocation: z.string().max(120).optional().nullable(),
});

businessAdminRouter.get('/business/inventory', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.status(404).json({ error: 'Register your organization first.' });
      return;
    }

    const items = await db
      .select({
        id: businessInventory.id,
        sku: businessInventory.sku,
        productName: businessInventory.productName,
        brand: businessInventory.brand,
        manufacturer: businessInventory.manufacturer,
        supplier: businessInventory.supplier,
        modelNumber: businessInventory.modelNumber,
        upc: businessInventory.upc,
        lotNumber: businessInventory.lotNumber,
        category: businessInventory.category,
        quantityOnHand: businessInventory.quantityOnHand,
        warehouseLocation: businessInventory.warehouseLocation,
        matchStatus: businessInventory.matchStatus,
        matchedRecallId: businessInventory.matchedRecallId,
        matchDetails: businessInventory.matchDetails,
        recallTitle: recalls.title,
        recallNumber: recalls.recallNumber,
        recallAgency: recalls.sourceAgency,
        recallOfficialUrl: recalls.officialUrl,
      })
      .from(businessInventory)
      .leftJoin(recalls, eq(businessInventory.matchedRecallId, recalls.id))
      .where(eq(businessInventory.businessId, account.id))
      .orderBy(desc(businessInventory.createdAt));

    res.json({ items });
  } catch (error) {
    console.error('Business inventory list error:', error);
    res.status(500).json({ error: 'Failed to load business inventory.' });
  }
});

businessAdminRouter.post('/business/inventory', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.status(404).json({ error: 'Register your organization before adding inventory.' });
      return;
    }

    const itemsRaw = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    if (itemsRaw.length === 0 || itemsRaw.length > 200) {
      res.status(400).json({ error: 'Provide between 1 and 200 inventory rows.' });
      return;
    }

    const validated = [];
    for (const raw of itemsRaw) {
      const parsed = inventoryItemSchema.safeParse(raw);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inventory row.' });
        return;
      }
      validated.push(parsed.data);
    }

    await db.insert(businessInventory).values(
      validated.map((d) => ({
        businessId: account.id,
        sku: d.sku.trim(),
        productName: d.productName.trim(),
        brand: d.brand?.trim() || null,
        manufacturer: d.manufacturer?.trim() || null,
        supplier: d.supplier?.trim() || null,
        modelNumber: d.modelNumber?.trim() || null,
        upc: d.upc?.trim() || null,
        lotNumber: d.lotNumber?.trim() || null,
        category: d.category,
        quantityOnHand: d.quantityOnHand,
        warehouseLocation: d.warehouseLocation?.trim() || null,
      })),
    );

    const summary = await recheckBusinessInventory(account.id);
    res.status(201).json({ inserted: validated.length, matchSummary: summary });
  } catch (error) {
    console.error('Add business inventory error:', error);
    res.status(500).json({ error: 'Failed to save inventory items.' });
  }
});

businessAdminRouter.post('/business/inventory/match', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const summary = await recheckBusinessInventory(account.id);
    res.json({ matchSummary: summary });
  } catch (error) {
    console.error('Business inventory match error:', error);
    res.status(500).json({ error: 'Failed to match business inventory.' });
  }
});

businessAdminRouter.delete('/business/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }

    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    await db
      .delete(businessInventory)
      .where(and(eq(businessInventory.id, id), eq(businessInventory.businessId, account.id)));

    res.json({ success: true });
  } catch (error) {
    console.error('Delete inventory error:', error);
    res.status(500).json({ error: 'Failed to delete inventory item.' });
  }
});

businessAdminRouter.get('/business/alerts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [account] = await db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.ownerUserId, req.authUser!.id))
      .limit(1);

    if (!account) {
      res.json({ alerts: [] });
      return;
    }

    const conditions = [];
    for (const mfg of account.monitoredManufacturers ?? []) {
      if (mfg.trim()) conditions.push(ilike(recalls.manufacturer, `%${mfg.trim()}%`));
    }
    for (const sup of account.monitoredSuppliers ?? []) {
      if (sup.trim()) conditions.push(ilike(recalls.description, `%${sup.trim()}%`));
    }
    if ((account.monitoredCategories ?? []).length > 0) {
      conditions.push(inArray(recalls.category, account.monitoredCategories));
    }

    if (conditions.length === 0) {
      res.json({ alerts: [] });
      return;
    }

    const alerts = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        manufacturer: recalls.manufacturer,
        category: recalls.category,
        severity: recalls.severity,
        hazardDescription: recalls.hazardDescription,
        publishedAt: recalls.publishedAt,
        officialUrl: recalls.officialUrl,
      })
      .from(recalls)
      .where(or(...conditions))
      .orderBy(desc(recalls.publishedAt))
      .limit(40);

    res.json({ alerts });
  } catch (error) {
    console.error('Business alerts error:', error);
    res.status(500).json({ error: 'Failed to load business alerts.' });
  }
});

// ============================================================
// ADMINISTRATION ROUTES (strictly protected by requireAdmin)
// ============================================================

businessAdminRouter.get('/admin/overview', requireAdmin, async (_req, res) => {
  try {
    await ensureRecallSourcesSeeded();

    const [{ totalRecalls }] = await db
      .select({ totalRecalls: sql<number>`count(*)::int` })
      .from(recalls);
    const [{ unverifiedCount }] = await db
      .select({ unverifiedCount: sql<number>`count(*)::int` })
      .from(recalls)
      .where(inArray(recalls.verificationStatus, ['unverified', 'flagged']));
    const [{ totalUsers }] = await db
      .select({ totalUsers: sql<number>`count(*)::int` })
      .from(users);
    const [{ failedIngestions }] = await db
      .select({ failedIngestions: sql<number>`count(*)::int` })
      .from(ingestionLogs)
      .where(eq(ingestionLogs.status, 'failed'));
    const [{ totalDuplicatesSkipped }] = await db
      .select({ totalDuplicatesSkipped: sql<number>`coalesce(sum(${ingestionLogs.duplicatesSkipped}), 0)::int` })
      .from(ingestionLogs);

    const sources = await db.select().from(recallSources);
    const recentLogs = await db
      .select()
      .from(ingestionLogs)
      .orderBy(desc(ingestionLogs.startedAt))
      .limit(25);
    const recentAudits = await db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(30);

    res.json({
      kpis: {
        totalRecalls,
        unverifiedCount,
        totalUsers,
        failedIngestions,
        totalDuplicatesSkipped,
      },
      sources,
      recentLogs,
      recentAudits,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Failed to load admin dashboard.' });
  }
});

businessAdminRouter.post('/admin/sync', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const sourceCode =
      typeof req.body?.sourceCode === 'string' ? req.body.sourceCode.trim().toUpperCase() : 'ALL';
    const triggeredBy = `admin:${req.authUser!.email}`;

    const results =
      sourceCode === 'ALL'
        ? await syncAllRecallSources(triggeredBy)
        : [await syncRecallSource(sourceCode, triggeredBy)];

    const recheckedProducts = await recheckAllMonitoredProducts();
    const recheckedBusinessSkus = await recheckAllBusinessInventories();

    await logAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.manual_sync',
      entityType: 'recall_source',
      entityId: sourceCode,
      details: { results, recheckedProducts, recheckedBusinessSkus },
      ipAddress: req.ip,
    });

    res.json({ results, recheckedProducts, recheckedBusinessSkus });
  } catch (error) {
    console.error('Admin sync error:', error);
    res.status(500).json({ error: 'Manual synchronization failed.' });
  }
});

businessAdminRouter.get('/admin/recalls', requireAdmin, async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conds = [];
    if (status && status !== 'all') conds.push(eq(recalls.verificationStatus, status));
    if (q) {
      conds.push(
        or(
          ilike(recalls.title, `%${q}%`),
          ilike(recalls.recallNumber, `%${q}%`),
          ilike(recalls.manufacturer, `%${q}%`),
        ),
      );
    }

    const items = await db
      .select({
        id: recalls.id,
        recallNumber: recalls.recallNumber,
        sourceAgency: recalls.sourceAgency,
        title: recalls.title,
        manufacturer: recalls.manufacturer,
        category: recalls.category,
        severity: recalls.severity,
        verificationStatus: recalls.verificationStatus,
        publishedAt: recalls.publishedAt,
        importedAt: recalls.importedAt,
        officialUrl: recalls.officialUrl,
      })
      .from(recalls)
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(recalls.publishedAt))
      .limit(60);

    res.json({ items });
  } catch (error) {
    console.error('Admin recalls list error:', error);
    res.status(500).json({ error: 'Failed to load recall records.' });
  }
});

const adminRecallPatchSchema = z.object({
  verificationStatus: z.enum(['verified', 'unverified', 'flagged', 'corrected']).optional(),
  category: z.string().min(2).max(80).optional(),
  severity: z.string().min(2).max(40).optional(),
  manufacturer: z.string().min(2).max(160).optional(),
  title: z.string().min(4).max(260).optional(),
});

businessAdminRouter.patch('/admin/recalls/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid recall ID.' });
      return;
    }

    const parsed = adminRecallPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recall update payload.' });
      return;
    }

    const d = parsed.data;
    const [updated] = await db
      .update(recalls)
      .set({
        ...(d.verificationStatus ? { verificationStatus: d.verificationStatus } : {}),
        ...(d.category ? { category: d.category } : {}),
        ...(d.severity ? { severity: d.severity } : {}),
        ...(d.manufacturer ? { manufacturer: d.manufacturer.trim() } : {}),
        ...(d.title ? { title: d.title.trim() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(recalls.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Recall not found.' });
      return;
    }

    await logAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.recall_corrected',
      entityType: 'recall',
      entityId: id,
      details: d,
      ipAddress: req.ip,
    });

    res.json({ recall: updated });
  } catch (error) {
    console.error('Admin recall patch error:', error);
    res.status(500).json({ error: 'Failed to update recall record.' });
  }
});

businessAdminRouter.get('/admin/users', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        region: users.region,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(100);

    res.json({ users: rows });
  } catch (error) {
    console.error('Admin users list error:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

businessAdminRouter.patch('/admin/users/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const role = req.body?.role;
    if (!Number.isFinite(id) || !['consumer', 'business', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Invalid user ID or role.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
      });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await logAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.user_role_updated',
      entityType: 'user',
      entityId: id,
      details: { role },
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Admin user update error:', error);
    res.status(500).json({ error: 'Failed to update user role.' });
  }
});
