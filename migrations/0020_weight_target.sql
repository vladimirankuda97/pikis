-- A weight to reach by a date. Both empty means no target: the gentle pace applies.
ALTER TABLE goals ADD COLUMN target_kg REAL;
ALTER TABLE goals ADD COLUMN target_date TEXT;
