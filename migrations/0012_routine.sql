-- Tasks can come back every few days, belong to a part of the day, and have an order.
-- every: days between, counted from the last time it was done. 0 is a one-time task.
ALTER TABLE tasks ADD COLUMN every INTEGER NOT NULL DEFAULT 1;
UPDATE tasks SET every = daily;
ALTER TABLE tasks ADD COLUMN part TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
-- A workout finished in the app ticks this one.
ALTER TABLE tasks ADD COLUMN gym INTEGER NOT NULL DEFAULT 0;
