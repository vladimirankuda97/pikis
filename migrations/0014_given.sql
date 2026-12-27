-- Who asked for this task, when it wasn't its owner.
ALTER TABLE tasks ADD COLUMN from_user TEXT REFERENCES users(id) ON DELETE SET NULL;
