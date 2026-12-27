-- Made-up data for trying the app on your own computer (npm run demo).
-- Create your own account first. This script is only ever run with --local.
INSERT OR IGNORE INTO users
  SELECT 'demo-partner', 2, 'Laura', 0 WHERE EXISTS (SELECT 1 FROM users WHERE slot = 1);
INSERT OR IGNORE INTO goals (user_id, steps) SELECT 'demo-partner', 10000 WHERE EXISTS (SELECT 1 FROM users WHERE id = 'demo-partner');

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
