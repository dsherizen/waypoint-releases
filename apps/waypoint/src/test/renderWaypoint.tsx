/**
 * Mounts the real Waypoint against real SQLite running the real migration.
 * Only the operating system is faked (`recordingPlatform`), and the clock is
 * moved by hand.
 */

import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { sequentialIds } from '@shared/domain/ids';
import { createRecordingPlatform, type RecordingPlatform } from '@shared/test/recordingPlatform';
import { createTestDatabase, type TestDatabase } from '@shared/test/nodeSqlite';
import { manualClock, type ManualClock } from '@checklist/test/harness';
import {
  ChecklistProvider,
  loadChecklistData,
  type InitialChecklistData,
} from '@checklist/ui/context';
import { createWaypointServices, type WaypointServices } from '../services';
import { Shell } from '../ui/Shell';

/** The idle check polls this often in tests, instead of every 15 seconds. */
export const IDLE_POLL_MS_IN_TESTS = 20;

export interface WaypointHarness {
  db: TestDatabase;
  platform: RecordingPlatform;
  clock: ManualClock;
  services: WaypointServices;
  view: RenderResult;
  /** Unmounts and mounts again from the same database, as a restart would. */
  restart: () => Promise<void>;
  cleanup: () => void;
}

/** jsdom lacks matchMedia, which the theme hook needs. */
export function installBrowserStubs(): void {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  }
}

export function createServices(): {
  db: TestDatabase;
  platform: RecordingPlatform;
  clock: ManualClock;
  services: WaypointServices;
} {
  const db = createTestDatabase();
  const platform = createRecordingPlatform();
  const clock = manualClock();
  const services = createWaypointServices({ db, platform, clock, createId: sequentialIds('w') });
  return { db, platform, clock, services };
}

export async function renderWaypoint(
  options: { takenShortcuts?: string[] } = {},
): Promise<WaypointHarness> {
  installBrowserStubs();
  const { db, platform, clock, services } = createServices();
  for (const accelerator of options.takenShortcuts ?? []) platform.takenShortcuts.add(accelerator);

  let generation = 0;
  const tree = (initial: InitialChecklistData): ReactElement => (
    <ChecklistProvider key={generation} services={services} initial={initial}>
      <Shell services={services} idlePollMs={IDLE_POLL_MS_IN_TESTS} />
    </ChecklistProvider>
  );

  const view = render(tree(await loadChecklistData(services)));

  return {
    db,
    platform,
    clock,
    services,
    view,
    restart: async () => {
      generation += 1;
      view.rerender(tree(await loadChecklistData(services)));
    },
    cleanup: () => {
      view.unmount();
      db.close();
    },
  };
}
