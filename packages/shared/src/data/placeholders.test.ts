import { describe, expect, it } from 'vitest';
import { countPlaceholders, toNumberedPlaceholders } from './placeholders';

describe('toNumberedPlaceholders', () => {
  it('numbers placeholders left to right, one-indexed', () => {
    expect(toNumberedPlaceholders('INSERT INTO t (a, b, c) VALUES (?, ?, ?)')).toBe(
      'INSERT INTO t (a, b, c) VALUES ($1, $2, $3)',
    );
  });

  it('leaves SQL without placeholders untouched', () => {
    const sql = 'SELECT COUNT(*) AS total FROM items';
    expect(toNumberedPlaceholders(sql)).toBe(sql);
  });

  it('numbers past nine correctly', () => {
    const sql = `VALUES (${Array.from({ length: 12 }, () => '?').join(', ')})`;
    expect(toNumberedPlaceholders(sql)).toBe(
      `VALUES (${Array.from({ length: 12 }, (_, i) => `$${i + 1}`).join(', ')})`,
    );
  });

  it('does not touch a question mark inside a single-quoted literal', () => {
    const sql = "SELECT * FROM t WHERE status = 'why?' AND id = ?";
    expect(toNumberedPlaceholders(sql)).toBe("SELECT * FROM t WHERE status = 'why?' AND id = $1");
  });

  it('does not touch a question mark inside a double-quoted identifier', () => {
    const sql = 'SELECT "odd?name" FROM t WHERE id = ?';
    expect(toNumberedPlaceholders(sql)).toBe('SELECT "odd?name" FROM t WHERE id = $1');
  });

  it('handles a doubled quote inside a literal', () => {
    const sql = "SELECT * FROM t WHERE note = 'it''s ? fine' AND id = ?";
    expect(toNumberedPlaceholders(sql)).toBe(
      "SELECT * FROM t WHERE note = 'it''s ? fine' AND id = $1",
    );
  });

  it('keeps numbering consistent across a multi-row insert', () => {
    const sql = 'INSERT INTO t (a, b) VALUES (?, ?), (?, ?), (?, ?)';
    expect(toNumberedPlaceholders(sql)).toBe(
      'INSERT INTO t (a, b) VALUES ($1, $2), ($3, $4), ($5, $6)',
    );
  });
});

describe('countPlaceholders', () => {
  it('counts only real placeholders', () => {
    expect(countPlaceholders('SELECT 1')).toBe(0);
    expect(countPlaceholders('WHERE a = ? AND b = ?')).toBe(2);
    expect(countPlaceholders("WHERE a = 'x?y' AND b = ?")).toBe(1);
  });
});
