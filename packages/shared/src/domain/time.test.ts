import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  fileTimestamp,
  formatApproximateSpan,
  formatDuration,
  formatMinutesTotal,
  localDayKey,
  minutesToSeconds,
  parseIso,
  requireIso,
  toIso,
} from './time';

describe('ISO conversion', () => {
  it('round-trips an instant', () => {
    const ms = Date.UTC(2026, 6, 27, 14, 32, 5);
    expect(parseIso(toIso(ms))).toBe(ms);
  });

  it('returns null rather than NaN for unusable input', () => {
    expect(parseIso(null)).toBeNull();
    expect(parseIso(undefined)).toBeNull();
    expect(parseIso('')).toBeNull();
    expect(parseIso('not a date')).toBeNull();
  });

  it('throws only when the caller asserts a timestamp must exist', () => {
    expect(() => requireIso('nonsense')).toThrow(/Invalid/);
    expect(requireIso('2026-07-27T00:00:00.000Z')).toBe(Date.UTC(2026, 6, 27));
  });
});

describe('formatDuration', () => {
  it('uses m:ss below an hour', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(1200)).toBe('20:00');
    expect(formatDuration(3599)).toBe('59:59');
  });

  it('uses h:mm:ss at an hour and above', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3725)).toBe('1:02:05');
  });

  it('clamps negatives instead of printing a minus sign', () => {
    expect(formatDuration(-30)).toBe('0:00');
  });
});

describe('formatApproximateSpan', () => {
  it('avoids false precision for short spans', () => {
    expect(formatApproximateSpan(0)).toBe('under a minute');
    expect(formatApproximateSpan(30_000)).toBe('under a minute');
  });

  it('rounds minutes rather than truncating', () => {
    expect(formatApproximateSpan(90_000)).toBe('2 min');
    expect(formatApproximateSpan(14 * 60_000)).toBe('14 min');
  });

  it('switches to hours and days', () => {
    expect(formatApproximateSpan(3_600_000)).toBe('1 h');
    expect(formatApproximateSpan(3_600_000 + 30 * 60_000)).toBe('1 h 30 min');
    expect(formatApproximateSpan(86_400_000)).toBe('1 d');
    expect(formatApproximateSpan(86_400_000 + 2 * 3_600_000)).toBe('1 d 2 h');
  });

  it('never emits an impossible span when rounding carries', () => {
    // 59 min 40 s rounds to 60 minutes, which must become "1 h", not "60 min".
    expect(formatApproximateSpan(59 * 60_000 + 40_000)).toBe('1 h');
    // 23 h 59 min 40 s must become "1 d", not "23 h 60 min".
    expect(formatApproximateSpan(23 * 3_600_000 + 59 * 60_000 + 40_000)).toBe('1 d');
    // 23 h 45 min must not become "23 h 45 min" then carry wrongly.
    expect(formatApproximateSpan(23 * 3_600_000 + 45 * 60_000)).toBe('23 h 45 min');
    // 1 d 23 h 40 min must become "2 d", not "1 d 24 h".
    expect(formatApproximateSpan(DAY_MS + 23 * 3_600_000 + 40 * 60_000)).toBe('2 d');
  });

  it('emits no impossible span for any input across three days', () => {
    for (let ms = 0; ms < 3 * DAY_MS; ms += 7_000) {
      const text = formatApproximateSpan(ms);
      expect(text, `at ${ms}ms`).not.toMatch(/\b60 min\b/);
      expect(text, `at ${ms}ms`).not.toMatch(/\b24 h\b/);
      const minutes = /(\d+) min/.exec(text);
      if (minutes !== null) expect(Number(minutes[1])).toBeLessThan(60);
      const hours = /(\d+) h/.exec(text);
      if (hours !== null && text.includes(' d ')) expect(Number(hours[1])).toBeLessThan(24);
    }
  });
});

describe('small helpers', () => {
  it('converts minutes to seconds', () => {
    expect(minutesToSeconds(20)).toBe(1200);
    expect(minutesToSeconds(0.5)).toBe(30);
  });

  it('summarises totals in whole minutes', () => {
    expect(formatMinutesTotal(0)).toBe('0 min');
    expect(formatMinutesTotal(90)).toBe('2 min');
    expect(formatMinutesTotal(3600)).toBe('60 min');
  });

  it('builds a local day key and a file timestamp', () => {
    const ms = new Date(2026, 6, 27, 14, 32).getTime();
    expect(localDayKey(ms)).toBe('2026-07-27');
    expect(fileTimestamp(ms)).toBe('2026-07-27-1432');
  });
});
