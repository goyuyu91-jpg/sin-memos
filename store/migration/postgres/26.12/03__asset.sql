CREATE TABLE asset_account (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'bank', 'invest', 'property', 'other')),
  notes TEXT NOT NULL DEFAULT '',
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_asset_account_owner ON asset_account(owner_id, created_ts, id);

CREATE TABLE asset_snapshot (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  snap_date TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW()),
  UNIQUE (owner_id, account_id, snap_date)
);

CREATE INDEX idx_asset_snapshot_owner_account ON asset_snapshot(owner_id, account_id, snap_date, id);
