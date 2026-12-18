-- Waypoint checklist schema. A fresh database (checklist.db): the old
-- instrument database, waypoint.db, is left untouched beside it.
-- Never edit this file once shipped; add 0002_... instead.

CREATE TABLE items (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
  notes        TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting', 'done')),
  -- What the item is blocked on, while status = 'waiting'.
  waiting_on   TEXT NOT NULL DEFAULT '',
  -- "Where I left off", written when you switch away from the item.
  left_off     TEXT NOT NULL DEFAULT '',
  position     INTEGER NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX items_status_position ON items (status, position);

CREATE TABLE sub_items (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
  done       INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position   INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX sub_items_item ON sub_items (item_id, position);

-- Time on an item. The open row (ended_at IS NULL) is the Now item.
-- Elapsed time is always derived from these timestamps, never counted.
CREATE TABLE work_sessions (
  id            TEXT PRIMARY KEY,
  item_id       TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  started_at    TEXT NOT NULL,
  ended_at      TEXT,
  -- Optional timebox: when the current block is over.
  block_ends_at TEXT
);

CREATE INDEX work_sessions_item ON work_sessions (item_id);

-- At most one running session: one Now item.
CREATE UNIQUE INDEX work_sessions_one_running ON work_sessions ((ended_at IS NULL))
  WHERE ended_at IS NULL;

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
