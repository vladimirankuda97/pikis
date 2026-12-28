-- A person's own saved workouts, shown only to them.
CREATE TABLE routines (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  exercises TEXT NOT NULL,
  PRIMARY KEY (user_id, name)
);
