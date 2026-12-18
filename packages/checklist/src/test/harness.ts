/** Test-only services: real SQLite with the real schema, a clock you move by hand. */

import { sequentialIds } from '@shared/domain/ids';
import { MINUTE_MS, type Clock } from '@shared/domain/time';
import { createTestDatabase, type TestDatabase } from '@shared/test/nodeSqlite';
import { createRecordingPlatform, type RecordingPlatform } from '@shared/test/recordingPlatform';
import { createChecklistRepository } from '../data/checklistRepository';
import { createSettingsRepository } from '../data/settingsRepository';
import type { ChecklistServices } from '../services';

export interface ManualClock extends Clock {
  set(ms: number): void;
  advanceMinutes(minutes: number): void;
}

export function manualClock(startMs = Date.parse('2026-12-14T09:00:00.000Z')): ManualClock {
  let now = startMs;
  return {
    now: () => now,
    set: (ms) => {
      now = ms;
    },
    advanceMinutes: (minutes) => {
      now += minutes * MINUTE_MS;
    },
  };
}

export interface ChecklistHarness {
  db: TestDatabase;
  clock: ManualClock;
  platform: RecordingPlatform;
  services: ChecklistServices;
  /** Fresh services over the same database, as after an app restart. */
  restart: () => ChecklistServices;
}

export function createChecklistHarness(): ChecklistHarness {
  const db = createTestDatabase();
  const clock = manualClock();
  const platform = createRecordingPlatform();
  const ids = sequentialIds('t');
  const make = (): ChecklistServices => ({
    repositories: {
      checklist: createChecklistRepository(db),
      settings: createSettingsRepository(db),
    },
    platform,
    clock,
    createId: ids,
  });
  return { db, clock, platform, services: make(), restart: make };
}
