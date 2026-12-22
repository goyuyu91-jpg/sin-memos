CREATE TABLE schedule_todo (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  start_time TEXT,
  end_time TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_schedule_todo_owner_day ON schedule_todo(owner_id, day, created_ts, id);

CREATE TABLE schedule_event (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_schedule_event_owner_day ON schedule_event(owner_id, day, start_time, id);
