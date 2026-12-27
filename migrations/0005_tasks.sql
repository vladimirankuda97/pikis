-- Each person's own checklist on Šiandien. A task that isn't daily stays until it's done.
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  daily INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX tasks_user ON tasks (user_id);
CREATE TABLE task_done (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (task_id, date)
);
