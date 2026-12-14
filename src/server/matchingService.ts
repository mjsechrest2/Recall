import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  businessAccounts,
  businessInventory,
  familyMemberships,
  notifications,
  recallProducts,
  recalls,
  savedProducts,
} from '../db/schema.ts';
import {
  runDeterministicProductCheck,
  type ProductCheckInput,
  type ProductCheckResult,
  type RecallMatchCandidate,
} from '../shared/matching.ts';

export async function loadRecallCandidates(limit = 500): Promise<RecallMatchCandidate[]> {
  const recallRows = await db
    .select()
    .from(recalls)
    .orderBy(desc(recalls.publishedAt))
    .limit(limit);

  if (recallRows.length === 0) return [];

  const recallIds = recallRows.map((r) => r.id);
  const productRows = await db
    .select()
    .from(recallProducts)
    .where(inArray(recallProducts.recallId, recallIds));

  const productsByRecall = new Map<number, typeof productRows>();
  for (const p of productRows) {
    const arr = productsByRecall.get(p.recallId) ?? [];
    arr.push(p);
    productsByRecall.set(p.recallId, arr);
  }

  return recallRows.map((r) => ({
    id: r.id,
    recallNumber: r.recallNumber,
    sourceAgency: r.sourceAgency,
    title: r.title,
    description: r.description,
    manufacturer: r.manufacturer,
    brand: r.brand,
    category: r.category,
    severity: r.severity,
    hazardDescription: r.hazardDescription,
    remedy: r.remedy,
    consumerInstructions: r.consumerInstructions,
    publishedAt: r.publishedAt,
    officialUrl: r.officialUrl,
    products: (productsByRecall.get(r.id) ?? []).map((p) => ({
      productName: p.productName,
      brand: p.brand,
      manufacturer: p.manufacturer,
      affectedModels: p.affectedModels,
      modelNumber: p.modelNumber,
      upc: p.upc,
      gtin: p.gtin,
      serialNumberRange: p.serialNumberRange,
      lotNumber: p.lotNumber,
    })),
  }));
}

export async function checkProductAgainstDatabase(
  input: ProductCheckInput,
): Promise<ProductCheckResult> {
  const candidates = await loadRecallCandidates(500);
  return runDeterministicProductCheck(input, candidates);
}

export async function evaluateAndNotifySavedProduct(
  savedProductId: number,
  preloadedCandidates?: RecallMatchCandidate[],
): Promise<ProductCheckResult | null> {
  const [product] = await db
    .select()
    .from(savedProducts)
    .where(eq(savedProducts.id, savedProductId))
    .limit(1);

  if (!product) return null;

  const candidates = preloadedCandidates ?? (await loadRecallCandidates(500));
  const result = runDeterministicProductCheck(
    {
      productName: product.productName,
      brand: product.brand ?? undefined,
      manufacturer: product.manufacturer ?? undefined,
      modelNumber: product.modelNumber ?? undefined,
      barcode: product.upc ?? undefined,
      serialNumber: product.serialNumber ?? undefined,
      lotNumber: product.lotNumber ?? undefined,
    },
    candidates,
  );

  await db
    .update(savedProducts)
    .set({
      matchStatus: result.overallStatus,
      matchedRecallCount: result.matches.length,
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(savedProducts.id, product.id));

  if (!product.monitoringEnabled || result.matches.length === 0) {
    return result;
  }

  // Create deduplicated in-app notifications for top matches
  const topMatches = result.matches.slice(0, 5);
  for (const match of topMatches) {
    const notifType =
      match.tier === 'confirmed' ? 'confirmed_product_recall' : 'possible_product_match';
    const dedupeKey = `prod:${product.id}:recall:${match.recallId}:tier:${match.tier}`;
    const recommendedAction =
      match.tier === 'confirmed'
        ? match.remedy || 'Stop using this product immediately and follow the official agency recall instructions.'
        : 'Verify your product model, lot, serial number, or UPC against the official notice before taking action.';

    await db
      .insert(notifications)
      .values({
        userId: product.userId,
        recallId: match.recallId,
        savedProductId: product.id,
        type: notifType,
        dedupeKey,
        title:
          match.tier === 'confirmed'
            ? `Confirmed recall match: ${match.title}`
            : `Possible recall match (verify): ${match.title}`,
        productLabel: `${product.productName}${product.modelNumber ? ` (${product.modelNumber})` : ''}`,
        agency: match.sourceAgency,
        noticeDate: new Date(match.publishedAt),
        matchExplanation: match.explanation,
        officialUrl: match.officialUrl,
        recommendedAction,
      })
      .onConflictDoNothing({
        target: [notifications.userId, notifications.dedupeKey],
      });

    // Notify active family members if product is shared with a family group
    if (product.sharedWithFamily && product.familyGroupId) {
      const members = await db
        .select()
        .from(familyMemberships)
        .where(
          and(
            eq(familyMemberships.familyGroupId, product.familyGroupId),
            eq(familyMemberships.status, 'active'),
            eq(familyMemberships.receiveAlerts, true),
          ),
        );

      for (const m of members) {
        if (!m.userId || m.userId === product.userId) continue;
        const familyDedupeKey = `family:${product.familyGroupId}:prod:${product.id}:recall:${match.recallId}`;
        await db
          .insert(notifications)
          .values({
            userId: m.userId,
            recallId: match.recallId,
            savedProductId: product.id,
            type: 'family_alert',
            dedupeKey: familyDedupeKey,
            title: `Family safety alert (${match.tier === 'confirmed' ? 'Confirmed' : 'Possible match'}): ${match.title}`,
            productLabel: product.productName,
            agency: match.sourceAgency,
            noticeDate: new Date(match.publishedAt),
            matchExplanation: match.explanation,
            officialUrl: match.officialUrl,
            recommendedAction,
          })
          .onConflictDoNothing({
            target: [notifications.userId, notifications.dedupeKey],
          });
      }
    }
  }

  return result;
}

export async function recheckAllMonitoredProducts(): Promise<number> {
  const candidates = await loadRecallCandidates(500);
  const products = await db
    .select({ id: savedProducts.id })
    .from(savedProducts)
    .where(eq(savedProducts.monitoringEnabled, true));

  for (const p of products) {
    await evaluateAndNotifySavedProduct(p.id, candidates);
  }
  return products.length;
}

export async function recheckBusinessInventory(businessId: number): Promise<{
  checked: number;
  confirmed: number;
  possible: number;
}> {
  const candidates = await loadRecallCandidates(500);
  const items = await db
    .select()
    .from(businessInventory)
    .where(eq(businessInventory.businessId, businessId));

  let confirmed = 0;
  let possible = 0;

  for (const item of items) {
    const result = runDeterministicProductCheck(
      {
        productName: item.productName,
        brand: item.brand ?? undefined,
        manufacturer: item.manufacturer ?? undefined,
        modelNumber: item.modelNumber ?? undefined,
        barcode: item.upc ?? undefined,
        lotNumber: item.lotNumber ?? undefined,
      },
      candidates,
    );

    const top = result.matches[0] ?? null;
    if (result.overallStatus === 'confirmed') confirmed += 1;
    else if (result.overallStatus === 'possible') possible += 1;

    await db
      .update(businessInventory)
      .set({
        matchStatus: result.overallStatus,
        matchedRecallId: top ? top.recallId : null,
        matchDetails: top ? top.explanation : null,
        updatedAt: new Date(),
      })
      .where(eq(businessInventory.id, item.id));
  }

  return { checked: items.length, confirmed, possible };
}

export async function recheckAllBusinessInventories(): Promise<number> {
  const accounts = await db.select({ id: businessAccounts.id }).from(businessAccounts);
  let totalChecked = 0;
  for (const acc of accounts) {
    const res = await recheckBusinessInventory(acc.id);
    totalChecked += res.checked;
  }
  return totalChecked;
}
