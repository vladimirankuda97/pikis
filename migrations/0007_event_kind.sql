-- What an event is about, which decides its icon: birthday, fun, work, or nothing in particular.
ALTER TABLE events ADD COLUMN kind TEXT NOT NULL DEFAULT '';
UPDATE events SET kind = 'birthday' WHERE title LIKE '%gimtadien%';
