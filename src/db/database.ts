import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as schema from './schema.js';

export interface DatabaseContext {
  sqlite: Database.Database;
  db: BetterSQLite3Database<typeof schema>;
  close: () => void;
}

const DDL = `
CREATE TABLE IF NOT EXISTS campuses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  grid_region TEXT NOT NULL,
  timezone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL REFERENCES campuses(id),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL,
  floor_area_sqm REAL NOT NULL,
  usage_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);
CREATE INDEX IF NOT EXISTS idx_buildings_campus ON buildings(campus_id);

CREATE TABLE IF NOT EXISTS meters (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  energy_type TEXT NOT NULL,
  unit TEXT NOT NULL,
  sub_system TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meters_building_type ON meters(building_id, energy_type);

CREATE TABLE IF NOT EXISTS energy_readings (
  id TEXT PRIMARY KEY,
  meter_id TEXT NOT NULL REFERENCES meters(id),
  building_id TEXT NOT NULL REFERENCES buildings(id),
  energy_type TEXT NOT NULL,
  reading_date TEXT NOT NULL,
  value REAL NOT NULL,
  peak_kw REAL,
  unit TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_readings_building_type_date ON energy_readings(building_id, energy_type, reading_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_readings_meter_date ON energy_readings(meter_id, reading_date);

CREATE TABLE IF NOT EXISTS equipment_events (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id),
  equipment_code TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  system_type TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  summary TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_building_time ON equipment_events(building_id, started_at);

CREATE TABLE IF NOT EXISTS weather_daily (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL REFERENCES campuses(id),
  date TEXT NOT NULL,
  avg_temp_c REAL NOT NULL,
  max_temp_c REAL NOT NULL,
  cooling_degree_days REAL NOT NULL,
  condition TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_weather_campus_date ON weather_daily(campus_id, date);

CREATE TABLE IF NOT EXISTS carbon_factors (
  id TEXT PRIMARY KEY,
  energy_type TEXT NOT NULL,
  region TEXT NOT NULL,
  factor_kg_co2e_per_unit REAL NOT NULL,
  unit TEXT NOT NULL,
  scope TEXT NOT NULL,
  source_name TEXT NOT NULL,
  effective_year INTEGER NOT NULL,
  version TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_carbon_factor_type_region ON carbon_factors(energy_type, region);

CREATE TABLE IF NOT EXISTS knowledge_docs (
  id TEXT PRIMARY KEY,
  doc_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  campus_id TEXT,
  building_id TEXT,
  version TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES knowledge_docs(id),
  chunk_index INTEGER NOT NULL,
  section_title TEXT NOT NULL,
  content TEXT NOT NULL,
  keywords TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON knowledge_chunks(doc_id, chunk_index);

CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_chunks_fts USING fts5(
  chunk_id UNINDEXED,
  doc_id UNINDEXED,
  section_title,
  content,
  keywords
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  workbench_user_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS user_building_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  building_id TEXT NOT NULL REFERENCES buildings(id),
  permission TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_building_grant ON user_building_grants(user_id, building_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_workbench_id TEXT NOT NULL,
  actor_user_id TEXT,
  action_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  latency_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_actor_time ON audit_logs(actor_workbench_id, created_at);
`;

export function createDatabase(dbPath = ':memory:'): DatabaseContext {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  if (dbPath !== ':memory:') {
    sqlite.pragma('journal_mode = WAL');
  }
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(DDL);
  const db = drizzle(sqlite, { schema });
  return {
    sqlite,
    db,
    close: () => sqlite.close(),
  };
}
