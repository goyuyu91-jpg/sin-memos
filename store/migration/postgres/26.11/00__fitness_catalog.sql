CREATE TABLE fitness_group (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  seed_key TEXT,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW()),
  UNIQUE(owner_id, title),
  UNIQUE(owner_id, seed_key)
);

CREATE INDEX idx_fitness_group_owner ON fitness_group(owner_id, created_ts);

CREATE TABLE fitness_exercise (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  group_id TEXT NOT NULL,
  title TEXT NOT NULL,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW()),
  UNIQUE(owner_id, group_id, title)
);

CREATE INDEX idx_fitness_exercise_owner_group ON fitness_exercise(owner_id, group_id, created_ts);
