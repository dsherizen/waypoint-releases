/**
 * Alerts and the idle check. Mounted once, in the main window only, which stays
 * alive in the tray when closed, so the widget never sends a second copy.
 *
 * - Check-back and block-over alerts go out as notifications, each once. A
 *   check-back also brings the widget up, where it asks what to do. The
 *   context's ticker re-renders while a timer runs or a check-back is pending,
 *   which is when one can come due.
 * - The idle check polls the time since the last input while the timer runs.
 *   On return after the threshold, it asks whether the time away was work.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatApproximateSpan, formatTime, toIso } from '@shared/domain/time';
import { reportFailure } from '@shared/platform/logger';
import { Modal } from '@shared/ui/Modal';
import { cutIdleTime } from '../actions/checklist';
import { dueAlerts, IDLE_AT_REST, stepIdle, type IdleWatch } from '../domain/alerts';
import { useChecklist } from './context';

export const IDLE_POLL_MS = 15_000;

function useNotifications(): void {
  const { snapshot, nowMs, settings, services } = useChecklist();
  const sent = useRef(new Set<string>());

  useEffect(() => {
    for (const alert of dueAlerts(snapshot, nowMs)) {
      if (sent.current.has(alert.key)) continue;
      sent.current.add(alert.key);
      void services.platform
        .notify({ title: alert.title, body: alert.body, sound: settings.alertSound })
        .catch((error: unknown) => {
          reportFailure('send a notification', error);
        });
      if (alert.kind === 'check') {
        // Shown without taking keyboard focus: the widget is declared `focus: false`.
        void services.platform.showTaskWidget().catch((error: unknown) => {
          reportFailure('bring up the widget', error);
        });
      }
    }
  }, [snapshot, nowMs, settings.alertSound, services]);
}

interface Away {
  sessionId: string;
  sinceMs: number;
  backMs: number;
}

function useIdleWatch(pollMs: number): [Away | null, () => void] {
  const { snapshot, settings, services } = useChecklist();
  const [away, setAway] = useState<Away | null>(null);
  const watch = useRef<IdleWatch>(IDLE_AT_REST);
  const runningId = snapshot.sessions.find((session) => session.endedAt === null)?.id ?? null;
  const minutes = settings.idleMinutes;

  useEffect(() => {
    watch.current = IDLE_AT_REST;
    if (runningId === null || minutes <= 0) return;
    let cancelled = false;
    const poll = async (): Promise<void> => {
      const idleMs = await services.platform.idleMs();
      if (cancelled) return;
      const nowMs = services.clock.now();
      const step = stepIdle(watch.current, {
        nowMs,
        idleMs,
        thresholdMinutes: minutes,
        runningSessionId: runningId,
      });
      watch.current = step.watch;
      if (step.ask !== null) {
        setAway({ ...step.ask, backMs: nowMs });
        await services.platform.focusMainWindow();
      }
    };
    const handle = window.setInterval(() => {
      poll().catch((error: unknown) => {
        reportFailure('check for time away', error);
      });
    }, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [runningId, minutes, pollMs, services]);

  return [
    away,
    () => {
      setAway(null);
    },
  ];
}

export function Alerts({ idlePollMs = IDLE_POLL_MS }: { idlePollMs?: number }): ReactNode {
  useNotifications();
  const { board, run } = useChecklist();
  const [away, dismiss] = useIdleWatch(idlePollMs);

  const now = board.now;
  if (away === null || now === null || now.running?.id !== away.sessionId) return null;

  return (
    <Modal title={`Were you working on “${now.item.title}”?`} onClose={dismiss}>
      <div className="prompt">
        <p className="muted">
          No typing or clicking from {formatTime(toIso(away.sinceMs))} to{' '}
          {formatTime(toIso(away.backMs))} ({formatApproximateSpan(away.backMs - away.sinceMs)}).
        </p>
        <div className="prompt__actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              dismiss();
              void run('cut the time away', (s) => cutIdleTime(s, away.sessionId, away.sinceMs));
            }}
          >
            Cut it
          </button>
          <button type="button" className="btn btn--primary" autoFocus onClick={dismiss}>
            Keep the time
          </button>
        </div>
      </div>
    </Modal>
  );
}
