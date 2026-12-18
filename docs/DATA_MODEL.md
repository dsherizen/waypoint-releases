# Data model

The database is `checklist.db` (SQLite, through the official Tauri SQL plugin). The schema lives in
`apps/waypoint/src-tauri/migrations/`. Never edit a migration that has shipped; add the next number.

| Table | Columns | Notes |
|---|---|---|
| `items` | `id`, `title`, `notes`, `status` (`open`/`waiting`/`done`), `waiting_on`, `left_off`, `check_at`, `later` (0/1), `position`, `created_at`, `updated_at`, `completed_at` | `position` orders Up next, Later, and Waiting. Each list reuses its own positions when reordered. `check_at` is a waiting item's check-back time, or NULL. `later` marks an open item parked in Later. |
| `sub_items` | `id`, `item_id` → items, `title`, `done` (0/1), `position`, `created_at` | One level deep. |
| `work_sessions` | `id`, `item_id` → items, `started_at`, `ended_at`, `block_ends_at` | The row with `ended_at IS NULL` is Now. A unique partial index allows only one such row. |
| `settings` | `key`, `value` | `theme`, `widgetExpanded`, `alertSound`, `idleMinutes` (0, 5, 10, 15, 30), `quickAddShortcut`. Bad values fall back to defaults. Start with Windows is read from the OS, not stored. |

## Migrations

| File | What it does |
|---|---|
| `0001_checklist.sql` | The 2.0 schema. |
| `0002_check_back_and_later.sql` | Adds `items.check_at` and `items.later`. Later is a separate column rather than a new `status` value, because SQLite can't change a CHECK constraint without rebuilding the table. |

All timestamps are ISO-8601 UTC strings. IDs are random strings (`@shared/domain/ids`).

Deletes run children first. The plugin can't hold a transaction across calls, so multi-step actions
are ordered so that a partial run still leaves a consistent board. For example, the old session ends
before the new one starts.

## Backup format

```json
{ "format": "waypoint-checklist-backup", "version": 2, "exportedAt": "…", "appVersion": "…",
  "tables": { "settings": [...], "items": [...], "sub_items": [...], "work_sessions": [...] } }
```

Rows are stored verbatim, with the schema's column names. Version 2 (2.1) added `check_at` and
`later` to items. A version 1 backup still restores, and its items take the column defaults. Restore
works like this:

1. Validate the file. Unknown tables, non-row data, backups from a newer version, and backups from
   the old 1.x Waypoint are refused before anything is written.
2. Ask for confirmation.
3. Snapshot the current data.
4. Delete children first, then insert parents first.
5. If a write fails, put the snapshot back and say which outcome happened.

## The old database

Waypoint 1.x (sessions, checkpoints, drift, Todoist, sync) used `waypoint.db` in the same folder.
2.0 doesn't open or change it.
