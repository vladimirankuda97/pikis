-- The shared calendar. Both people see and change everything. No owner means it's for both.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  end_date TEXT,
  time TEXT,
  repeat TEXT NOT NULL CHECK (repeat IN ('none', 'week', 'month', 'year')),
  note TEXT NOT NULL,
  owner TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
