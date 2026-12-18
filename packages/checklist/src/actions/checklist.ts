/**
 * Everything you can do to the checklist.
 *
 * The rules that span tables live here:
 * - Only one item is Now (has a running session). Starting another item stops
 *   the current one first, and its "where I left off" note is saved.
 * - Done, Waiting, and Later all stop the clock if the item was Now.
 * - Leaving Waiting clears its check-back time; leaving the list clears Later.
 * - Elapsed time is only ever the difference between stored timestamps.
 *
 * Writes are ordered so an interrupted action leaves a consistent board: the
 * old session is ended before a new one starts, never the reverse.
 */

import { MINUTE_MS, parseIso, toIso } from '@shared/domain/time';
import type { ChecklistServices } from '../services';

function clean(text: string): string {
  return text.trim();
}

function stamp(services: ChecklistServices): string {
  return toIso(services.clock.now());
}

/** Stops whatever is running, saving `leftOff` on that item when given. */
async function stopRunning(services: ChecklistServices, leftOff?: string): Promise<string | null> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  if (running === null) return null;
  const now = stamp(services);
  await repo.endSession(running.id, now);
  if (leftOff !== undefined) {
    await repo.updateItem(running.itemId, { leftOff: clean(leftOff) }, now);
  }
  return running.itemId;
}

export async function addItem(services: ChecklistServices, title: string): Promise<string | null> {
  const text = clean(title);
  if (text === '') return null;
  const repo = services.repositories.checklist;
  const now = stamp(services);
  const id = services.createId();
  await repo.insertItem({
    id,
    title: text,
    notes: '',
    status: 'open',
    waitingOn: '',
    leftOff: '',
    checkAt: null,
    later: false,
    position: await repo.nextItemPosition(),
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  });
  return id;
}

export async function renameItem(
  services: ChecklistServices,
  id: string,
  title: string,
): Promise<void> {
  const text = clean(title);
  if (text === '') return;
  await services.repositories.checklist.updateItem(id, { title: text }, stamp(services));
}

export async function setNotes(
  services: ChecklistServices,
  id: string,
  notes: string,
): Promise<void> {
  await services.repositories.checklist.updateItem(id, { notes }, stamp(services));
}

export async function setLeftOff(
  services: ChecklistServices,
  id: string,
  leftOff: string,
): Promise<void> {
  await services.repositories.checklist.updateItem(
    id,
    { leftOff: clean(leftOff) },
    stamp(services),
  );
}

/**
 * Makes an item Now. If another item is Now, it is stopped first and
 * `leftOffForCurrent` (when given) is saved as its "where I left off" note.
 * Starting a Waiting, Later, or Done item brings it back to the list.
 */
export async function startItem(
  services: ChecklistServices,
  id: string,
  leftOffForCurrent?: string,
): Promise<void> {
  const repo = services.repositories.checklist;
  const item = await repo.getItem(id);
  if (item === null) return;
  const running = await repo.runningSession();
  if (running?.itemId === id) return;
  await stopRunning(services, leftOffForCurrent);
  const now = stamp(services);
  if (item.status !== 'open' || item.later) {
    await repo.updateItem(
      id,
      { status: 'open', waitingOn: '', checkAt: null, later: false, completedAt: null },
      now,
    );
  }
  await repo.insertSession({
    id: services.createId(),
    itemId: id,
    startedAt: now,
    endedAt: null,
    blockEndsAt: null,
  });
}

/** Pauses the Now item without starting another. */
export async function pauseNow(services: ChecklistServices, leftOff?: string): Promise<void> {
  await stopRunning(services, leftOff);
}

export async function completeItem(services: ChecklistServices, id: string): Promise<void> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  const now = stamp(services);
  if (running?.itemId === id) await repo.endSession(running.id, now);
  await repo.updateItem(id, { status: 'done', completedAt: now, checkAt: null, later: false }, now);
}

/** Unticks a done item; it goes to the bottom of Up next. */
export async function reopenItem(services: ChecklistServices, id: string): Promise<void> {
  const repo = services.repositories.checklist;
  await repo.updateItem(
    id,
    { status: 'open', completedAt: null, later: false, position: await repo.nextItemPosition() },
    stamp(services),
  );
}

/**
 * Parks an item as blocked on something outside your control. Stops its clock.
 * `checkAtMs` is when to be reminded to look at it again; omit it for none.
 */
export async function markWaiting(
  services: ChecklistServices,
  id: string,
  waitingOn: string,
  leftOff?: string,
  checkAtMs?: number | null,
): Promise<void> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  const now = stamp(services);
  if (running?.itemId === id) await repo.endSession(running.id, now);
  await repo.updateItem(
    id,
    {
      status: 'waiting',
      waitingOn: clean(waitingOn),
      checkAt: checkAtMs === undefined || checkAtMs === null ? null : toIso(checkAtMs),
      later: false,
      completedAt: null,
      ...(leftOff === undefined ? {} : { leftOff: clean(leftOff) }),
    },
    now,
  );
}

/** The wait is over: back to the bottom of Up next, without starting it. */
export async function stopWaiting(services: ChecklistServices, id: string): Promise<void> {
  const repo = services.repositories.checklist;
  await repo.updateItem(
    id,
    {
      status: 'open',
      waitingOn: '',
      checkAt: null,
      later: false,
      position: await repo.nextItemPosition(),
    },
    stamp(services),
  );
}

/**
 * Sets a waiting item's next check-back time, or `null` for no more reminders.
 * The item stays waiting either way.
 */
export async function setCheckBack(
  services: ChecklistServices,
  id: string,
  atMs: number | null,
): Promise<void> {
  await services.repositories.checklist.updateItem(
    id,
    { checkAt: atMs === null ? null : toIso(atMs) },
    stamp(services),
  );
}

/** Parks an item in Later, at the bottom. If it was Now, its clock stops. */
export async function moveToLater(services: ChecklistServices, id: string): Promise<void> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  const now = stamp(services);
  if (running?.itemId === id) await repo.endSession(running.id, now);
  await repo.updateItem(
    id,
    { status: 'open', later: true, position: await repo.nextItemPosition() },
    now,
  );
}

/** Brings a Later item back to the bottom of Up next. */
export async function backToUpNext(services: ChecklistServices, id: string): Promise<void> {
  const repo = services.repositories.checklist;
  await repo.updateItem(
    id,
    { later: false, position: await repo.nextItemPosition() },
    stamp(services),
  );
}

// --- Idle ---

/**
 * The time away was not work: ends the session at the moment input stopped.
 * Does nothing if that session is no longer running. The end is never before
 * the start, so a cut can only remove time, never make it negative.
 */
export async function cutIdleTime(
  services: ChecklistServices,
  sessionId: string,
  idleSinceMs: number,
): Promise<void> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  if (running?.id !== sessionId) return;
  const start = parseIso(running.startedAt) ?? idleSinceMs;
  const end = Math.min(services.clock.now(), Math.max(start, idleSinceMs));
  await repo.endSession(running.id, toIso(end));
}

export async function deleteItem(services: ChecklistServices, id: string): Promise<void> {
  await services.repositories.checklist.deleteItem(id);
}

export async function clearDone(services: ChecklistServices): Promise<number> {
  return await services.repositories.checklist.deleteDoneItems();
}

/**
 * Applies a new order to a list of items (Up next, or Waiting). `orderedIds` is
 * the list after the move; the positions those items already held are reused,
 * so items in other lists keep their places.
 */
export async function reorderItems(
  services: ChecklistServices,
  orderedIds: readonly string[],
): Promise<void> {
  const repo = services.repositories.checklist;
  const snapshot = await repo.loadSnapshot();
  const wanted = new Set(orderedIds);
  const slots = snapshot.items
    .filter((item) => wanted.has(item.id))
    .map((item) => item.position)
    .sort((a, b) => a - b);
  // Duplicate positions would make the order ambiguous; spread them out.
  for (let index = 1; index < slots.length; index += 1) {
    if (slots[index]! <= slots[index - 1]!) slots[index] = slots[index - 1]! + 1;
  }
  await repo.setItemPositions(
    orderedIds.map((id, index) => ({ id, position: slots[index] ?? index })),
  );
}

/** Moves `id` to `toIndex` within `ids`, then saves that order. */
export async function moveItem(
  services: ChecklistServices,
  ids: readonly string[],
  id: string,
  toIndex: number,
): Promise<void> {
  const from = ids.indexOf(id);
  if (from === -1) return;
  const next = ids.filter((entry) => entry !== id);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, id);
  await reorderItems(services, next);
}

// --- Sub-items ---

export async function addSubItem(
  services: ChecklistServices,
  itemId: string,
  title: string,
): Promise<void> {
  const text = clean(title);
  if (text === '') return;
  const repo = services.repositories.checklist;
  await repo.insertSubItem({
    id: services.createId(),
    itemId,
    title: text,
    done: false,
    position: await repo.nextSubItemPosition(itemId),
    createdAt: stamp(services),
  });
}

export async function toggleSubItem(
  services: ChecklistServices,
  id: string,
  done: boolean,
): Promise<void> {
  await services.repositories.checklist.updateSubItem(id, { done });
}

export async function renameSubItem(
  services: ChecklistServices,
  id: string,
  title: string,
): Promise<void> {
  const text = clean(title);
  if (text === '') return;
  await services.repositories.checklist.updateSubItem(id, { title: text });
}

export async function deleteSubItem(services: ChecklistServices, id: string): Promise<void> {
  await services.repositories.checklist.deleteSubItem(id);
}

// --- Timebox ---

export const BLOCK_CHOICES = [15, 25, 50] as const;

/** Sets a block of `minutes` from now on the running session, or clears it with `null`. */
export async function setBlock(services: ChecklistServices, minutes: number | null): Promise<void> {
  const repo = services.repositories.checklist;
  const running = await repo.runningSession();
  if (running === null) return;
  const ends = minutes === null ? null : toIso(services.clock.now() + minutes * MINUTE_MS);
  await repo.setBlockEnd(running.id, ends);
}
