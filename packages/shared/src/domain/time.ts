/**
 * Time conversion and formatting.
 *
 * The application stores ISO-8601 strings and computes with epoch milliseconds.
 * Every elapsed value is derived from stored timestamps, never accumulated from
 * interval ticks, so navigation, sleep, or suspension cannot corrupt it
 * (docs/TECH_STACK.md).
 */

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** A clock, injectable so tests never depend on the real time. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = {
  now: () => Date.now(),
};

export function fixedClock(ms: number): Clock {
  return { now: () => ms };
}

export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

/** Returns epoch milliseconds, or `null` when the input is not a valid instant. */
export function parseIso(iso: string | null | undefined): number | null {
  if (typeof iso !== 'string' || iso.length === 0) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Parses a timestamp that the caller believes must exist. Throws otherwise. */
export function requireIso(iso: string, field = 'timestamp'): number {
  const ms = parseIso(iso);
  if (ms === null) throw new Error(`Invalid ${field}: not an ISO-8601 instant.`);
  return ms;
}

export function minutesToSeconds(minutes: number): number {
  return Math.round(minutes * 60);
}

/** `7:05` under an hour, `1:07:05` at or above. Negative input clamps to zero. */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/**
 * Coarse, human-readable span used for recovery times and activity ages.
 *
 * Rounds rather than truncating so `90s` reads as `2 min`, not `1 min`. Rounding
 * happens before the unit is chosen and any carry is normalised, so this can never
 * emit `60 min`, `23 h 60 min`, or `1 d 24 h`.
 */
export function formatApproximateSpan(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 45 * SECOND_MS) return 'under a minute';

  // Round to whole minutes once, then let the carry ripple upwards.
  const totalMinutes = Math.round(safe / MINUTE_MS);
  if (totalMinutes < 60) return `${totalMinutes} min`;

  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) {
    return minutes === 0 ? `${totalHours} h` : `${totalHours} h ${minutes} min`;
  }

  // Past a day, minutes are noise; round to whole hours and carry again.
  const roundedHours = minutes >= 30 ? totalHours + 1 : totalHours;
  const days = Math.floor(roundedHours / 24);
  const hours = roundedHours % 24;
  return hours === 0 ? `${days} d` : `${days} d ${hours} h`;
}

export function formatMinutesTotal(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  return `${minutes} min`;
}

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(iso: string): string {
  const ms = parseIso(iso);
  return ms === null ? 'unknown time' : dateTimeFormatter.format(new Date(ms));
}

export function formatDate(iso: string): string {
  const ms = parseIso(iso);
  return ms === null ? 'unknown date' : dateFormatter.format(new Date(ms));
}

export function formatTime(iso: string): string {
  const ms = parseIso(iso);
  return ms === null ? '--:--' : timeFormatter.format(new Date(ms));
}

/** `2026-07-27` in local time, used for day grouping in the activity feed. */
export function localDayKey(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface CalendarDay {
  /** Local `YYYY-MM-DD`. */
  key: string;
  /** Single-letter-plus weekday abbreviation, e.g. `Mon`. */
  label: string;
  /** Full date, for the accessible name. */
  longLabel: string;
  isToday: boolean;
  /** Saturday or Sunday. */
  isWeekend: boolean;
  /** True for a day that has not happened yet. */
  isFuture: boolean;
}

const weekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const longDayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/**
 * The seven days of the calendar week containing `nowMs`, starting Monday.
 *
 * A fixed Monday-to-Sunday row rather than a rolling window, because a row whose
 * columns shift each day is hard to read against. Nothing here counts runs of
 * consecutive days.
 */
export function calendarWeek(nowMs: number): CalendarDay[] {
  const today = new Date(nowMs);
  const todayKey = localDayKey(nowMs);
  // getDay(): 0 = Sunday. Shift so Monday is the first column.
  const offsetToMonday = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offsetToMonday);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
    const key = localDayKey(date.getTime());
    return {
      key,
      label: weekdayFormatter.format(date),
      longLabel: longDayFormatter.format(date),
      isToday: key === todayKey,
      isWeekend: date.getDay() === 0 || date.getDay() === 6,
      isFuture: key > todayKey,
    };
  });
}

/** A timestamped file-name fragment, e.g. `2026-07-27-1432`, in local time. */
export function fileTimestamp(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return [
    date.getFullYear(),
    '-',
    pad(date.getMonth() + 1),
    '-',
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
  ].join('');
}
