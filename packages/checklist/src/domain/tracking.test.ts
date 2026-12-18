import { describe, expect, it } from 'vitest';
import { blockRemainingMs, formatClock, formatSpent, sessionMs, totalMs } from './tracking';
import type { WorkSession } from './types';

const T0 = Date.parse('2026-12-14T09:00:00.000Z');
const iso = (offsetMin: number): string => new Date(T0 + offsetMin * 60_000).toISOString();
const session = (start: number, end: number | null, block: number | null = null): WorkSession => ({
  id: `s${start}`,
  itemId: 'a',
  startedAt: iso(start),
  endedAt: end === null ? null : iso(end),
  blockEndsAt: block === null ? null : iso(block),
});

describe('time tracking', () => {
  it('measures a finished session from its timestamps', () => {
    expect(sessionMs(session(0, 25), T0 + 999 * 60_000)).toBe(25 * 60_000);
  });

  it('measures a running session up to now, however long the gap (sleep, restart)', () => {
    expect(sessionMs(session(0, null), T0 + 8 * 60 * 60_000)).toBe(8 * 60 * 60_000);
  });

  it('never counts negative time when the clock went backwards', () => {
    expect(sessionMs(session(10, 5), T0)).toBe(0);
    expect(sessionMs(session(10, null), T0)).toBe(0);
  });

  it('sums sessions', () => {
    expect(totalMs([session(0, 10), session(20, 25), session(30, null)], T0 + 40 * 60_000)).toBe(
      25 * 60_000,
    );
  });

  it('reports the block remaining, negative once over, null without one', () => {
    expect(blockRemainingMs(session(0, null, 25), T0 + 20 * 60_000)).toBe(5 * 60_000);
    expect(blockRemainingMs(session(0, null, 25), T0 + 30 * 60_000)).toBe(-5 * 60_000);
    expect(blockRemainingMs(session(0, null), T0)).toBeNull();
  });

  it('formats totals and clocks', () => {
    expect(formatSpent(30_000)).toBe('<1m');
    expect(formatSpent(25 * 60_000)).toBe('25m');
    expect(formatSpent(65 * 60_000)).toBe('1h 05m');
    expect(formatClock(247_000)).toBe('4:07');
    expect(formatClock(3_729_000)).toBe('1:02:09');
    expect(formatClock(-5)).toBe('0:00');
  });
});
