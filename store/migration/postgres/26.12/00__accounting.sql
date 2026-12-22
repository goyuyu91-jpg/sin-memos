CREATE TABLE accounting_category (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  seed_key TEXT,
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_accounting_category_owner ON accounting_category(owner_id, direction, created_ts, id);

CREATE TABLE accounting_entry (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  entry_date TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  category_id TEXT NOT NULL,
  category_title TEXT NOT NULL,
  account_title TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_ts BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())
);

CREATE INDEX idx_accounting_entry_owner_date ON accounting_entry(owner_id, entry_date, created_ts, id);
