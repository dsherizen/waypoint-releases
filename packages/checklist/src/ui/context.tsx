/**
 * The checklist's live state, shared by the main window and the widget.
 *
 * Each window holds its own copy of the snapshot (they are separate webviews),
 * so every change is written, re-read, and announced to the other window, which
 * re-reads too. The board is derived on render from the snapshot and the clock.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { describeError, reportFailure } from '@shared/platform/logger';
import { useAppliedTheme } from '@shared/ui/useAppliedTheme';
import { useTicker } from '@shared/ui/useTicker';
import { deriveBoard, type Board } from '../domain/board';
import type { ChecklistSnapshot } from '../domain/types';
import type { Settings } from '../data/settingsRepository';
import type { ChecklistServices } from '../services';

export interface ChecklistContextValue {
  services: ChecklistServices;
  /** What is stored, as last read. Alerts are derived from it. */
  snapshot: ChecklistSnapshot;
  board: Board;
  nowMs: number;
  settings: Settings;
  /** A one-line message for the status bar, or `null`. */
  status: string | null;
  setStatus: (status: string | null) => void;
  /** Runs an action, then re-reads and tells the other window. Failures become the status. */
  run: (label: string, action: (services: ChecklistServices) => Promise<unknown>) => Promise<void>;
  saveSettings: (patch: Partial<Settings>) => Promise<void>;
  /** Re-reads everything from the database. */
  reload: () => Promise<void>;
}

const ChecklistContext = createContext<ChecklistContextValue | null>(null);

export interface InitialChecklistData {
  snapshot: ChecklistSnapshot;
  settings: Settings;
}

export async function loadChecklistData(
  services: ChecklistServices,
): Promise<InitialChecklistData> {
  const [snapshot, settings] = await Promise.all([
    services.repositories.checklist.loadSnapshot(),
    services.repositories.settings.load(),
  ]);
  return { snapshot, settings };
}

export function ChecklistProvider({
  services,
  initial,
  initialStatus = null,
  children,
}: {
  services: ChecklistServices;
  initial: InitialChecklistData;
  initialStatus?: string | null;
  children: ReactNode;
}): ReactNode {
  const [snapshot, setSnapshot] = useState(initial.snapshot);
  const [settings, setSettings] = useState(initial.settings);
  const [status, setStatus] = useState<string | null>(initialStatus);

  useAppliedTheme(settings.theme);

  const running = snapshot.sessions.some((session) => session.endedAt === null);
  // A check-back time still to come must flip to "due" without a click.
  const checkPending = snapshot.items.some(
    (item) => item.status === 'waiting' && item.checkAt !== null,
  );
  const tick = useTicker(running || checkPending, running ? 1000 : 30_000);
  // The ticker is wall-clock; the injected clock is the truth (tests fix it).
  const nowMs = useMemo(() => {
    void tick;
    return services.clock.now();
  }, [services.clock, tick]);
  const board = useMemo(() => deriveBoard(snapshot, nowMs), [snapshot, nowMs]);

  const reload = useCallback(async () => {
    const fresh = await loadChecklistData(services);
    setSnapshot(fresh.snapshot);
    setSettings(fresh.settings);
  }, [services]);

  const run = useCallback(
    async (label: string, action: (s: ChecklistServices) => Promise<unknown>) => {
      try {
        await action(services);
        setStatus(null);
      } catch (error) {
        reportFailure(label, error);
        setStatus(`Could not ${label}: ${describeError(error)}`);
      }
      try {
        await reload();
        await services.platform.announceDataChanged();
      } catch (error) {
        reportFailure('reload the checklist', error);
      }
    },
    [services, reload],
  );

  const saveSettings = useCallback(
    async (patch: Partial<Settings>) => {
      try {
        setSettings(await services.repositories.settings.save(patch));
        await services.platform.announceDataChanged();
      } catch (error) {
        reportFailure('save settings', error);
        setStatus(`Could not save settings: ${describeError(error)}`);
      }
    },
    [services],
  );

  // The other window wrote something: re-read.
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    void services.platform
      .onDataChanged(() => {
        void reload().catch((error: unknown) => {
          reportFailure('reload after a change in the other window', error);
        });
      })
      .then((stop) => {
        if (cancelled) stop();
        else unsubscribe = stop;
      })
      .catch((error: unknown) => {
        reportFailure('listen for changes', error);
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [services, reload]);

  const value = useMemo<ChecklistContextValue>(
    () => ({
      services,
      snapshot,
      board,
      nowMs,
      settings,
      status,
      setStatus,
      run,
      saveSettings,
      reload,
    }),
    [services, snapshot, board, nowMs, settings, status, run, saveSettings, reload],
  );

  return <ChecklistContext.Provider value={value}>{children}</ChecklistContext.Provider>;
}

export function useChecklist(): ChecklistContextValue {
  const value = useContext(ChecklistContext);
  if (value === null) throw new Error('useChecklist must be used inside ChecklistProvider.');
  return value;
}
