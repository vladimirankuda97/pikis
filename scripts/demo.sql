-- Made-up data for trying the app on your own computer (npm run demo).
-- Create your own account first. This script is only ever run with --local.
INSERT OR IGNORE INTO users
  SELECT 'demo-partner', 2, 'Laura', 0 WHERE EXISTS (SELECT 1 FROM users WHERE slot = 1);
INSERT OR IGNORE INTO goals (user_id, steps, weight_mode) SELECT 'demo-partner', 10000, 'keep' WHERE EXISTS (SELECT 1 FROM users WHERE id = 'demo-partner');

WITH RECURSIVE days(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM days WHERE n < 80)
INSERT OR IGNORE INTO steps
  SELECT u.id, date('now', '-' || n || ' days'), 6000 + abs(random() % 4500) + (80 - n) * 15, 0 FROM days, users u;

WITH RECURSIVE weeks(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM weeks WHERE n < 10)
INSERT OR IGNORE INTO workouts
  SELECT 'demo-' || u.slot || '-' || n, u.id, date('now', '-' || (n * 7 - 5) || ' days'), 'Krūtinė ir pečiai',
    json_array(
      json_object('name', 'Spaudimas gulint', 'sets', json_array(
        json_object('kg', 60 + (10 - n) / 2 * 2.5, 'reps', 8, 'done', json('true')),
        json_object('kg', 60 + (10 - n) / 2 * 2.5, 'reps', 8, 'done', json('true')),
        json_object('kg', 60 + (10 - n) / 2 * 2.5, 'reps', 7, 'done', json('true')))),
      json_object('name', 'Spaudimas virš galvos', 'sets', json_array(
        json_object('kg', 30 + (10 - n) / 4 * 2.5, 'reps', 8, 'done', json('true')),
        json_object('kg', 30 + (10 - n) / 4 * 2.5, 'reps', 8, 'done', json('true'))))),
    1000 - n
  FROM weeks, users u;

WITH RECURSIVE weeks(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM weeks WHERE n < 11)
INSERT OR IGNORE INTO body (user_id, date, kg, waist, hips)
  SELECT u.id, date('now', '-' || (n * 7 + 1) || ' days'),
    round(CASE u.slot WHEN 1 THEN 82 ELSE 61 END + n * 0.3 + (random() % 5) / 10.0, 1),
    round(CASE u.slot WHEN 1 THEN 90 ELSE 72 END + n * 0.4, 1),
    round(CASE u.slot WHEN 1 THEN 101 ELSE 95 END + n * 0.2, 1)
  FROM weeks, users u;

INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) VALUES
  ('demo-1', 'Naujieji pas draugus', date('now', '+4 days'), NULL, '19:00', 'none', 'Atsinešti desertą', NULL, 0),
  ('demo-3', 'Slidės', date('now', '+9 days'), date('now', '+13 days'), NULL, 'none', '', NULL, 0);
INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) SELECT 'demo-4', 'Odontologas', date('now', '+1 day'), NULL, '09:15', 'none', '', id, 0 FROM users WHERE slot = 1;
INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) SELECT 'demo-2', 'Joga', date('now', '+1 day'), NULL, '18:30', 'week', '', id, 0 FROM users WHERE slot = 2;
INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) VALUES ('demo-5', 'Mamos gimtadienis', date('now', '+2 days'), NULL, NULL, 'year', '', NULL, 0), ('demo-6', 'Vakarienė', date('now', '+2 days'), NULL, '19:00', 'none', '', NULL, 0);
INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) SELECT 'demo-7', 'Lauros gimtadienis', date('now', '-7 days'), NULL, NULL, 'year', '', id, 0 FROM users WHERE slot = 2;
INSERT OR IGNORE INTO events (id, title, date, end_date, time, repeat, note, owner, created_at) SELECT 'demo-8', 'Sauliaus gimtadienis', date('now', '+1 day'), NULL, NULL, 'year', '', id, 0 FROM users WHERE slot = 2;
INSERT OR IGNORE INTO events (id, title, date, repeat, note, created_at, kind) VALUES ('demo-9', 'Koncertas', date('now', '+3 days'), 'none', '', 0, 'fun');
INSERT OR IGNORE INTO events (id, title, date, end_date, repeat, note, owner, created_at, kind) SELECT 'demo-10', 'Mokymai', date('now', '+2 days'), date('now', '+3 days'), 'none', '', id, 0, 'work' FROM users WHERE slot = 1;
UPDATE events SET kind = 'birthday' WHERE title LIKE '%gimtadien%';
INSERT OR IGNORE INTO receipts VALUES
  ('demo-r1', date('now', '-1 day'), 'Maxima', '[{"name":"Vištienos filė","category":"meat","cents":899},{"name":"Pienas","category":"dairy","cents":159},{"name":"Bananai","category":"veg","cents":142},{"name":"Šokoladas","category":"sweets","cents":249},{"name":"Skalbimo milteliai","category":"home","cents":1099}]', 1),
  ('demo-r2', date('now', '-4 days'), 'Lidl', '[{"name":"Lašiša","category":"meat","cents":1299},{"name":"Vištienos filė","category":"meat","cents":849},{"name":"Pomidorai","category":"veg","cents":329},{"name":"Ruginė duona","category":"bread","cents":189},{"name":"Kačių maistas","category":"pet","cents":765}]', 2),
  ('demo-r3', date('now', '-6 days'), 'Jurgis ir Drakonas', '[{"name":"Picos","category":"out","cents":3180}]', 3);
INSERT OR IGNORE INTO profiles SELECT id, 168, 1998, 'f' FROM users WHERE slot = 2;
WITH RECURSIVE d(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM d WHERE n < 25)
INSERT OR IGNORE INTO meals (id, user_id, date, name, kcal, created_at, protein, carbs, fat, fiber)
  SELECT 'demo-m' || u.slot || n || m.k, u.id, date('now', '-' || n || ' days'), m.name, m.kcal + abs(random() % 90), n * 10 + m.k, m.p, m.c, m.f, m.s FROM d, users u,
    (SELECT 1 AS k, 'Avižinė košė su uogomis' AS name, 380 AS kcal, 12 AS p, 62 AS c, 9 AS f, 8 AS s UNION ALL SELECT 2, 'Vištiena su ryžiais', 640, 48, 72, 17, 3 UNION ALL SELECT 3, 'Salotos su feta', 420, 15, 14, 34, 5) m;
