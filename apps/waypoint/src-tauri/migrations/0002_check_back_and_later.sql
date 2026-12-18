-- Waypoint 2.1: a check-back time on waiting items, and the Later list.
-- Never edit this file once shipped; add 0003_... instead.

-- When to look at a waiting item again. NULL means no reminder.
ALTER TABLE items ADD COLUMN check_at TEXT;

-- An open item parked below Up next. A separate flag rather than a new status
-- value, because SQLite cannot change the status CHECK without rebuilding the table.
ALTER TABLE items ADD COLUMN later INTEGER NOT NULL DEFAULT 0 CHECK (later IN (0, 1));
