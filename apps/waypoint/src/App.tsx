import { useEffect, useState, type ReactNode } from 'react';
import { isTauriRuntime } from '@shared/platform/env';
import { describeError, reportFailure } from '@shared/platform/logger';
import {
  ChecklistProvider,
  loadChecklistData,
  type InitialChecklistData,
} from '@checklist/ui/context';
import { bootstrapWaypoint, type WaypointServices } from './services';
import { runDailyAutoBackup } from './actions/autoBackup';
import { Shell } from './ui/Shell';

type Boot =
  | { phase: 'loading' }
  | { phase: 'needs-desktop' }
  | { phase: 'failed'; message: string }
  | { phase: 'ready'; services: WaypointServices; initial: InitialChecklistData };

export function App(): ReactNode {
  const [boot, setBoot] = useState<Boot>({ phase: 'loading' });

  useEffect(() => {
    if (!isTauriRuntime()) {
      setBoot({ phase: 'needs-desktop' });
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const services = await bootstrapWaypoint();
        const initial = await loadChecklistData(services);
        if (!cancelled) setBoot({ phase: 'ready', services, initial });
        // Not awaited: today's backup writes itself in the background.
        void runDailyAutoBackup(services);
      } catch (error) {
        reportFailure('start application', error);
        if (!cancelled) setBoot({ phase: 'failed', message: describeError(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  switch (boot.phase) {
    case 'loading':
      return (
        <div className="boot">
          <p className="muted">Opening your list…</p>
        </div>
      );
    case 'needs-desktop':
      return (
        <div className="boot">
          <h1 className="boot__title">Waypoint runs as a desktop application</h1>
          <p className="muted">Start it with:</p>
          <p className="mono">npm run waypoint:dev</p>
        </div>
      );
    case 'failed':
      return (
        <div className="boot">
          <h1 className="boot__title">Waypoint could not start</h1>
          <p className="muted">{boot.message}</p>
          <p className="small muted">
            If another copy of Waypoint is open, close it and start again.
          </p>
        </div>
      );
    case 'ready':
      return (
        <ChecklistProvider services={boot.services} initial={boot.initial}>
          <Shell services={boot.services} />
        </ChecklistProvider>
      );
  }
}
