import { describe, expect, it } from 'vitest';
import { boardToMarkdown } from './markdown';
import { deriveBoard, subItemProgress, WHILE_YOU_WAIT_COUNT } from './board';
import type { ChecklistSnapshot, Item, ItemStatus } from './types';

const T0 = Date.parse('2026-12-14T09:00:00.000Z');

function item(
  id: string,
  position: number,
  status: ItemStatus = 'open',
  extra: Partial<Item> = {},
): Item {
  return {
    id,
    title: `Item ${id}`,
    notes: '',
    status,
    waitingOn: '',
    leftOff: '',
    checkAt: null,
    later: false,
    position,
    createdAt: '2026-12-14T08:00:00.000Z',
    updatedAt: '2026-12-14T08:00:00.000Z',
    completedAt: status === 'done' ? `2026-12-14T08:0${position}:00.000Z` : null,
    ...extra,
  };
}

describe('the board', () => {
  const snapshot: ChecklistSnapshot = {
    items: [
      item('c', 2),
      item('a', 0),
      item('b', 1),
      item('d', 3),
      item('e', 4),
      item('w', 5, 'waiting', { waitingOn: 'Sam' }),
      item('x', 6, 'done'),
      item('y', 7, 'done'),
    ],
    subItems: [
      { id: 's2', itemId: 'b', title: 'two', done: false, position: 1, createdAt: '' },
      { id: 's1', itemId: 'b', title: 'one', done: true, position: 0, createdAt: '' },
    ],
    sessions: [
      {
        id: 'r',
        itemId: 'b',
        startedAt: new Date(T0).toISOString(),
        endedAt: null,
        blockEndsAt: null,
      },
      {
        id: 'old',
        itemId: 'a',
        startedAt: '2026-12-14T08:00:00.000Z',
        endedAt: '2026-12-14T08:30:00.000Z',
        blockEndsAt: null,
      },
    ],
  };

  const board = deriveBoard(snapshot, T0 + 10 * 60_000);

  it('makes the item with the running session Now', () => {
    expect(board.now?.item.id).toBe('b');
    expect(board.now?.spentMs).toBe(10 * 60_000);
  });

  it('lists the other open items in order, without Now', () => {
    expect(board.upNext.map((entry) => entry.item.id)).toEqual(['a', 'c', 'd', 'e']);
    expect(board.upNext[0]?.spentMs).toBe(30 * 60_000);
  });

  it('separates waiting and done, newest done first', () => {
    expect(board.waiting.map((entry) => entry.item.id)).toEqual(['w']);
    expect(board.done.map((entry) => entry.item.id)).toEqual(['y', 'x']);
  });

  it('offers the first few Up next items while you wait', () => {
    expect(board.whileYouWait).toHaveLength(WHILE_YOU_WAIT_COUNT);
    expect(board.whileYouWait.map((entry) => entry.item.id)).toEqual(['a', 'c', 'd']);
  });

  it('orders sub-items and reports progress', () => {
    expect(board.now?.subItems.map((sub) => sub.title)).toEqual(['one', 'two']);
    expect(subItemProgress(board.now?.subItems ?? [])).toBe('1/2');
    expect(subItemProgress([])).toBeNull();
  });

  it('exports as a Markdown checklist', () => {
    const markdown = boardToMarkdown(board, new Date(T0));
    expect(markdown).toContain('## Now\n\n- [ ] Item b (10m)\n  - [x] one\n  - [ ] two');
    expect(markdown).toContain('## Waiting\n\n- [ ] Item w\n  - Waiting on: Sam');
    expect(markdown).toContain('## Done\n\n- [x] Item y');
    expect(markdown).not.toMatch(/\n{3,}/);
  });
});

describe('Later', () => {
  it('holds parked open items in their own order, never offered while you wait', () => {
    const board = deriveBoard(
      {
        items: [
          item('l2', 0, 'open', { later: true }),
          item('a', 1),
          item('l1', 2, 'open', { later: true }),
          item('w', 3, 'waiting'),
        ],
        subItems: [],
        sessions: [],
      },
      T0,
    );
    expect(board.upNext.map((entry) => entry.item.id)).toEqual(['a']);
    expect(board.later.map((entry) => entry.item.id)).toEqual(['l2', 'l1']);
    expect(board.whileYouWait.map((entry) => entry.item.id)).toEqual(['a']);
  });

  it('is exported to Markdown under its own heading', () => {
    const board = deriveBoard(
      { items: [item('l', 0, 'open', { later: true })], subItems: [], sessions: [] },
      T0,
    );
    expect(boardToMarkdown(board, new Date(T0))).toContain('## Later\n\n- [ ] Item l');
  });
});
