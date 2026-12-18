/**
 * Bind-placeholder translation.
 *
 * Repository SQL is written with `?` placeholders, which is what `node:sqlite`
 * accepts in the integration tests. The Tauri SQL plugin is built on sqlx, whose
 * SQLite driver requires one-indexed `$1`, `$2`, … instead. Translating in one
 * tested function keeps the difference out of every repository.
 */

/**
 * Rewrites each `?` placeholder as `$1`, `$2`, … left to right.
 *
 * `?` inside single- or double-quoted string literals is left alone, as is `??`
 * (an escaped literal question mark is not valid SQLite, but leaving quoted text
 * untouched means a note containing `?` in a literal can never shift indices).
 */
export function toNumberedPlaceholders(sql: string): string {
  return translate(sql).sql;
}

/** Number of `?` placeholders outside string literals. */
export function countPlaceholders(sql: string): number {
  return translate(sql).count;
}

function translate(sql: string): { sql: string; count: number } {
  let out = '';
  let index = 0;
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < sql.length; i += 1) {
    // charAt is used rather than indexing so the type is `string`, not
    // `string | undefined`, without an assertion.
    const char = sql.charAt(i);

    if (quote !== null) {
      out += char;
      if (char === quote) {
        // A doubled quote is an escaped quote inside the literal, not the end.
        if (sql[i + 1] === quote) {
          out += quote;
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      continue;
    }

    if (char === '?') {
      index += 1;
      out += `$${index}`;
      continue;
    }

    out += char;
  }

  return { sql: out, count: index };
}
