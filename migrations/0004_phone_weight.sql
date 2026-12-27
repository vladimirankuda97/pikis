-- The last weight a phone sent for the day, so that sending it again doesn't undo a correction made by hand.
ALTER TABLE body ADD COLUMN phone_kg REAL;
