-- RoomFit Lab (住好房) Cloudflare D1 Schema v1
-- Region: APAC | Database: roomfit-lab-db

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- Reserved for Email OTP login (automatically activated once RESEND_API_KEY or BREVO_API_KEY secret is set)
CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login',
  code_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_email_otps_email_created ON email_otps(email, created_at DESC);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  district_id TEXT NOT NULL DEFAULT 'pudong',
  work_hub_id TEXT NOT NULL DEFAULT 'lujiazui',
  metro_meters INTEGER NOT NULL DEFAULT 800,
  commercial_pref TEXT NOT NULL DEFAULT 'basic',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS saved_rooms (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  community_tag TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 1,
  district_id TEXT NOT NULL DEFAULT 'pudong',
  preset_id TEXT NOT NULL DEFAULT 'custom',
  is_loft INTEGER NOT NULL DEFAULT 0,
  area_sqm REAL NOT NULL DEFAULT 20,
  has_ensuite INTEGER NOT NULL DEFAULT 1,
  wet_dry_separated INTEGER NOT NULL DEFAULT 0,
  stove_type TEXT NOT NULL DEFAULT 'induction',
  monthly_rent INTEGER NOT NULL DEFAULT 0,
  roomfit_score INTEGER NOT NULL DEFAULT 0,
  viewing_done INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 6,
  room_json TEXT NOT NULL,
  share_slug TEXT UNIQUE,
  share_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_saved_rooms_user_active
  ON saved_rooms(user_id, deleted_at, is_favorite DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_saved_rooms_share_slug
  ON saved_rooms(share_slug)
  WHERE share_slug IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_saved_rooms_district
  ON saved_rooms(user_id, district_id)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS rent_snapshots (
  snapshot_date TEXT PRIMARY KEY,
  updated_at TEXT NOT NULL,
  dataset_json TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS room_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  event_type TEXT NOT NULL,
  district_id TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_room_events_type_time
  ON room_events(event_type, created_at DESC);
