-- A task moved to another day isn't shown before it.
ALTER TABLE tasks ADD COLUMN not_before TEXT;
