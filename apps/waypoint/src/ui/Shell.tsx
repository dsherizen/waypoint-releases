/**
 * The main window's frame: title bar, the checklist, and a status line. It also
 * owns what lives as long as the app does: the quick-add hotkey, the tray's
 * widget toggle, and alerts.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { reportFailure } from '@shared/platform/logger';
import { Alerts } from '@checklist/ui/Alerts';
import { ChecklistView } from '@checklist/ui/ChecklistView';
import { useChecklist } from '@checklist/ui/context';
import type { WaypointServices } from '../services';
import { SettingsDialog } from './SettingsDialog';

export function Shell({
  services,
  idlePollMs,
}: {
  services: WaypointServices;
  /** Tests shorten the idle poll. */
  idlePollMs?: number;
}): ReactNode {
  const { status, setStatus, settings } = useChecklist();
  const shortcut = settings.quickAddShortcut;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [widgetShown, setWidgetShown] = useState(false);

  const checkWidget = useCallback(() => {
    void services.platform
      .isTaskWidgetVisible()
      .then(setWidgetShown)
      .catch((error: unknown) => {
        reportFailure('check the widget', error);
      });
  }, [services]);

  // The widget can hide itself, so re-check whenever this window gets focus.
  useEffect(() => {
    checkWidget();
    window.addEventListener('focus', checkWidget);
    return () => {
      window.removeEventListener('focus', checkWidget);
    };
  }, [checkWidget]);

  // The quick-add hotkey, re-registered whenever the setting changes.
  useEffect(() => {
    if (shortcut === '') return;
    let release: (() => Promise<void>) | null = null;
    let cancelled = false;
    services.platform
      .registerGlobalShortcut(shortcut, () => {
        void services.platform.showQuickAdd().catch((error: unknown) => {
          reportFailure('open quick add', error);
        });
      })
      .then((unregister) => {
        if (cancelled) void unregister();
        else release = unregister;
      })
      .catch((error: unknown) => {
        reportFailure('register the quick-add shortcut', error);
        if (!cancelled) {
          setStatus(
            `The quick-add shortcut ${shortcut} could not be set. Another app may use it; choose another in Settings.`,
          );
        }
      });
    return () => {
      cancelled = true;
      void release?.().catch((error: unknown) => {
        reportFailure('release the quick-add shortcut', error);
      });
    };
  }, [services, shortcut, setStatus]);

  const toggleWidget = useCallback(async (): Promise<void> => {
    try {
      if (await services.platform.isTaskWidgetVisible()) {
        await services.platform.hideTaskWidget();
        setWidgetShown(false);
      } else {
        await services.platform.showTaskWidget();
        setWidgetShown(true);
      }
    } catch (error) {
      reportFailure('toggle the widget', error);
      setStatus('Could not show the widget.');
    }
  }, [services, setStatus]);

  // The tray menu's "Show/Hide widget".
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    void services.platform
      .onWidgetToggleRequested(() => {
        void toggleWidget();
      })
      .then((stop) => {
        if (cancelled) stop();
        else unsubscribe = stop;
      })
      .catch((error: unknown) => {
        reportFailure('listen to the tray', error);
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [services, toggleWidget]);

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="wordmark">Waypoint</h1>
        <div className="topbar__actions">
          <button
            type="button"
            className="btn btn--ghost btn--small"
            aria-pressed={widgetShown}
            onClick={() => {
              void toggleWidget();
            }}
          >
            {widgetShown ? 'Hide widget' : 'Show widget'}
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => {
              setSettingsOpen(true);
            }}
          >
            Settings
          </button>
        </div>
      </header>
      <main className="content">
        <ChecklistView />
      </main>
      <Alerts {...(idlePollMs === undefined ? {} : { idlePollMs })} />
      {status !== null && (
        <div className="status" role="status">
          <span>{status}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Dismiss"
            onClick={() => {
              setStatus(null);
            }}
          >
            ×
          </button>
        </div>
      )}
      {settingsOpen && (
        <SettingsDialog
          services={services}
          onClose={() => {
            setSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
}
