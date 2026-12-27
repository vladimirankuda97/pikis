-- Grams, estimated by Claude together with the calories. Empty when someone typed only calories.
ALTER TABLE meals ADD COLUMN protein INTEGER;
ALTER TABLE meals ADD COLUMN carbs INTEGER;
ALTER TABLE meals ADD COLUMN fat INTEGER;
ALTER TABLE meals ADD COLUMN fiber INTEGER;
