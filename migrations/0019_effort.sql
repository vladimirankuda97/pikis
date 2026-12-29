-- How long and how hard a workout was, for the calories it burned. Empty means the old guess: 45 minutes, moderate.
ALTER TABLE workouts ADD COLUMN minutes INTEGER;
ALTER TABLE workouts ADD COLUMN intensity TEXT;
ALTER TABLE workouts ADD COLUMN started_at INTEGER;
