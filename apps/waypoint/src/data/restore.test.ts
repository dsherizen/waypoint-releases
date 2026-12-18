import { afterEach, describe, expect, it } from 'vitest';
import { addItem, addSubItem, startItem } from '@checklist/actions/checklist';
import { createServices } from '../test/renderWaypoint';
import { buildWaypointBackup, serializeWaypointBackup } from './backup';
import { restoreWaypointBackup, validateWaypointBackup } from './restore';

let close: (() => void) | null = null;
afterEach(() => {
  close?.();
  close = null;
});

async function seeded() {
  const harness = createServices();
  close = () => {
    harness.db.close();
  };
  const id = await addItem(harness.services, 'Write proposal');
  await addSubItem(harness.services, id!, 'Outline');
  await startItem(harness.services, id!);
  await harness.services.repositories.settings.save({ theme: 'light' });
  return harness;
}

describe('backup and restore', () => {
  it('round-trips every table', async () => {
    const { services, db } = await seeded();
    const text = serializeWaypointBackup(
      await buildWaypointBackup(db, { exportedAtMs: services.clock.now(), appVersion: 'test' }),
    );
    const before = await services.repositories.checklist.loadSnapshot();

    await addItem(services, 'Added after the backup');
    const check = validateWaypointBackup(text);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.counts).toEqual([
      { table: 'settings', count: 1 },
      { table: 'items', count: 1 },
      { table: 'sub_items', count: 1 },
      { table: 'work_sessions', count: 1 },
    ]);

    expect(await restoreWaypointBackup(db, check.envelope)).toEqual({
      status: 'restored',
      total: 4,
    });
    expect(await services.repositories.checklist.loadSnapshot()).toEqual(before);
    expect((await services.repositories.settings.load()).theme).toBe('light');
  });

  it('refuses a backup from the old Waypoint without touching anything', () => {
    const check = validateWaypointBackup(
      JSON.stringify({
        format: 'waypoint-backup',
        version: 1,
        exportedAt: '2026-08-01T00:00:00Z',
        tables: {},
      }),
    );
    expect(check.ok).toBe(false);
    if (check.ok) return;
    expect(check.problems[0]).toMatch(/old Waypoint/);
  });

  it('refuses junk, unknown tables, and non-row data', () => {
    expect(validateWaypointBackup('not json').ok).toBe(false);
    const envelope = (tables: unknown): string =>
      JSON.stringify({
        format: 'waypoint-checklist-backup',
        version: 1,
        exportedAt: '2026-12-14T00:00:00Z',
        tables,
      });
    expect(validateWaypointBackup(envelope({ focus_sessions: [] })).ok).toBe(false);
    expect(validateWaypointBackup(envelope({ items: [[1, 2]] })).ok).toBe(false);
    expect(validateWaypointBackup(envelope({ items: 'x' })).ok).toBe(false);
  });

  it('puts the previous data back when a restore fails part-way', async () => {
    const { services, db } = await seeded();
    const envelope = await buildWaypointBackup(db, { exportedAtMs: 0, appVersion: 'test' });
    const before = await services.repositories.checklist.loadSnapshot();
    db.failNext('INSERT INTO sub_items');
    const outcome = await restoreWaypointBackup(db, envelope);
    expect(outcome.status).toBe('failed-rolled-back');
    expect(await services.repositories.checklist.loadSnapshot()).toEqual(before);
  });

  it('restores a version 1 backup, from before check-back and Later', async () => {
    const { services, db } = await seeded();
    const v2 = await buildWaypointBackup(db, {
      exportedAtMs: services.clock.now(),
      appVersion: 't',
    });
    expect(v2.version).toBe(2);
    const v1 = {
      ...v2,
      version: 1,
      tables: {
        ...v2.tables,
        items: (v2.tables['items'] as Array<Record<string, unknown>>).map(
          ({ check_at: _c, later: _l, ...rest }) => rest,
        ),
      },
    };
    const check = validateWaypointBackup(JSON.stringify(v1));
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect((await restoreWaypointBackup(db, check.envelope)).status).toBe('restored');
    const [item] = (await services.repositories.checklist.loadSnapshot()).items;
    expect(item).toMatchObject({ title: 'Write proposal', checkAt: null, later: false });
  });

  it('refuses a backup from a newer Waypoint', () => {
    const check = validateWaypointBackup(
      JSON.stringify({
        format: 'waypoint-checklist-backup',
        version: 3,
        exportedAt: '2026-12-14T09:00:00.000Z',
        tables: {},
      }),
    );
    expect(check).toEqual({
      ok: false,
      problems: ['That backup is from a newer Waypoint. Install the newest version to restore it.'],
    });
  });
});
