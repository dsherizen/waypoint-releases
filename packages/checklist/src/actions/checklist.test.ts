import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOUR_MS, MINUTE_MS } from '@shared/domain/time';
import { dueAlerts } from '../domain/alerts';
import { deriveBoard } from '../domain/board';
import { DEFAULT_SETTINGS } from '../data/settingsRepository';
import { createChecklistHarness, type ChecklistHarness } from '../test/harness';
import {
  addItem,
  addSubItem,
  backToUpNext,
  clearDone,
  completeItem,
  cutIdleTime,
  deleteItem,
  markWaiting,
  moveItem,
  moveToLater,
  pauseNow,
  renameItem,
  reopenItem,
  setBlock,
  setNotes,
  startItem,
  stopWaiting,
  toggleSubItem,
} from './checklist';

let h: ChecklistHarness;

beforeEach(() => {
  h = createChecklistHarness();
});
afterEach(() => {
  h.db.close();
});

async function board(services = h.services) {
  return deriveBoard(await services.repositories.checklist.loadSnapshot(), h.clock.now());
}

async function add(title: string): Promise<string> {
  const id = await addItem(h.services, title);
  if (id === null) throw new Error('not added');
  return id;
}

describe('adding and editing', () => {
  it('adds items to the bottom of Up next, ignoring blank titles', async () => {
    await add('Write proposal');
    await add('  Call bank  ');
    expect(await addItem(h.services, '   ')).toBeNull();
    const b = await board();
    expect(b.upNext.map((e) => e.item.title)).toEqual(['Write proposal', 'Call bank']);
  });

  it('renames (not to blank) and saves notes', async () => {
    const id = await add('Draft');
    await renameItem(h.services, id, 'Draft v2');
    await renameItem(h.services, id, '  ');
    await setNotes(h.services, id, 'link: example');
    const item = (await board()).upNext[0]?.item;
    expect(item?.title).toBe('Draft v2');
    expect(item?.notes).toBe('link: example');
  });

  it('adds and ticks sub-items', async () => {
    const id = await add('Taxes');
    await addSubItem(h.services, id, 'Find W-2');
    await addSubItem(h.services, id, 'Fill form');
    const subs = (await board()).upNext[0]!.subItems;
    await toggleSubItem(h.services, subs[0]!.id, true);
    const after = (await board()).upNext[0]!.subItems;
    expect(after.map((s) => [s.title, s.done])).toEqual([
      ['Find W-2', true],
      ['Fill form', false],
    ]);
  });

  it('reorders Up next by drag result', async () => {
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');
    await moveItem(h.services, [a, b, c], c, 0);
    expect((await board()).upNext.map((e) => e.item.title)).toEqual(['C', 'A', 'B']);
    await moveItem(h.services, [c, a, b], c, 2);
    expect((await board()).upNext.map((e) => e.item.title)).toEqual(['A', 'B', 'C']);
  });

  it('deletes an item with its steps and time', async () => {
    const id = await add('Gone');
    await addSubItem(h.services, id, 'step');
    await startItem(h.services, id);
    await deleteItem(h.services, id);
    const snapshot = await h.services.repositories.checklist.loadSnapshot();
    expect(snapshot).toEqual({ items: [], subItems: [], sessions: [] });
  });
});

describe('Now and switching', () => {
  it('starting an item makes it Now and tracks time from timestamps', async () => {
    const id = await add('Focus');
    await startItem(h.services, id);
    h.clock.advanceMinutes(12);
    const b = await board();
    expect(b.now?.item.id).toBe(id);
    expect(b.now?.spentMs).toBe(12 * 60_000);
  });

  it('keeps only one Now item; switching stops the first and saves where you left off', async () => {
    const a = await add('A');
    const b = await add('B');
    await startItem(h.services, a);
    h.clock.advanceMinutes(10);
    await startItem(h.services, b, '  halfway through section 2 ');
    h.clock.advanceMinutes(5);

    const view = await board();
    expect(view.now?.item.id).toBe(b);
    const left = view.upNext.find((e) => e.item.id === a)!;
    expect(left.item.leftOff).toBe('halfway through section 2');
    expect(left.spentMs).toBe(10 * 60_000);
    expect(left.running).toBeNull();
    expect(view.now?.spentMs).toBe(5 * 60_000);
  });

  it('starting the Now item again does nothing', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    await startItem(h.services, a);
    const snapshot = await h.services.repositories.checklist.loadSnapshot();
    expect(snapshot.sessions).toHaveLength(1);
  });

  it('pausing stops the clock and leaves nothing in Now', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    h.clock.advanceMinutes(7);
    await pauseNow(h.services, 'need coffee');
    h.clock.advanceMinutes(60);
    const view = await board();
    expect(view.now).toBeNull();
    expect(view.upNext[0]?.spentMs).toBe(7 * 60_000);
    expect(view.upNext[0]?.item.leftOff).toBe('need coffee');
  });

  it('the running clock survives a restart', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    h.clock.advanceMinutes(90);
    const after = await board(h.restart());
    expect(after.now?.item.id).toBe(a);
    expect(after.now?.spentMs).toBe(90 * 60_000);
  });
});

describe('Waiting', () => {
  it('parks the Now item, stops its clock, and offers the next items', async () => {
    const a = await add('Send contract');
    await add('B');
    await add('C');
    await startItem(h.services, a);
    h.clock.advanceMinutes(15);
    await markWaiting(h.services, a, ' Legal sign-off ', 'sent v3');

    const view = await board();
    expect(view.now).toBeNull();
    expect(view.waiting.map((e) => [e.item.title, e.item.waitingOn, e.item.leftOff])).toEqual([
      ['Send contract', 'Legal sign-off', 'sent v3'],
    ]);
    expect(view.waiting[0]?.spentMs).toBe(15 * 60_000);
    expect(view.whileYouWait.map((e) => e.item.title)).toEqual(['B', 'C']);
  });

  it('back to list puts it at the bottom of Up next', async () => {
    const a = await add('A');
    await add('B');
    await markWaiting(h.services, a, 'Sam');
    await stopWaiting(h.services, a);
    const view = await board();
    expect(view.waiting).toHaveLength(0);
    expect(view.upNext.map((e) => [e.item.title, e.item.waitingOn])).toEqual([
      ['B', ''],
      ['A', ''],
    ]);
  });

  it('starting a waiting item brings it back as Now', async () => {
    const a = await add('A');
    await markWaiting(h.services, a, 'Sam');
    await startItem(h.services, a);
    const view = await board();
    expect(view.now?.item.id).toBe(a);
    expect(view.now?.item.status).toBe('open');
    expect(view.waiting).toHaveLength(0);
  });
});

describe('Done', () => {
  it('completing Now stops the clock and moves it to Done', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    h.clock.advanceMinutes(20);
    await completeItem(h.services, a);
    h.clock.advanceMinutes(20);
    const view = await board();
    expect(view.now).toBeNull();
    expect(view.done[0]?.item.id).toBe(a);
    expect(view.done[0]?.spentMs).toBe(20 * 60_000);
  });

  it('reopening goes back to the bottom of Up next', async () => {
    const a = await add('A');
    await add('B');
    await completeItem(h.services, a);
    await reopenItem(h.services, a);
    expect((await board()).upNext.map((e) => e.item.title)).toEqual(['B', 'A']);
  });

  it('clear done removes only done items', async () => {
    const a = await add('A');
    await add('B');
    await addSubItem(h.services, a, 'step');
    await completeItem(h.services, a);
    expect(await clearDone(h.services)).toBe(1);
    const view = await board();
    expect(view.done).toHaveLength(0);
    expect(view.upNext.map((e) => e.item.title)).toEqual(['B']);
  });
});

describe('timebox', () => {
  it('sets and clears a block on the running session only', async () => {
    await setBlock(h.services, 25);
    const a = await add('A');
    await startItem(h.services, a);
    await setBlock(h.services, 25);
    let running = (await board()).now?.running;
    expect(running?.blockEndsAt).toBe(new Date(h.clock.now() + 25 * 60_000).toISOString());
    await setBlock(h.services, null);
    running = (await board()).now?.running;
    expect(running?.blockEndsAt).toBeNull();
  });
});

describe('settings', () => {
  it('persists theme and falls back on bad values', async () => {
    const settings = h.services.repositories.settings;
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({
      alertSound: true,
      idleMinutes: 10,
      quickAddShortcut: 'Ctrl+Alt+Z',
    });
    await settings.save({
      theme: 'dark',
      widgetExpanded: true,
      alertSound: false,
      idleMinutes: 30,
      quickAddShortcut: '',
    });
    expect(await h.restart().repositories.settings.load()).toEqual({
      theme: 'dark',
      widgetExpanded: true,
      alertSound: false,
      idleMinutes: 30,
      quickAddShortcut: '',
    });
    await h.db.execute("UPDATE settings SET value = 'purple' WHERE key = 'theme'");
    await h.db.execute("UPDATE settings SET value = '7' WHERE key = 'idleMinutes'");
    const fallen = await settings.load();
    expect(fallen.theme).toBe('system');
    expect(fallen.idleMinutes).toBe(10);
  });
});

describe('check-back times', () => {
  it('are stored on a waiting item, come due, and clear when it leaves Waiting', async () => {
    const id = await add('Contract');
    await markWaiting(h.services, id, 'Legal', undefined, h.clock.now() + HOUR_MS);
    expect(
      dueAlerts(await h.services.repositories.checklist.loadSnapshot(), h.clock.now()),
    ).toEqual([]);

    h.clock.advanceMinutes(60);
    const alerts = dueAlerts(await h.services.repositories.checklist.loadSnapshot(), h.clock.now());
    expect(alerts.map((alert) => alert.title)).toEqual(['Check back: Contract']);
    expect(alerts[0]!.body).toBe('Waiting on Legal.');

    await stopWaiting(h.services, id);
    const item = await h.services.repositories.checklist.getItem(id);
    expect(item?.checkAt).toBeNull();
    expect(
      dueAlerts(await h.services.repositories.checklist.loadSnapshot(), h.clock.now()),
    ).toEqual([]);
  });

  it('are cleared by starting the item, and absent without a choice', async () => {
    const id = await add('Invoice');
    await markWaiting(h.services, id, 'Client', undefined, h.clock.now() + MINUTE_MS);
    await startItem(h.services, id);
    expect((await h.services.repositories.checklist.getItem(id))?.checkAt).toBeNull();

    await markWaiting(h.services, id, 'Client');
    expect((await h.services.repositories.checklist.getItem(id))?.checkAt).toBeNull();
  });
});

describe('Later', () => {
  it('parks items below Up next, in the order they arrive, and brings them back to the bottom', async () => {
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');
    await moveToLater(h.services, b);
    await moveToLater(h.services, a);
    let state = await board();
    expect(state.upNext.map((entry) => entry.item.title)).toEqual(['C']);
    expect(state.later.map((entry) => entry.item.title)).toEqual(['B', 'A']);

    await moveItem(h.services, [b, a], a, 0);
    state = await board();
    expect(state.later.map((entry) => entry.item.title)).toEqual(['A', 'B']);
    expect(state.upNext.map((entry) => entry.item.title)).toEqual(['C']);

    await backToUpNext(h.services, b);
    state = await board();
    expect(state.upNext.map((entry) => entry.item.title)).toEqual(['C', 'B']);
    expect(state.later.map((entry) => entry.item.title)).toEqual(['A']);
    expect(c).toBeTruthy();
  });

  it('stops the clock when the Now item moves to Later, and starting it brings it back', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    h.clock.advanceMinutes(5);
    await moveToLater(h.services, a);
    let state = await board();
    expect(state.now).toBeNull();
    expect(state.later[0]?.spentMs).toBe(5 * MINUTE_MS);

    await startItem(h.services, a);
    state = await board();
    expect(state.now?.item.id).toBe(a);
    expect(state.later).toEqual([]);
    expect(state.now?.item.later).toBe(false);
  });

  it('is left by marking waiting, and done items reopen to Up next', async () => {
    const a = await add('A');
    await moveToLater(h.services, a);
    await markWaiting(h.services, a, 'Sam');
    expect((await h.services.repositories.checklist.getItem(a))?.later).toBe(false);

    const b = await add('B');
    await moveToLater(h.services, b);
    await completeItem(h.services, b);
    await reopenItem(h.services, b);
    expect((await board()).upNext.map((entry) => entry.item.title)).toEqual(['B']);
  });
});

describe('the idle cut', () => {
  it('ends the session at the moment input stopped', async () => {
    const a = await add('A');
    await startItem(h.services, a);
    const session = await h.services.repositories.checklist.runningSession();
    const idleSince = h.clock.now() + 20 * MINUTE_MS;
    h.clock.advanceMinutes(45);
    await cutIdleTime(h.services, session!.id, idleSince);

    const state = await board();
    expect(state.now).toBeNull();
    expect(state.upNext[0]?.spentMs).toBe(20 * MINUTE_MS);
  });

  it('never ends before the start, and leaves a newer session alone', async () => {
    const a = await add('A');
    const b = await add('B');
    await startItem(h.services, a);
    const first = await h.services.repositories.checklist.runningSession();
    h.clock.advanceMinutes(10);
    await cutIdleTime(h.services, first!.id, h.clock.now() - HOUR_MS);
    expect((await board()).upNext.find((entry) => entry.item.id === a)?.spentMs).toBe(0);

    await startItem(h.services, b);
    h.clock.advanceMinutes(10);
    await cutIdleTime(h.services, first!.id, h.clock.now() - MINUTE_MS);
    expect((await board()).now?.item.id).toBe(b);
  });
});
