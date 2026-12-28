-- One shopping list for both.
CREATE TABLE shopping (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  bought_at INTEGER
);
