import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('consumer'), // consumer | business | admin
    region: text('region'),
    phone: text('phone'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_email').on(table.email), index('idx_users_role').on(table.role)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    csrfToken: text('csrf_token').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_sessions_user_id').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ],
);

export const recallSources = pgTable('recall_sources', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // CPSC | FDA | NHTSA | USDA_FSIS
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  apiEndpoint: text('api_endpoint').notNull(),
  description: text('description').notNull(),
  healthStatus: text('health_status').notNull().default('unknown'), // healthy | degraded | error | unknown
  lastSyncAt: timestamp('last_sync_at'),
  lastSuccessAt: timestamp('last_success_at'),
  lastError: text('last_error'),
  totalRecords: integer('total_records').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const recalls = pgTable(
  'recalls',
  {
    id: serial('id').primaryKey(),
    sourceId: integer('source_id')
      .references(() => recallSources.id, { onDelete: 'set null' }),
    sourceAgency: text('source_agency').notNull(), // CPSC | FDA | NHTSA | USDA_FSIS
    externalId: text('external_id').notNull(),
    recallNumber: text('recall_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    manufacturer: text('manufacturer').notNull(),
    brand: text('brand'),
    category: text('category').notNull(),
    productType: text('product_type'),
    severity: text('severity').notNull().default('Unspecified'),
    hazardDescription: text('hazard_description').notNull(),
    reportedIncidents: text('reported_incidents'),
    reportedInjuries: text('reported_injuries'),
    remedy: text('remedy'),
    consumerInstructions: text('consumer_instructions'),
    distributionLocations: text('distribution_locations'),
    geographicScope: text('geographic_scope'),
    productionDates: text('production_dates'),
    publishedAt: timestamp('published_at').notNull(),
    sourceUpdatedAt: timestamp('source_updated_at'),
    officialUrl: text('official_url').notNull(),
    rawSourceData: jsonb('raw_source_data').notNull(),
    verificationStatus: text('verification_status').notNull().default('verified'), // verified | unverified | flagged | corrected
    aiPlainExplanation: text('ai_plain_explanation'),
    importedAt: timestamp('imported_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_recalls_agency_external').on(table.sourceAgency, table.externalId),
    index('idx_recalls_agency').on(table.sourceAgency),
    index('idx_recalls_category').on(table.category),
    index('idx_recalls_published_at').on(table.publishedAt),
    index('idx_recalls_recall_number').on(table.recallNumber),
    index('idx_recalls_manufacturer').on(table.manufacturer),
    index('idx_recalls_verification').on(table.verificationStatus),
  ],
);

export const recallProducts = pgTable(
  'recall_products',
  {
    id: serial('id').primaryKey(),
    recallId: integer('recall_id')
      .references(() => recalls.id, { onDelete: 'cascade' })
      .notNull(),
    productName: text('product_name').notNull(),
    brand: text('brand'),
    manufacturer: text('manufacturer'),
    affectedModels: text('affected_models'),
    modelNumber: text('model_number'),
    upc: text('upc'),
    gtin: text('gtin'),
    serialNumberRange: text('serial_number_range'),
    lotNumber: text('lot_number'),
    unitsAffected: text('units_affected'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_recall_products_recall_id').on(table.recallId),
    index('idx_recall_products_upc').on(table.upc),
    index('idx_recall_products_model').on(table.modelNumber),
    index('idx_recall_products_lot').on(table.lotNumber),
  ],
);

export const familyGroups = pgTable(
  'family_groups',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    inviteCode: text('invite_code').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_family_groups_owner').on(table.ownerId)],
);

export const familyMemberships = pgTable(
  'family_memberships',
  {
    id: serial('id').primaryKey(),
    familyGroupId: integer('family_group_id')
      .references(() => familyGroups.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    invitedEmail: text('invited_email').notNull(),
    memberRole: text('member_role').notNull().default('member'), // owner | member
    status: text('status').notNull().default('active'), // active | invited
    receiveAlerts: boolean('receive_alerts').notNull().default(true),
    canShareProducts: boolean('can_share_products').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_family_memberships_group').on(table.familyGroupId),
    index('idx_family_memberships_user').on(table.userId),
    uniqueIndex('uq_family_group_email').on(table.familyGroupId, table.invitedEmail),
  ],
);

export const savedProducts = pgTable(
  'saved_products',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    productName: text('product_name').notNull(),
    brand: text('brand'),
    manufacturer: text('manufacturer'),
    modelNumber: text('model_number'),
    upc: text('upc'),
    serialNumber: text('serial_number'),
    lotNumber: text('lot_number'),
    purchaseDate: text('purchase_date'),
    category: text('category').notNull(),
    monitoringEnabled: boolean('monitoring_enabled').notNull().default(true),
    familyGroupId: integer('family_group_id').references(() => familyGroups.id, {
      onDelete: 'set null',
    }),
    sharedWithFamily: boolean('shared_with_family').notNull().default(false),
    lastCheckedAt: timestamp('last_checked_at'),
    matchStatus: text('match_status').notNull().default('none'), // confirmed | possible | none
    matchedRecallCount: integer('matched_recall_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_saved_products_user').on(table.userId),
    index('idx_saved_products_family').on(table.familyGroupId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recallId: integer('recall_id').references(() => recalls.id, { onDelete: 'set null' }),
    savedProductId: integer('saved_product_id').references(() => savedProducts.id, {
      onDelete: 'set null',
    }),
    type: text('type').notNull(), // confirmed_product_recall | possible_product_match | recall_update | category_alert | family_alert
    dedupeKey: text('dedupe_key').notNull(),
    title: text('title').notNull(),
    productLabel: text('product_label').notNull(),
    agency: text('agency').notNull(),
    noticeDate: timestamp('notice_date').notNull(),
    matchExplanation: text('match_explanation').notNull(),
    officialUrl: text('official_url').notNull(),
    recommendedAction: text('recommended_action').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_notifications_user_dedupe').on(table.userId, table.dedupeKey),
    index('idx_notifications_user_read').on(table.userId, table.isRead),
  ],
);

export const notificationPreferences = pgTable('notification_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  inAppEnabled: boolean('in_app_enabled').notNull().default(true),
  emailEnabled: boolean('email_enabled').notNull().default(false),
  pushEnabled: boolean('push_enabled').notNull().default(false),
  watchedCategories: jsonb('watched_categories').$type<string[]>().notNull().default([]),
  includePossibleMatches: boolean('include_possible_matches').notNull().default(true),
  familyAlertsEnabled: boolean('family_alerts_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const businessAccounts = pgTable(
  'business_accounts',
  {
    id: serial('id').primaryKey(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    organizationName: text('organization_name').notNull(),
    industry: text('industry').notNull(),
    contactEmail: text('contact_email').notNull(),
    monitoredManufacturers: jsonb('monitored_manufacturers').$type<string[]>().notNull().default([]),
    monitoredSuppliers: jsonb('monitored_suppliers').$type<string[]>().notNull().default([]),
    monitoredCategories: jsonb('monitored_categories').$type<string[]>().notNull().default([]),
    subscriptionTier: text('subscription_tier').notNull().default('starter'), // starter | professional | enterprise
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_business_owner').on(table.ownerUserId)],
);

export const businessInventory = pgTable(
  'business_inventory',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businessAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    sku: text('sku').notNull(),
    productName: text('product_name').notNull(),
    brand: text('brand'),
    manufacturer: text('manufacturer'),
    supplier: text('supplier'),
    modelNumber: text('model_number'),
    upc: text('upc'),
    lotNumber: text('lot_number'),
    category: text('category').notNull(),
    quantityOnHand: integer('quantity_on_hand').notNull().default(0),
    warehouseLocation: text('warehouse_location'),
    matchStatus: text('match_status').notNull().default('none'), // confirmed | possible | none
    matchedRecallId: integer('matched_recall_id').references(() => recalls.id, {
      onDelete: 'set null',
    }),
    matchDetails: text('match_details'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_business_inventory_biz').on(table.businessId),
    index('idx_business_inventory_status').on(table.businessId, table.matchStatus),
  ],
);

export const ingestionLogs = pgTable(
  'ingestion_logs',
  {
    id: serial('id').primaryKey(),
    sourceCode: text('source_code').notNull(),
    triggeredBy: text('triggered_by').notNull(),
    status: text('status').notNull(), // running | success | partial | failed
    recordsFetched: integer('records_fetched').notNull().default(0),
    recordsInserted: integer('records_inserted').notNull().default(0),
    recordsUpdated: integer('records_updated').notNull().default(0),
    duplicatesSkipped: integer('duplicates_skipped').notNull().default(0),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('idx_ingestion_logs_source').on(table.sourceCode),
    index('idx_ingestion_logs_started').on(table.startedAt),
  ],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    details: jsonb('details'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_events_created').on(table.createdAt),
    index('idx_audit_events_actor').on(table.actorUserId),
  ],
);

export const recallsRelations = relations(recalls, ({ one, many }) => ({
  source: one(recallSources, {
    fields: [recalls.sourceId],
    references: [recallSources.id],
  }),
  products: many(recallProducts),
}));

export const recallProductsRelations = relations(recallProducts, ({ one }) => ({
  recall: one(recalls, {
    fields: [recallProducts.recallId],
    references: [recalls.id],
  }),
}));

export const usersRelations = relations(users, ({ many, one }) => ({
  savedProducts: many(savedProducts),
  notifications: many(notifications),
  preferences: one(notificationPreferences, {
    fields: [users.id],
    references: [notificationPreferences.userId],
  }),
  businessAccount: one(businessAccounts, {
    fields: [users.id],
    references: [businessAccounts.ownerUserId],
  }),
}));
