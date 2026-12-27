-- One key per person. It can only add that person's steps, never read anything.
CREATE TABLE sync_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_at INTEGER
);
