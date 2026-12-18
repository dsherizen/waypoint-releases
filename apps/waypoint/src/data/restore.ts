/**
 * Reading a backup back in.
 *
 * Restoring replaces everything, so the whole design here is about never leaving
 * the database worse than it was found:
 *
 *   1. **Validate before touching anything.** A file that is not a Waypoint
 *      backup, or whose tables are not arrays of rows, is refused with the
 *      database untouched. The user sees a record count per table and confirms
 *      before a single row moves.
 *   2. **Snapshot first.** The existing rows are read into memory before the
 *      delete, so a write that fails part-way can be put back.
 *   3. **Order by foreign key.** Deletes run children-first, inserts run
 *      parents-first (`BACKUP_TABLES` is that order). Foreign keys are enforced
 *      by the plugin's SQLite, so the wrong order fails mid-way.
 *   4. **Say which happened.** If the rollback also fails, that is reported as
 *      itself rather than as a plain failure: the two situations need different
 *      actions from the user, and pretending they are the same would be a lie
 *      about their data.
 *
 * There are no SQL transactions anywhere in this application — the plugin
 * exposes none, and faking them over a connection pool is unsafe (see the note
 * in `@shared/data/sql`). The snapshot-and-put-back above is what replaces one.
 */

import type { SqlDatabase, SqlValue } from '@shared/data/sql';
import {
  BACKUP_TABLES,
  WAYPOINT_BACKUP_FORMAT,
  WAYPOINT_BACKUP_VERSION,
  type WaypointBackupEnvelope,
} from './backup';

export interface BackupTableCount {
  table: string;
  count: number;
}

export type BackupCheck =
  | { ok: true; envelope: WaypointBackupEnvelope; counts: BackupTableCount[]; total: number }
  | { ok: false; problems: string[] };

const KNOWN = new Set(BACKUP_TABLES.map((entry) => entry.table));

/** A row is a plain object of primitives; anything else cannot be a database row. */
function isRow(value: unknown): value is Record<string, SqlValue> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (field) =>
      field === null ||
      typeof field === 'string' ||
      typeof field === 'number' ||
      typeof field === 'boolean',
  );
}

/**
 * Checks a file without writing anything.
 *
 * Unknown tables are refused rather than skipped: a backup naming a table this
 * version does not have is either from a newer Waypoint or is not a Waypoint
 * backup, and silently dropping part of someone's data would be the worst
 * possible reading of "restore".
 */
export function validateWaypointBackup(text: string): BackupCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, problems: ['That file is not valid JSON.'] };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, problems: ['That file does not contain a backup.'] };
  }

  const candidate = parsed as Partial<WaypointBackupEnvelope>;
  const problems: string[] = [];

  if (candidate.format !== WAYPOINT_BACKUP_FORMAT) {
    problems.push(
      candidate.format === 'waypoint-backup'
        ? 'That backup is from the old Waypoint (sessions and checkpoints). It cannot be restored into the checklist.'
        : `That is not a Waypoint checklist backup. Its format is "${String(candidate.format ?? 'missing')}".`,
    );
  }
  if (typeof candidate.version !== 'number') {
    problems.push('The backup does not say which version it is.');
  } else if (candidate.version > WAYPOINT_BACKUP_VERSION) {
    problems.push(
      'That backup is from a newer Waypoint. Install the newest version to restore it.',
    );
  } else if (candidate.version < 1 || !Number.isInteger(candidate.version)) {
    problems.push(`The backup version (${candidate.version}) is not one Waypoint knows.`);
  }
  if (problems.length > 0) return { ok: false, problems };
  if (typeof candidate.exportedAt !== 'string' || Number.isNaN(Date.parse(candidate.exportedAt))) {
    problems.push('The backup does not carry a usable export date.');
  }

  const tables = candidate.tables;
  if (tables === undefined || tables === null || typeof tables !== 'object') {
    problems.push('The backup contains no tables.');
    return { ok: false, problems };
  }

  const counts: BackupTableCount[] = [];
  for (const [table, rows] of Object.entries(tables)) {
    if (!KNOWN.has(table)) {
      problems.push(`The backup contains an unknown table: ${table}.`);
      continue;
    }
    if (!Array.isArray(rows)) {
      problems.push(`The rows for ${table} are not a list.`);
      continue;
    }
    if (!rows.every(isRow)) {
      problems.push(`Some rows in ${table} are not records.`);
      continue;
    }
    counts.push({ table, count: rows.length });
  }

  if (problems.length > 0) return { ok: false, problems };

  // Reported in schema order rather than file order, so the list reads the same
  // way every time regardless of how the file was written.
  counts.sort(
    (a, b) =>
      BACKUP_TABLES.findIndex((entry) => entry.table === a.table) -
      BACKUP_TABLES.findIndex((entry) => entry.table === b.table),
  );

  return {
    ok: true,
    envelope: candidate as WaypointBackupEnvelope,
    counts,
    total: counts.reduce((sum, entry) => sum + entry.count, 0),
  };
}

export type RestoreOutcome =
  | { status: 'restored'; total: number }
  | { status: 'failed-rolled-back'; message: string }
  | { status: 'failed-not-rolled-back'; message: string };

/** Rows for one table, as a single multi-row INSERT. One statement is atomic in SQLite. */
async function insertAll(
  db: SqlDatabase,
  table: string,
  rows: ReadonlyArray<Record<string, SqlValue>>,
): Promise<void> {
  if (rows.length === 0) return;
  // Every row of a table is written with the same column list, taken from the
  // first: these rows came from `SELECT *` on one table, so they agree.
  const columns = Object.keys(rows[0]!);
  if (columns.length === 0) return;

  const placeholders = rows.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ');
  const values: SqlValue[] = [];
  for (const row of rows) {
    for (const column of columns) values.push(row[column] ?? null);
  }
  await db.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders}`, values);
}

async function clearAll(db: SqlDatabase): Promise<void> {
  // Children first: the reverse of the insert order.
  for (const entry of [...BACKUP_TABLES].reverse()) {
    await db.execute(`DELETE FROM ${entry.table}`);
  }
}

export async function restoreWaypointBackup(
  db: SqlDatabase,
  envelope: WaypointBackupEnvelope,
): Promise<RestoreOutcome> {
  // Snapshot before anything is removed. This is the rollback.
  const previous = new Map<string, Array<Record<string, SqlValue>>>();
  for (const entry of BACKUP_TABLES) {
    previous.set(
      entry.table,
      await db.select<Record<string, SqlValue>>(`SELECT * FROM ${entry.table}`),
    );
  }

  const incoming = (table: string): Array<Record<string, SqlValue>> =>
    (envelope.tables[table] ?? []) as Array<Record<string, SqlValue>>;

  try {
    await clearAll(db);
    for (const entry of BACKUP_TABLES) {
      await insertAll(db, entry.table, incoming(entry.table));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The restore failed.';
    try {
      await clearAll(db);
      for (const entry of BACKUP_TABLES) {
        await insertAll(db, entry.table, previous.get(entry.table) ?? []);
      }
      return { status: 'failed-rolled-back', message };
    } catch (rollbackError) {
      return {
        status: 'failed-not-rolled-back',
        message: rollbackError instanceof Error ? rollbackError.message : message,
      };
    }
  }

  return {
    status: 'restored',
    total: BACKUP_TABLES.reduce((sum, entry) => sum + incoming(entry.table).length, 0),
  };
}

/**
 * Removes every record. Reset is a deliberate act guarded in the UI by typing
 * the word `delete`; nothing here asks again.
 */
export async function resetWaypointData(db: SqlDatabase): Promise<void> {
  await clearAll(db);
}
