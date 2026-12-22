CREATE TABLE sin_preference (
  owner_id INTEGER NOT NULL,
  pref_key TEXT NOT NULL,
  pref_value TEXT NOT NULL DEFAULT '',
  updated_ts BIGINT NOT NULL DEFAULT (strftime('%s', 'now')),
  PRIMARY KEY (owner_id, pref_key)
);
