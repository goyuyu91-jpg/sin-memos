CREATE TABLE fitness_workout (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  workout_date TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  group_title TEXT NOT NULL,
  exercise_title TEXT NOT NULL,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_fitness_workout_owner_date ON fitness_workout(owner_id, workout_date, created_ts, id);

CREATE TABLE fitness_workout_set (
  workout_id TEXT NOT NULL,
  set_number INTEGER NOT NULL,
  weight_grams BIGINT NOT NULL CHECK (weight_grams >= 0),
  reps INTEGER CHECK (reps > 0),
  PRIMARY KEY (workout_id, set_number)
);
