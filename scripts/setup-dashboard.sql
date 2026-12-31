CREATE TABLE users (
  id TEXT PRIMARY KEY,
  slot INTEGER NOT NULL UNIQUE CHECK (slot IN (1, 2)),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE credentials (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE codes (
  hash TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE used_challenges (
  challenge TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE goals (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  steps INTEGER NOT NULL DEFAULT 8000,
  workouts INTEGER NOT NULL DEFAULT 3,
  weight_mode TEXT NOT NULL DEFAULT 'none' CHECK (weight_mode IN ('lose', 'keep', 'none')),
  paused INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE shared_goal (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  weekly_steps INTEGER NOT NULL
);
INSERT INTO shared_goal (id, weekly_steps) VALUES (1, 100000);
CREATE TABLE steps (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, date)
);
CREATE TABLE workouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  exercises TEXT NOT NULL,
  finished_at INTEGER,
  minutes INTEGER,
  intensity TEXT,
  started_at INTEGER
);
CREATE INDEX workouts_user_date ON workouts (user_id, date);
CREATE UNIQUE INDEX one_active_workout ON workouts (user_id) WHERE finished_at IS NULL;
CREATE TABLE body (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kg REAL,
  waist REAL,
  hips REAL,
  phone_kg REAL,
  PRIMARY KEY (user_id, date)
);
CREATE TABLE sync_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_at INTEGER
);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  daily INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  every INTEGER NOT NULL DEFAULT 1,
  part TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  gym INTEGER NOT NULL DEFAULT 0,
  not_before TEXT,
  from_user TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX tasks_user ON tasks (user_id);
CREATE TABLE task_done (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (task_id, date)
);
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  end_date TEXT,
  time TEXT,
  repeat TEXT NOT NULL CHECK (repeat IN ('none', 'week', 'month', 'year')),
  note TEXT NOT NULL,
  owner TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT ''
);
CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  shop TEXT NOT NULL,
  items TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX receipts_date ON receipts (date);
ALTER TABLE shared_goal ADD COLUMN food_budget INTEGER NOT NULL DEFAULT 50000;
ALTER TABLE goals ADD COLUMN target_kg REAL;
ALTER TABLE goals ADD COLUMN target_date TEXT;
ALTER TABLE tasks ADD COLUMN minutes INTEGER;
CREATE TABLE ai_use (
  date TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  height INTEGER NOT NULL,
  born INTEGER NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('m', 'f'))
);
CREATE TABLE meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  kcal INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  protein INTEGER,
  carbs INTEGER,
  fat INTEGER,
  fiber INTEGER,
  grams INTEGER,
  slot TEXT NOT NULL DEFAULT 'snack'
);
CREATE INDEX meals_user_date ON meals (user_id, date);
CREATE TABLE wins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('steps', 'gym', 'lift')),
  date TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  cheer TEXT,
  thanks TEXT,
  UNIQUE (user_id, kind, date)
);
CREATE TABLE push_phones (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE push_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public TEXT NOT NULL,
  private TEXT NOT NULL
);
CREATE TABLE shopping (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  bought_at INTEGER
);
CREATE TABLE routines (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  exercises TEXT NOT NULL,
  PRIMARY KEY (user_id, name)
);
CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);
INSERT INTO d1_migrations (name) VALUES ('0001_init.sql'), ('0002_sync.sql'), ('0003_body.sql'), ('0004_phone_weight.sql'), ('0005_tasks.sql'), ('0006_events.sql'), ('0007_event_kind.sql'), ('0008_food_budget.sql'), ('0009_calories.sql'), ('0010_wins.sql'), ('0011_macros.sql'), ('0012_routine.sql'), ('0013_later.sql'), ('0014_given.sql'), ('0015_shopping.sql'), ('0016_grams.sql'), ('0017_routines.sql'), ('0018_meal_slots.sql'), ('0019_effort.sql'), ('0020_weight_target.sql'), ('0021_task_minutes.sql');
