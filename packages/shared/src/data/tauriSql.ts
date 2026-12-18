/**
 * Official Tauri SQL plugin adapter.
 *
 * The only place in the frontend that talks to the plugin. Everything above this
 * file depends on `SqlDatabase` instead.
 */

import Database from '@tauri-apps/plugin-sql';
import { DatabaseError, type SqlDatabase, type SqlQueryResult, type SqlValue } from './sql';
import { toNumberedPlaceholders } from './placeholders';

class TauriSqlDatabase implements SqlDatabase {
  constructor(private readonly db: Database) {}

  async execute(sql: string, params: readonly SqlValue[] = []): Promise<SqlQueryResult> {
    try {
      const result = await this.db.execute(toNumberedPlaceholders(sql), [...params]);
      return { rowsAffected: result.rowsAffected };
    } catch (error) {
      throw new DatabaseError('write', error);
    }
  }

  async select<TRow>(sql: string, params: readonly SqlValue[] = []): Promise<TRow[]> {
    try {
      const rows = await this.db.select<TRow[]>(toNumberedPlaceholders(sql), [...params]);
      // The plugin asserts the generic without checking it; guard the shape.
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      throw new DatabaseError('read', error);
    }
  }
}

/**
 * Opens the database. Migrations registered on the Rust side run here (and at
 * startup via `plugins.sql.preload`), so a schema problem surfaces immediately
 * rather than at some later query.
 *
 * `dbUrl` must match the owning application's `DB_URL` in its `lib.rs` and the
 * `plugins.sql.preload` entry in its `tauri.conf.json` exactly. The plugin keys
 * its migration bookkeeping by this string, so a mismatch connects successfully
 * and then fails every query with "no such table". Each application declares its
 * own — that is the whole reason this takes a parameter.
 */
export async function openTauriDatabase(dbUrl: string): Promise<SqlDatabase> {
  try {
    const db = await Database.load(dbUrl);
    return new TauriSqlDatabase(db);
  } catch (error) {
    throw new DatabaseError('open', error);
  }
}
