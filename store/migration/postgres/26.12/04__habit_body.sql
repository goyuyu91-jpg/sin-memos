CREATE TABLE habit (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_habit_owner ON habit(owner_id, created_ts, id);

CREATE TABLE habit_log (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  habit_id TEXT NOT NULL,
  log_date TEXT NOT NULL,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW()),
  UNIQUE (owner_id, habit_id, log_date)
);

CREATE INDEX idx_habit_log_owner ON habit_log(owner_id, habit_id, log_date);

CREATE TABLE body_metric (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  metric_date TEXT NOT NULL,
  weight_grams INTEGER,
  body_fat_x10 INTEGER,
  sleep_minutes INTEGER,
  steps INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW()),
  UNIQUE (owner_id, metric_date)
);

CREATE INDEX idx_body_metric_owner ON body_metric(owner_id, metric_date);
