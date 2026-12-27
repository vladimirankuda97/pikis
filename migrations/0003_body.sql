-- Weight and measurements that both people see. Replaces the private, encrypted weight, which was never used.
CREATE TABLE body (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kg REAL,
  waist REAL,
  hips REAL,
  PRIMARY KEY (user_id, date)
);
DROP TABLE weights;
DROP TABLE weight_vault;
DROP TABLE weight_share;
