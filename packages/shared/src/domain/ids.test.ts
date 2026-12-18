import { describe, expect, it } from 'vitest';
import { newId, sequentialIds } from './ids';

describe('newId', () => {
  it('produces a version 4 UUID', () => {
    const id = newId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('does not repeat across many calls', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newId()));
    expect(ids.size).toBe(2000);
  });

  it('sets the version and variant bits even from an all-zero source', () => {
    const id = newId(() => new Uint8Array(16));
    expect(id).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('sets them correctly from an all-ones source too', () => {
    const id = newId(() => new Uint8Array(16).fill(0xff));
    expect(id).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('refuses a random source that returns too few bytes', () => {
    expect(() => newId(() => new Uint8Array(4))).toThrow(/too few bytes/);
  });
});

describe('sequentialIds', () => {
  it('generates stable identifiers for tests', () => {
    const next = sequentialIds('cp');
    expect(next()).toBe('cp-0001');
    expect(next()).toBe('cp-0002');
  });
});
