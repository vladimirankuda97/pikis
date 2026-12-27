-- Something one person achieved, and how the other one celebrated it. Weight is never a reason.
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
-- Phones that want notifications.
CREATE TABLE push_phones (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
-- Proves to Apple and Google that notifications come from this app. The app makes it by itself, once.
CREATE TABLE push_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public TEXT NOT NULL,
  private TEXT NOT NULL
);
