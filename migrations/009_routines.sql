-- Workout routines (Push / Pull / Legs / Extras) and the exercises that go with them (dash/src/routines.ts).
-- Run ONCE on the remote database, BEFORE deploying the dashboard:
--   npx wrangler d1 execute ryuk --remote --file=migrations/009_routines.sql
-- Nothing is deleted or renamed: exercises you already have keep their names and history and only gain a routine
-- tag and a place in that routine's order. The ALTER fails harmlessly ("duplicate column") if run a second time;
-- run the rest again with --command if that ever happens.

ALTER TABLE exercises ADD COLUMN routine TEXT;    -- push | pull | legs | extras (NULL = not in a routine)

INSERT OR IGNORE INTO exercises (name, muscle_group, equipment, routine, position) VALUES
  ('Jump Rope', 'full_body', 'other', 'push', 100),
  ('Incline Dumbbell Press', 'chest', 'dumbbell', 'push', 101),
  ('Flat Barbell Bench Press', 'chest', 'barbell', 'push', 102),
  ('Cable Flyes', 'chest', 'cable', 'push', 103),
  ('Machine Chest Fly', 'chest', 'machine', 'push', 104),
  ('Tricep Dips', 'arms', 'bodyweight', 'push', 105),
  ('Close-grip Bench Press', 'arms', 'barbell', 'push', 106),
  ('Overhead Cable Tricep Extension', 'arms', 'cable', 'push', 107),
  ('Skull Crushers', 'arms', 'barbell', 'push', 108),
  ('Tricep Pushdowns', 'arms', 'cable', 'push', 109),
  ('V-grip Lat Pulldowns', 'back', 'cable', 'pull', 201),
  ('Wide-grip Lat Pulldowns', 'back', 'cable', 'pull', 202),
  ('Machine Rows', 'back', 'machine', 'pull', 204),
  ('Cable Curls', 'arms', 'cable', 'pull', 206),
  ('Incline Dumbbell Curls', 'arms', 'dumbbell', 'pull', 207),
  ('Cable Hammer Curls', 'arms', 'cable', 'pull', 208),
  ('Single-arm Rear Delt Fly', 'shoulders', 'cable', 'pull', 209),
  ('Pendulum Squats', 'legs', 'machine', 'legs', 303),
  ('Kettlebell Deficit Deadlifts', 'back', 'kettlebell', 'extras', 400),
  ('Kettlebell Swings', 'full_body', 'kettlebell', 'extras', 401),
  ('Kettlebell Clean and Press', 'full_body', 'kettlebell', 'extras', 402),
  ('Tibialis Raises', 'legs', 'bodyweight', 'extras', 403),
  ('Wrist Curls', 'arms', 'dumbbell', 'extras', 404),
  ('Reverse Wrist Curls', 'arms', 'dumbbell', 'extras', 405),
  ('Push-ups', 'chest', 'bodyweight', 'extras', 406),
  ('Pistol Squats', 'legs', 'bodyweight', 'extras', 407);

UPDATE exercises SET routine = 'push', position = 100 WHERE name = 'Jump Rope' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 101 WHERE name = 'Incline Dumbbell Press' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 102 WHERE name = 'Flat Barbell Bench Press' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 103 WHERE name = 'Cable Flyes' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 104 WHERE name = 'Machine Chest Fly' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 105 WHERE name = 'Tricep Dips' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 106 WHERE name = 'Close-grip Bench Press' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 107 WHERE name = 'Overhead Cable Tricep Extension' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 108 WHERE name = 'Skull Crushers' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 109 WHERE name = 'Tricep Pushdowns' COLLATE NOCASE;
UPDATE exercises SET routine = 'push', position = 110 WHERE name = 'Cable lateral raise' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 200 WHERE name = 'Pull-up' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 201 WHERE name = 'V-grip Lat Pulldowns' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 202 WHERE name = 'Wide-grip Lat Pulldowns' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 203 WHERE name = 'Barbell row' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 204 WHERE name = 'Machine Rows' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 205 WHERE name = 'Straight-arm pulldown' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 206 WHERE name = 'Cable Curls' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 207 WHERE name = 'Incline Dumbbell Curls' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 208 WHERE name = 'Cable Hammer Curls' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 209 WHERE name = 'Single-arm Rear Delt Fly' COLLATE NOCASE;
UPDATE exercises SET routine = 'pull', position = 210 WHERE name = 'Face pull' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 300 WHERE name = 'Barbell squat' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 301 WHERE name = 'Walking lunge' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 302 WHERE name = 'Bulgarian split squat' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 303 WHERE name = 'Pendulum Squats' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 304 WHERE name = 'Romanian deadlift' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 305 WHERE name = 'Leg extension' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 306 WHERE name = 'Lying leg curl' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 307 WHERE name = 'Standing calf raise' COLLATE NOCASE;
UPDATE exercises SET routine = 'legs', position = 308 WHERE name = 'Front raise' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 400 WHERE name = 'Kettlebell Deficit Deadlifts' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 401 WHERE name = 'Kettlebell Swings' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 402 WHERE name = 'Kettlebell Clean and Press' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 403 WHERE name = 'Tibialis Raises' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 404 WHERE name = 'Wrist Curls' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 405 WHERE name = 'Reverse Wrist Curls' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 406 WHERE name = 'Push-ups' COLLATE NOCASE;
UPDATE exercises SET routine = 'extras', position = 407 WHERE name = 'Pistol Squats' COLLATE NOCASE;
