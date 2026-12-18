import { describe, expect, it } from 'vitest';
import { HOUR_MS, MINUTE_MS, toIso } from '@shared/domain/time';
import {
  checkBackAt,
  checkBackLabel,
  dueAlerts,
  IDLE_AT_REST,
  parseLocalDateTime,
  stepIdle,
  toLocalDateTimeValue,
  type IdleWatch,
} from './alerts';
import type { ChecklistSnapshot, Item } from './types';

/** Local wall-clock time, so the tests hold in any time zone. */
const local = (h: number, m = 0, dayOffset = 0): number =>
  new Date(2026, 11, 14 + dayOffset, h, m, 0, 0).getTime();

function item(extra: Partial<Item>): Item {
  return {
    id: 'i',
    title: 'Contract',
    notes: '',
    status: 'waiting',
    waitingOn: 'Legal',
    leftOff: '',
    checkAt: null,
    later: false,
    position: 0,
    createdAt: '2026-12-14T08:00:00.000Z',
    updatedAt: '2026-12-14T08:00:00.000Z',
    completedAt: null,
    ...extra,
  };
}

describe('check-back presets', () => {
  it('lands an hour on, at 3pm today or tomorrow, and at 9am tomorrow', () => {
    expect(checkBackAt('hour', local(10))).toBe(local(11));
    expect(checkBackAt('three', local(10))).toBe(local(15));
    expect(checkBackLabel('three', local(10))).toBe('3pm');
    expect(checkBackAt('three', local(16))).toBe(local(15, 0, 1));
    expect(checkBackLabel('three', local(16))).toBe('Tomorrow 3pm');
    expect(checkBackAt('tomorrow', local(23, 30))).toBe(local(9, 0, 1));
  });

  it('reads and writes the custom field in local time', () => {
    expect(parseLocalDateTime('2026-12-14T15:30')).toBe(local(15, 30));
    expect(toLocalDateTimeValue(local(15, 30))).toBe('2026-12-14T15:30');
    expect(parseLocalDateTime('')).toBeNull();
    expect(parseLocalDateTime('tomorrow')).toBeNull();
  });
});

describe('due alerts', () => {
  const at = local(10);

  it('fires for a waiting item once its time has come, keyed to that time', () => {
    const snapshot: ChecklistSnapshot = {
      items: [item({ checkAt: toIso(at) })],
      subItems: [],
      sessions: [],
    };
    expect(dueAlerts(snapshot, at - 1)).toEqual([]);
    const alerts = dueAlerts(snapshot, at);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ title: 'Check back: Contract', body: 'Waiting on Legal.' });
    expect(alerts[0]!.key).toBe(dueAlerts(snapshot, at + HOUR_MS)[0]!.key);
  });

  it('ignores items that are no longer waiting', () => {
    const snapshot: ChecklistSnapshot = {
      items: [item({ status: 'open', checkAt: toIso(at) })],
      subItems: [],
      sessions: [],
    };
    expect(dueAlerts(snapshot, at + HOUR_MS)).toEqual([]);
  });

  it('fires once a running block is over, with a new key for a new block', () => {
    const session = {
      id: 's',
      itemId: 'i',
      startedAt: toIso(at - HOUR_MS),
      endedAt: null,
      blockEndsAt: toIso(at),
    };
    const snapshot: ChecklistSnapshot = {
      items: [item({ status: 'open' })],
      subItems: [],
      sessions: [session],
    };
    expect(dueAlerts(snapshot, at - 1)).toEqual([]);
    const [alert] = dueAlerts(snapshot, at);
    expect(alert).toMatchObject({ title: 'Block over', body: 'Contract' });

    const again = dueAlerts(
      { ...snapshot, sessions: [{ ...session, blockEndsAt: toIso(at + 25 * MINUTE_MS) }] },
      at + HOUR_MS,
    );
    expect(again[0]!.key).not.toBe(alert!.key);
  });
});

describe('the idle check', () => {
  const base = { thresholdMinutes: 10, runningSessionId: 's' };
  const step = (watch: IdleWatch, nowMs: number, idleMs: number | null, extra = {}) =>
    stepIdle(watch, { ...base, nowMs, idleMs, ...extra });

  it('notes when input stopped, then asks once on return', () => {
    let s = step(IDLE_AT_REST, local(10, 5), 5 * MINUTE_MS);
    expect(s.watch).toEqual(IDLE_AT_REST);
    s = step(s.watch, local(10, 12), 12 * MINUTE_MS);
    expect(s.watch.away).toEqual({ sessionId: 's', sinceMs: local(10) });
    expect(s.ask).toBeNull();
    s = step(s.watch, local(10, 40), 40 * MINUTE_MS);
    expect(s.watch.away?.sinceMs).toBe(local(10));

    s = step(s.watch, local(10, 41), 2_000);
    expect(s.ask).toEqual({ sessionId: 's', sinceMs: local(10) });
    expect(s.watch).toEqual(IDLE_AT_REST);
    expect(step(s.watch, local(10, 42), 1_000).ask).toBeNull();
  });

  it('says nothing when off, when nothing runs, or when the timer changed meanwhile', () => {
    expect(step(IDLE_AT_REST, local(11), HOUR_MS, { thresholdMinutes: 0 }).watch).toEqual(
      IDLE_AT_REST,
    );
    expect(step(IDLE_AT_REST, local(11), HOUR_MS, { runningSessionId: null }).watch).toEqual(
      IDLE_AT_REST,
    );
    const away = step(IDLE_AT_REST, local(11), HOUR_MS).watch;
    expect(step(away, local(11, 1), 1_000, { runningSessionId: 'other' }).ask).toBeNull();
    expect(step(away, local(11, 1), null).ask).toBeNull();
  });
});
