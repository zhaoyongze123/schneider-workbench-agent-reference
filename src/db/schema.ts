import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const campuses = sqliteTable('campuses', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  gridRegion: text('grid_region').notNull(),
  timezone: text('timezone').notNull(),
});

export const buildings = sqliteTable(
  'buildings',
  {
    id: text('id').primaryKey(),
    campusId: text('campus_id')
      .notNull()
      .references(() => campuses.id),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    aliasesJson: text('aliases_json').notNull(),
    floorAreaSqm: real('floor_area_sqm').notNull(),
    usageType: text('usage_type').notNull(),
    status: text('status').notNull().default('active'),
  },
  (t) => [index('idx_buildings_campus').on(t.campusId)],
);

export const meters = sqliteTable(
  'meters',
  {
    id: text('id').primaryKey(),
    buildingId: text('building_id')
      .notNull()
      .references(() => buildings.id),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    energyType: text('energy_type', { enum: ['electricity', 'water', 'gas'] }).notNull(),
    unit: text('unit').notNull(),
    subSystem: text('sub_system', { enum: ['hvac', 'lighting', 'plug', 'main'] }).notNull(),
  },
  (t) => [index('idx_meters_building_type').on(t.buildingId, t.energyType)],
);

export const energyReadings = sqliteTable(
  'energy_readings',
  {
    id: text('id').primaryKey(),
    meterId: text('meter_id')
      .notNull()
      .references(() => meters.id),
    buildingId: text('building_id')
      .notNull()
      .references(() => buildings.id),
    energyType: text('energy_type', { enum: ['electricity', 'water', 'gas'] }).notNull(),
    readingDate: text('reading_date').notNull(),
    value: real('value').notNull(),
    peakKw: real('peak_kw'),
    unit: text('unit').notNull(),
  },
  (t) => [
    index('idx_readings_building_type_date').on(t.buildingId, t.energyType, t.readingDate),
    uniqueIndex('uq_readings_meter_date').on(t.meterId, t.readingDate),
  ],
);

export const equipmentEvents = sqliteTable(
  'equipment_events',
  {
    id: text('id').primaryKey(),
    buildingId: text('building_id')
      .notNull()
      .references(() => buildings.id),
    equipmentCode: text('equipment_code').notNull(),
    equipmentName: text('equipment_name').notNull(),
    systemType: text('system_type').notNull(),
    eventType: text('event_type', {
      enum: ['fault', 'maintenance', 'overtime', 'setpoint_change'],
    }).notNull(),
    severity: text('severity', { enum: ['low', 'medium', 'high', 'critical'] }).notNull(),
    startedAt: text('started_at').notNull(),
    endedAt: text('ended_at'),
    summary: text('summary').notNull(),
  },
  (t) => [index('idx_events_building_time').on(t.buildingId, t.startedAt)],
);

export const weatherDaily = sqliteTable(
  'weather_daily',
  {
    id: text('id').primaryKey(),
    campusId: text('campus_id')
      .notNull()
      .references(() => campuses.id),
    date: text('date').notNull(),
    avgTempC: real('avg_temp_c').notNull(),
    maxTempC: real('max_temp_c').notNull(),
    coolingDegreeDays: real('cooling_degree_days').notNull(),
    condition: text('condition').notNull(),
  },
  (t) => [uniqueIndex('uq_weather_campus_date').on(t.campusId, t.date)],
);

export const carbonFactors = sqliteTable(
  'carbon_factors',
  {
    id: text('id').primaryKey(),
    energyType: text('energy_type', { enum: ['electricity', 'water', 'gas'] }).notNull(),
    region: text('region').notNull(),
    factorKgCo2ePerUnit: real('factor_kg_co2e_per_unit').notNull(),
    unit: text('unit').notNull(),
    scope: text('scope', { enum: ['scope1', 'scope2'] }).notNull(),
    sourceName: text('source_name').notNull(),
    effectiveYear: integer('effective_year').notNull(),
    version: text('version').notNull(),
  },
  (t) => [uniqueIndex('uq_carbon_factor_type_region').on(t.energyType, t.region)],
);

export const knowledgeDocs = sqliteTable('knowledge_docs', {
  id: text('id').primaryKey(),
  docCode: text('doc_code').notNull().unique(),
  title: text('title').notNull(),
  category: text('category', {
    enum: ['ems_policy', 'hvac_manual', 'meter_spec', 'carbon_standard'],
  }).notNull(),
  campusId: text('campus_id'),
  buildingId: text('building_id'),
  version: text('version').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const knowledgeChunks = sqliteTable(
  'knowledge_chunks',
  {
    id: text('id').primaryKey(),
    docId: text('doc_id')
      .notNull()
      .references(() => knowledgeDocs.id),
    chunkIndex: integer('chunk_index').notNull(),
    sectionTitle: text('section_title').notNull(),
    content: text('content').notNull(),
    keywords: text('keywords').notNull(),
  },
  (t) => [index('idx_chunks_doc').on(t.docId, t.chunkIndex)],
);

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  workbenchUserId: text('workbench_user_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role', {
    enum: ['campus_admin', 'energy_engineer', 'building_manager', 'viewer'],
  }).notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
});

export const userBuildingGrants = sqliteTable(
  'user_building_grants',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    buildingId: text('building_id')
      .notNull()
      .references(() => buildings.id),
    permission: text('permission', { enum: ['read', 'manage'] }).notNull(),
  },
  (t) => [uniqueIndex('uq_user_building_grant').on(t.userId, t.buildingId)],
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actorWorkbenchId: text('actor_workbench_id').notNull(),
    actorUserId: text('actor_user_id'),
    actionId: text('action_id').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    decision: text('decision', { enum: ['allow', 'deny'] }).notNull(),
    reason: text('reason').notNull(),
    latencyMs: integer('latency_ms').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_audit_actor_time').on(t.actorWorkbenchId, t.createdAt)],
);
