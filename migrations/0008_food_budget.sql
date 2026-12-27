-- Shared food spending. Items are stored as JSON: [{"name", "category", "cents"}]. Photos are never stored.
CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  shop TEXT NOT NULL,
  items TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX receipts_date ON receipts (date);
ALTER TABLE shared_goal ADD COLUMN food_budget INTEGER NOT NULL DEFAULT 50000;
-- How many times a day Claude was asked, so that costs can't run away.
CREATE TABLE ai_use (
  date TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);
