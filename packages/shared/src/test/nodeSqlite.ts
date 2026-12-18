/**
 * Test-only `SqlDatabase` backed by Node's built-in `node:sqlite`.
 *
 * This is real SQLite running the real schema from Waypoint's
 * `src-tauri/migrations/`, so repository and UI tests exercise the same SQL the
 * shipped application does. Only test files import it, so it never reaches a
 * production bundle.
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SqlDatabase, SqlQueryResult, SqlValue } from '../data/sql';

const MIGRATIONS_DIR = join(process.cwd(), 'apps', 'waypoint', 'src-tauri', 'migrations');

/** Reads the migration files the Rust side embeds, in version order. */
export function readMigrationSql(
  migrationsDir = MIGRATIONS_DIR,
): Array<{ name: string; sql: string }> {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(migrationsDir, name), 'utf8') }));
}

export interface TestDatabase extends SqlDatabase {
  close(): void;
  /**
   * Forces the next `times` statements containing `sqlFragment` to fail, for
   * error-path tests. Use `times: 2` to fail both a write and its rollback.
   */
  failNext(sqlFragment: string, message?: string, times?: number): void;
}

export function createTestDatabase(options: { migrationsDir?: string } = {}): TestDatabase {
  const db = new DatabaseSync(':memory:');
  // sqlx enables foreign keys on its SQLite connections, so tests must too or
  // they would not catch a restore that inserts children before parents.
  db.exec('PRAGMA foreign_keys = ON');

  // Defaults to this application's schema; Waypoint's tests pass their own
  // migrations directory and exercise their own schema through the same fake.
  for (const migration of readMigrationSql(options.migrationsDir)) {
    db.exec(migration.sql);
  }

  let failure: { fragment: string; message: string; remaining: number } | null = null;

  const checkFailure = (sql: string): void => {
    if (failure === null || !sql.includes(failure.fragment)) return;
    const { message } = failure;
    failure.remaining -= 1;
    if (failure.remaining <= 0) failure = null;
    throw new Error(message);
  };

  /**
   * `node:sqlite` is synchronous, but the real plugin adapter is asynchronous and
   * signals failure by rejecting. Errors are converted to rejections here so the
   * fake behaves like the real thing and tests exercise the same paths.
   */
  const asRejection = (error: unknown): Promise<never> =>
    Promise.reject(error instanceof Error ? error : new Error(String(error)));

  return {
    execute(sql: string, params: readonly SqlValue[] = []): Promise<SqlQueryResult> {
      try {
        checkFailure(sql);
        /*
         * `node:sqlite` would happily run these, but the real SQL plugin cannot:
         * separate `execute` calls are not guaranteed to share a pooled
         * connection, so a raw transaction can strand a write lock. Rejecting
         * here keeps the fake from being more permissive than production and
         * quietly hiding that class of bug. See the note in src/data/sql.ts.
         */
        if (/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(sql)) {
          return asRejection(
            new Error(
              `Refusing to run transaction control ("${sql.trim()}"): the Tauri SQL plugin ` +
                'cannot hold a transaction across calls. See the note in src/data/sql.ts.',
            ),
          );
        }
        const result = db.prepare(sql).run(...params);
        return Promise.resolve({ rowsAffected: Number(result.changes) });
      } catch (error) {
        return asRejection(error);
      }
    },

    select<TRow>(sql: string, params: readonly SqlValue[] = []): Promise<TRow[]> {
      try {
        checkFailure(sql);
        return Promise.resolve(db.prepare(sql).all(...params) as TRow[]);
      } catch (error) {
        return asRejection(error);
      }
    },

    close(): void {
      db.close();
    },

    failNext(sqlFragment: string, message = 'Injected failure.', times = 1): void {
      failure = { fragment: sqlFragment, message, remaining: Math.max(1, times) };
    },
  };
}
