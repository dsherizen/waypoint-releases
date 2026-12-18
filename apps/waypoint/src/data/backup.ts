/**
 * A backup is a dated snapshot of every table, rows stored verbatim with the
 * column names the schema uses, so it cannot drift from the schema it copies.
 * Restoring is in `restore.ts`.
 */

import { toIso } from '@shared/domain/time';
import type { SqlDatabase } from '@shared/data/sql';

export const WAYPOINT_BACKUP_FORMAT = 'waypoint-checklist-backup';
/** 2 added `items.check_at` and `items.later` (migration 0002). Version 1 still restores. */
export const WAYPOINT_BACKUP_VERSION = 2;

/**
 * Every table, **parents before children**. Restore inserts in this order and
 * deletes in reverse, with foreign keys enforced, so the order is load-bearing.
 */
export const BACKUP_TABLES: ReadonlyArray<{ table: string; orderBy: string }> = [
  { table: 'settings', orderBy: 'key' },
  { table: 'items', orderBy: 'position' },
  { table: 'sub_items', orderBy: 'position' },
  { table: 'work_sessions', orderBy: 'started_at' },
];

export interface WaypointBackupEnvelope {
  format: string;
  version: number;
  exportedAt: string;
  appVersion: string;
  /** Raw rows per table, column names exactly as the schema spells them. */
  tables: Record<string, unknown[]>;
}

export async function buildWaypointBackup(
  db: SqlDatabase,
  options: { exportedAtMs: number; appVersion: string },
): Promise<WaypointBackupEnvelope> {
  const tables: Record<string, unknown[]> = {};
  for (const entry of BACKUP_TABLES) {
    tables[entry.table] = await db.select<Record<string, unknown>>(
      `SELECT * FROM ${entry.table} ORDER BY ${entry.orderBy}`,
    );
  }
  return {
    format: WAYPOINT_BACKUP_FORMAT,
    version: WAYPOINT_BACKUP_VERSION,
    exportedAt: toIso(options.exportedAtMs),
    appVersion: options.appVersion,
    tables,
  };
}

export function serializeWaypointBackup(envelope: WaypointBackupEnvelope): string {
  return `${JSON.stringify(envelope, null, 2)}\n`;
}
