/**
 * The board: the stored snapshot arranged the way you see it.
 *
 * - **Now** is the one item with a running session.
 * - **Up next** is every other open item, in your order.
 * - **Later** is open items parked below Up next. They are never offered in
 *   "while you wait".
 * - **Waiting** is items blocked on something else.
 * - **Done** is ticked items, most recently finished first.
 * - **While you wait** is the first few Up next items: what to pick up when
 *   there is no Now item, typically because the last one went to Waiting.
 */

import type { ChecklistSnapshot, Item, SubItem, WorkSession } from './types';
import { parseIso } from '@shared/domain/time';
import { totalMs } from './tracking';

export const WHILE_YOU_WAIT_COUNT = 3;

export interface ItemView {
  item: Item;
  subItems: SubItem[];
  /** All time on the item, including the running session. */
  spentMs: number;
  /** The running session, when this item is Now. */
  running: WorkSession | null;
}

export interface Board {
  now: ItemView | null;
  upNext: ItemView[];
  later: ItemView[];
  waiting: ItemView[];
  done: ItemView[];
  whileYouWait: ItemView[];
}

function byPosition(a: { position: number }, b: { position: number }): number {
  return a.position - b.position;
}

export function deriveBoard(snapshot: ChecklistSnapshot, nowMs: number): Board {
  const subsByItem = new Map<string, SubItem[]>();
  for (const sub of [...snapshot.subItems].sort(byPosition)) {
    const list = subsByItem.get(sub.itemId) ?? [];
    list.push(sub);
    subsByItem.set(sub.itemId, list);
  }
  const sessionsByItem = new Map<string, WorkSession[]>();
  for (const session of snapshot.sessions) {
    const list = sessionsByItem.get(session.itemId) ?? [];
    list.push(session);
    sessionsByItem.set(session.itemId, list);
  }
  const runningSession = snapshot.sessions.find((session) => session.endedAt === null) ?? null;

  const view = (item: Item): ItemView => {
    const sessions = sessionsByItem.get(item.id) ?? [];
    return {
      item,
      subItems: subsByItem.get(item.id) ?? [],
      spentMs: totalMs(sessions, nowMs),
      running: runningSession?.itemId === item.id ? runningSession : null,
    };
  };

  const sorted = [...snapshot.items].sort(byPosition);
  const views = sorted.map(view);
  const now = views.find((entry) => entry.running !== null) ?? null;
  const open = views.filter((entry) => entry.item.status === 'open' && entry !== now);
  const upNext = open.filter((entry) => !entry.item.later);
  const later = open.filter((entry) => entry.item.later);
  const waiting = views.filter((entry) => entry.item.status === 'waiting');
  const done = views
    .filter((entry) => entry.item.status === 'done')
    .sort((a, b) => (b.item.completedAt ?? '').localeCompare(a.item.completedAt ?? ''));

  return {
    now,
    upNext,
    later,
    waiting,
    done,
    whileYouWait: upNext.slice(0, WHILE_YOU_WAIT_COUNT),
  };
}

/** Whether a waiting item's check-back time has come. */
export function isCheckDue(item: Item, nowMs: number): boolean {
  if (item.status !== 'waiting') return false;
  const at = parseIso(item.checkAt);
  return at !== null && at <= nowMs;
}

/** "2/5" progress for an item's sub-items, or `null` when it has none. */
export function subItemProgress(subItems: readonly SubItem[]): string | null {
  if (subItems.length === 0) return null;
  return `${subItems.filter((sub) => sub.done).length}/${subItems.length}`;
}
