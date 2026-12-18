/**
 * The persistence seam.
 *
 * Repositories depend only on this interface. The shipped implementation is the
 * official Tauri SQL plugin (`tauriSql.ts`); the test implementation is Node's
 * built-in `node:sqlite` (`test/nodeSqlite.ts`). Both run the same schema
 * from `src-tauri/migrations/`, so integration tests exercise real SQL.
 */

export type SqlValue = string | number | null;

export interface SqlQueryResult {
  rowsAffected: number;
}

export interface SqlDatabase {
  /** Statements that change data or schema. */
  execute(sql: string, params?: readonly SqlValue[]): Promise<SqlQueryResult>;
  /** Statements that return rows. */
  select<TRow>(sql: string, params?: readonly SqlValue[]): Promise<TRow[]>;
}

/**
 * Raised for any database failure. Carries no user content, so it is safe to
 * show and safe to log (docs/PRIVACY_AND_SAFETY.md).
 */
export class DatabaseError extends Error {
  readonly operation: string;

  constructor(operation: string, cause?: unknown) {
    super(`Database ${operation} failed.`);
    this.name = 'DatabaseError';
    this.operation = operation;
    if (cause !== undefined) this.cause = cause;
  }
}

/*
 * Deliberately absent: a `withTransaction` helper.
 *
 * The official SQL plugin exposes no transaction API, and issuing raw
 * `BEGIN IMMEDIATE` / `COMMIT` as separate `execute` calls is not safe over the
 * plugin's sqlx connection pool: each call acquires a connection independently,
 * so `BEGIN` can land on one connection and the statements on another. That loses
 * atomicity, and worse, it can leave an uncommitted write transaction open on an
 * orphaned pooled connection — after which every later write fails with
 * SQLITE_BUSY until the application is restarted.
 *
 * Multi-row work is therefore made safe without transactions:
 *   - a single statement is already atomic in SQLite, so bulk inserts go out as
 *     multi-row INSERTs (see `insertMany` in repositories/backupRepository.ts);
 *   - deletes run children-first, so any partial completion is still
 *     referentially consistent, and repeating the operation finishes it;
 *   - the destructive path that genuinely needs recovery — restore — snapshots the
 *     existing data first and puts it back if the write fails part-way, and tells
 *     the user which of those two things happened (see app/actions/backup.ts).
 */

/** SQLite has no boolean type; `is_active` and friends are stored as 0 or 1. */
export function toSqlBoolean(value: boolean): number {
  return value ? 1 : 0;
}

export function fromSqlBoolean(value: unknown): boolean {
  return value === 1 || value === '1' || value === true;
}

/**
 * Coerces a SQLite value to text. Only the types SQLite can actually return are
 * converted; anything else becomes an empty string rather than `[object Object]`.
 */
export function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return value.toString();
  return '';
}

export function asNullableText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return value.toString();
  return null;
}

export function asInteger(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function asNullableInteger(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return asInteger(value);
}
