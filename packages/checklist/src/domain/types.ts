/**
 * The checklist's records, as the rest of the app sees them.
 *
 * Status is the item's place on the board: `open` items are the list, `waiting`
 * items are blocked on something outside your control, `done` items are ticked.
 * Which item is "Now" is not a status: it is the item with a running work
 * session (see `board.ts`), so it can never disagree with the timer.
 */

export type ItemStatus = 'open' | 'waiting' | 'done';

export const ITEM_STATUSES: readonly ItemStatus[] = ['open', 'waiting', 'done'];

export function isItemStatus(value: unknown): value is ItemStatus {
  return typeof value === 'string' && (ITEM_STATUSES as readonly string[]).includes(value);
}

export interface Item {
  id: string;
  title: string;
  notes: string;
  status: ItemStatus;
  /** What the item is blocked on, while waiting. */
  waitingOn: string;
  /** "Where I left off", written when you switch away. */
  leftOff: string;
  /** When to look at a waiting item again, or `null` for no reminder. */
  checkAt: string | null;
  /** An open item parked in Later, below Up next. */
  later: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface SubItem {
  id: string;
  itemId: string;
  title: string;
  done: boolean;
  position: number;
  createdAt: string;
}

export interface WorkSession {
  id: string;
  itemId: string;
  startedAt: string;
  endedAt: string | null;
  /** When the optional timebox ends, or `null` when there is none. */
  blockEndsAt: string | null;
}

/** Everything stored, read in one go. The board is derived from this. */
export interface ChecklistSnapshot {
  items: Item[];
  subItems: SubItem[];
  sessions: WorkSession[];
}
