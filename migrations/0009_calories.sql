-- What the daily burn is estimated from, together with weight, steps and workouts.
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  height INTEGER NOT NULL,
  born INTEGER NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('m', 'f'))
);
CREATE TABLE meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  kcal INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX meals_user_date ON meals (user_id, date);
