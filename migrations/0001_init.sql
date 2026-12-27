-- The app is for exactly two people: slot can only be 1 or 2.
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

-- One-time codes. user_id is set when the code adds a device to an existing account.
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

-- exercises: JSON [{ name, sets: [{ kg, reps, done }] }]
CREATE TABLE workouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  exercises TEXT NOT NULL,
  finished_at INTEGER
);
CREATE INDEX workouts_user_date ON workouts (user_id, date);
CREATE UNIQUE INDEX one_active_workout ON workouts (user_id) WHERE finished_at IS NULL;

-- Weight is encrypted on the phone. The server never sees the passphrase or a number.
CREATE TABLE weight_vault (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  check_iv TEXT NOT NULL,
  check_data TEXT NOT NULL
);

CREATE TABLE weights (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  iv TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);

-- Only exists while its owner chooses to share the trend (never the weight itself).
CREATE TABLE weight_share (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  delta_kg REAL,
  updated_at INTEGER NOT NULL
);
