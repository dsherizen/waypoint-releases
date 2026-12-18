/**
 * The moments Waypoint speaks up on its own: a waiting item's check-back time
 * arriving, a timebox ending, and coming back after time away from the keyboard.
 *
 * Everything here is pure. The app polls, passes in the stored snapshot and the
 * clock, and sends whatever comes back. Each alert carries a key, so the caller
 * can send it once and never again.
 */

import { HOUR_MS, MINUTE_MS, formatTime, parseIso } from '@shared/domain/time';
import { isCheckDue } from './board';
import type { ChecklistSnapshot } from './types';

// --- Check-back times ---

export type CheckBackPreset = 'hour' | 'three' | 'tomorrow';

export const CHECK_BACK_PRESETS: readonly CheckBackPreset[] = ['hour', 'three', 'tomorrow'];

/** The local wall-clock time `daysAhead` days from `nowMs`, at `hour`:00. */
function atLocalHour(nowMs: number, hour: number, daysAhead: number): number {
  const date = new Date(nowMs);
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
}

/** When a preset lands. "3pm" means tomorrow at 3pm once today's has passed. */
export function checkBackAt(preset: CheckBackPreset, nowMs: number): number {
  switch (preset) {
    case 'hour':
      return nowMs + HOUR_MS;
    case 'three': {
      const today = atLocalHour(nowMs, 15, 0);
      return today > nowMs ? today : atLocalHour(nowMs, 15, 1);
    }
    case 'tomorrow':
      return atLocalHour(nowMs, 9, 1);
  }
}

export function checkBackLabel(preset: CheckBackPreset, nowMs: number): string {
  switch (preset) {
    case 'hour':
      return 'In 1 hour';
    case 'three':
      return atLocalHour(nowMs, 15, 0) > nowMs ? '3pm' : 'Tomorrow 3pm';
    case 'tomorrow':
      return 'Tomorrow 9am';
  }
}

/** Reads a `datetime-local` value ("2026-12-14T15:30") as local time. `null` if unusable. */
export function parseLocalDateTime(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (match === null) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const date = new Date(y, mo - 1, d, h, mi, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}

/** The value a `datetime-local` input shows for `ms`, in local time. */
export function toLocalDateTimeValue(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function sameLocalDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/** "3:00 PM", "tomorrow 9:00 AM", or "Mon 15 Dec, 9:00 AM": when to check back. */
export function formatCheckAt(iso: string, nowMs: number): string {
  const at = parseIso(iso);
  if (at === null) return 'later';
  if (sameLocalDay(at, nowMs)) return formatTime(iso);
  if (sameLocalDay(at, atLocalHour(nowMs, 12, 1))) return `tomorrow ${formatTime(iso)}`;
  const day = new Date(at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${day}, ${formatTime(iso)}`;
}

// --- Alerts to send ---

export interface Alert {
  /** A check-back also brings the widget up; a block-over is only a notification. */
  kind: 'check' | 'block';
  /** Stable for one occurrence: the same check-back or block never alerts twice. */
  key: string;
  title: string;
  body: string;
}

/** Every alert that is due now. The caller drops the keys it has already sent. */
export function dueAlerts(snapshot: ChecklistSnapshot, nowMs: number): Alert[] {
  const alerts: Alert[] = [];
  const titles = new Map(snapshot.items.map((item) => [item.id, item.title]));

  for (const item of snapshot.items) {
    if (!isCheckDue(item, nowMs)) continue;
    alerts.push({
      kind: 'check',
      key: `check:${item.id}@${item.checkAt ?? ''}`,
      title: `Check back: ${item.title}`,
      body: item.waitingOn === '' ? 'Time to look at this again.' : `Waiting on ${item.waitingOn}.`,
    });
  }

  const running = snapshot.sessions.find((session) => session.endedAt === null);
  const blockEnd = parseIso(running?.blockEndsAt ?? null);
  if (running !== undefined && blockEnd !== null && blockEnd <= nowMs) {
    alerts.push({
      kind: 'block',
      key: `block:${running.id}@${running.blockEndsAt ?? ''}`,
      title: 'Block over',
      body: titles.get(running.itemId) ?? 'Your timebox has ended.',
    });
  }

  return alerts;
}

// --- Idle check ---

export const IDLE_CHOICES = [0, 5, 10, 15, 30] as const;
export const DEFAULT_IDLE_MINUTES = 10;

/**
 * What the idle watcher knows between polls.
 *
 * `away` holds the moment input stopped once the gap passed the threshold while
 * the timer ran. When input comes back, the step returns `ask` with that moment.
 */
export interface IdleWatch {
  away: { sessionId: string; sinceMs: number } | null;
}

export const IDLE_AT_REST: IdleWatch = { away: null };

export interface IdleObservation {
  nowMs: number;
  /** Time since the last keyboard or mouse input, or `null` when the OS cannot say. */
  idleMs: number | null;
  /** 0 turns the check off. */
  thresholdMinutes: number;
  /** The running session, or `null` when nothing is Now. */
  runningSessionId: string | null;
}

export interface IdleStep {
  watch: IdleWatch;
  /** Set once, on return: ask whether the time away was work. */
  ask: { sessionId: string; sinceMs: number } | null;
}

/** Input counts as "back" under this, so a mouse twitch mid-gap is enough to ask. */
const BACK_MS = MINUTE_MS;

export function stepIdle(watch: IdleWatch, seen: IdleObservation): IdleStep {
  const thresholdMs = seen.thresholdMinutes * MINUTE_MS;
  if (thresholdMs <= 0 || seen.idleMs === null || seen.runningSessionId === null) {
    return { watch: IDLE_AT_REST, ask: null };
  }
  // The timer changed while away (switched or paused elsewhere): nothing to ask.
  if (watch.away !== null && watch.away.sessionId !== seen.runningSessionId) {
    return { watch: IDLE_AT_REST, ask: null };
  }
  if (seen.idleMs >= thresholdMs) {
    const sinceMs = seen.nowMs - seen.idleMs;
    const away = watch.away ?? { sessionId: seen.runningSessionId, sinceMs };
    return { watch: { away: { ...away, sinceMs: Math.min(away.sinceMs, sinceMs) } }, ask: null };
  }
  if (watch.away !== null && seen.idleMs < BACK_MS) {
    return { watch: IDLE_AT_REST, ask: watch.away };
  }
  return { watch, ask: null };
}
