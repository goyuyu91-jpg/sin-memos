CREATE TABLE fitness_meal (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  title TEXT NOT NULL,
  kcal INTEGER CHECK (kcal >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_fitness_meal_owner_date ON fitness_meal(owner_id, meal_date, created_ts, id);
