-- Breakfast, lunch, dinner or a snack. Earlier meals get one from the time they were written down (Lithuanian winter time).
ALTER TABLE meals ADD COLUMN slot TEXT NOT NULL DEFAULT 'snack';
UPDATE meals SET slot = CASE
  WHEN CAST(strftime('%H', created_at / 1000, 'unixepoch', '+2 hours') AS INTEGER) < 12 THEN 'breakfast'
  WHEN CAST(strftime('%H', created_at / 1000, 'unixepoch', '+2 hours') AS INTEGER) < 17 THEN 'lunch'
  ELSE 'dinner' END;
