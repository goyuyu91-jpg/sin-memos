CREATE TABLE sin_preference (
  owner_id INT NOT NULL,
  pref_key VARCHAR(100) NOT NULL,
  pref_value TEXT NOT NULL,
  updated_ts BIGINT NOT NULL DEFAULT (UNIX_TIMESTAMP()),
  PRIMARY KEY (owner_id, pref_key)
);
