/**
 * Waypoint's composition root. Persistence, the OS, the clock, and id
 * generation all arrive through this one object, so tests can substitute any
 * of it. It satisfies the checklist package's `ChecklistServices`.
 */

import { systemClock, type Clock } from '@shared/domain/time';
import { newId } from '@shared/domain/ids';
import type { SqlDatabase } from '@shared/data/sql';
import { openTauriDatabase } from '@shared/data/tauriSql';
import type { PlatformServices } from '@shared/platform/services';
import { createTauriPlatform } from '@shared/platform/tauriPlatform';
import {
  createChecklistRepository,
  type ChecklistRepository,
} from '@checklist/data/checklistRepository';
import {
  createSettingsRepository,
  type SettingsRepository,
} from '@checklist/data/settingsRepository';
import type { ChecklistServices } from '@checklist/services';

/**
 * Must match `DB_URL` in `src-tauri/src/lib.rs` and `plugins.sql.preload` in
 * `tauri.conf.json` exactly: the plugin keys its migrations by this string.
 * The old instrument database, `waypoint.db`, sits untouched beside it.
 */
export const DB_URL = 'sqlite:checklist.db';

export interface WaypointServices extends ChecklistServices {
  repositories: {
    checklist: ChecklistRepository;
    settings: SettingsRepository;
  };
  /** The open database itself: backup reads tables verbatim. */
  db: SqlDatabase;
  platform: PlatformServices;
  clock: Clock;
  createId: () => string;
}

export interface BootstrapOptions {
  db: SqlDatabase;
  platform: PlatformServices;
  clock?: Clock;
  createId?: () => string;
}

export function createWaypointServices(options: BootstrapOptions): WaypointServices {
  return {
    repositories: {
      checklist: createChecklistRepository(options.db),
      settings: createSettingsRepository(options.db),
    },
    db: options.db,
    platform: options.platform,
    clock: options.clock ?? systemClock,
    createId: options.createId ?? (() => newId()),
  };
}

export async function bootstrapWaypoint(): Promise<WaypointServices> {
  const db = await openTauriDatabase(DB_URL);
  return createWaypointServices({ db, platform: createTauriPlatform() });
}
