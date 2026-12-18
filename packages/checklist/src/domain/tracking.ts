/**
 * Time on an item, derived from session timestamps only.
 *
 * Nothing is ever counted in memory, so navigating away, sleeping the machine,
 * or restarting the app cannot lose or invent time. A session with an end
 * earlier than its start counts as zero rather than negative.
 */

import { parseIso } from '@shared/domain/time';
import type { WorkSession } from './types';

export function sessionMs(session: WorkSession, nowMs: number): number {
  const start = parseIso(session.startedAt);
  if (start === null) return 0;
  const end = session.endedAt === null ? nowMs : (parseIso(session.endedAt) ?? start);
  return Math.max(0, end - start);
}

export function totalMs(sessions: readonly WorkSession[], nowMs: number): number {
  return sessions.reduce((sum, session) => sum + sessionMs(session, nowMs), 0);
}

/** Milliseconds left in the block; negative once it is over; `null` with no block. */
export function blockRemainingMs(session: WorkSession, nowMs: number): number | null {
  const end = parseIso(session.blockEndsAt);
  return end === null ? null : end - nowMs;
}

/** "<1m", "25m", "1h 05m". For totals in lists. */
export function formatSpent(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${(minutes % 60).toString().padStart(2, '0')}m`;
}

/** "4:07" or "1:02:09". For running clocks. */
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
