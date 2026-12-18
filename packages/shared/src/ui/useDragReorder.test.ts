import { describe, expect, it } from 'vitest';
import { edgeScrollStep, indexAfterDrop, slotAt } from './useDragReorder';

/**
 * The geometry of a drag. jsdom performs no layout, so the component tests can
 * only carry a row to either end of a list; where a pointer lands *between*
 * rows is decided here, on plain numbers.
 */

// Three 40px rows with 4px gaps, starting 100px down the viewport.
const rows = [
  { top: 100, bottom: 140 },
  { top: 144, bottom: 184 },
  { top: 188, bottom: 228 },
];

describe('slotAt', () => {
  it('is the top slot above the first row and in its upper half', () => {
    expect(slotAt(rows, 0)).toBe(0);
    expect(slotAt(rows, 119)).toBe(0);
  });

  it('turns over at a row’s midpoint, not at its edge', () => {
    expect(slotAt(rows, 121)).toBe(1);
    expect(slotAt(rows, 163)).toBe(1);
    expect(slotAt(rows, 165)).toBe(2);
  });

  it('is the bottom slot in the last row’s lower half and anywhere below it', () => {
    expect(slotAt(rows, 209)).toBe(3);
    expect(slotAt(rows, 5000)).toBe(3);
  });

  it('has one slot for an empty list', () => {
    expect(slotAt([], 50)).toBe(0);
  });
});

describe('indexAfterDrop', () => {
  it('lands on the slot itself when moving up', () => {
    expect(indexAfterDrop(2, 0)).toBe(0);
  });

  it('lands one short of the slot when moving down, the row having left a gap', () => {
    expect(indexAfterDrop(0, 3)).toBe(2);
  });

  it('goes nowhere from the slots on either side of the row', () => {
    expect(indexAfterDrop(1, 1)).toBe(1);
    expect(indexAfterDrop(1, 2)).toBe(1);
  });
});

describe('edgeScrollStep', () => {
  it('holds still in the middle of the viewport', () => {
    expect(edgeScrollStep(300, 100, 500)).toBe(0);
  });

  it('scrolls up near the top and down near the bottom', () => {
    expect(edgeScrollStep(110, 100, 500)).toBeLessThan(0);
    expect(edgeScrollStep(490, 100, 500)).toBeGreaterThan(0);
  });

  it('goes faster the deeper into the edge the pointer is, up to a limit', () => {
    const nudge = edgeScrollStep(470, 100, 500);
    const pinned = edgeScrollStep(500, 100, 500);
    expect(pinned).toBeGreaterThan(nudge);
    // Past the edge is no faster than at it: the pointer has left the window.
    expect(edgeScrollStep(900, 100, 500)).toBe(pinned);
  });

  it('keeps a calm middle even in a viewport one row tall', () => {
    expect(edgeScrollStep(128, 100, 156)).toBe(0);
  });

  it('does nothing for a viewport with no height', () => {
    expect(edgeScrollStep(10, 0, 0)).toBe(0);
  });
});
