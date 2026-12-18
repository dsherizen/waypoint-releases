/** Theme, alerts, quick add, start with Windows, backups, export, and where the data lives. */

import { useEffect, useId, useState, type ReactNode } from 'react';
import { IDLE_CHOICES } from '@checklist/domain/alerts';
import { DEFAULT_QUICK_ADD_SHORTCUT } from '@checklist/data/settingsRepository';
import { THEME_PREFERENCES, type ThemePreference } from '@shared/domain/theme';
import { describeError, reportFailure } from '@shared/platform/logger';
import { Modal } from '@shared/ui/Modal';
import { useChecklist } from '@checklist/ui/context';
import { exportBackup, exportMarkdown, restoreFromFile } from '../actions/files';
import type { WaypointServices } from '../services';

const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export function SettingsDialog({
  services,
  onClose,
}: {
  services: WaypointServices;
  onClose: () => void;
}): ReactNode {
  const { settings, saveSettings, setStatus, reload } = useChecklist();
  const [directory, setDirectory] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState(settings.quickAddShortcut);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const shortcutId = useId();

  useEffect(() => {
    void services.platform
      .isAutostartEnabled()
      .then(setAutostart)
      .catch((error: unknown) => {
        reportFailure('check Start with Windows', error);
      });
  }, [services]);

  const changeAutostart = async (enabled: boolean): Promise<void> => {
    try {
      await services.platform.setAutostart(enabled);
      setAutostart(await services.platform.isAutostartEnabled());
    } catch (error) {
      reportFailure('change Start with Windows', error);
      setMessage(`Could not change Start with Windows: ${describeError(error)}`);
    }
  };

  useEffect(() => {
    void services.platform
      .dataDirectory()
      .then(setDirectory)
      .catch((error: unknown) => {
        reportFailure('find the data folder', error);
      });
  }, [services]);

  const act = async (label: string, action: () => Promise<string | null>): Promise<void> => {
    try {
      const result = await action();
      if (result !== null) {
        setMessage(result);
        setStatus(result);
      }
    } catch (error) {
      reportFailure(label, error);
      setMessage(`Could not ${label}: ${describeError(error)}`);
    }
  };

  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="settings">
        <section className="settings__group">
          <h3 className="settings__heading">Theme</h3>
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {THEME_PREFERENCES.map((theme) => (
              <button
                key={theme}
                type="button"
                role="radio"
                aria-checked={settings.theme === theme}
                className={settings.theme === theme ? 'segmented__opt is-on' : 'segmented__opt'}
                onClick={() => {
                  void saveSettings({ theme });
                }}
              >
                {THEME_LABELS[theme]}
              </button>
            ))}
          </div>
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">Alerts</h3>
          <label className="check-line">
            <input
              type="checkbox"
              className="check"
              checked={settings.alertSound}
              onChange={(event) => {
                void saveSettings({ alertSound: event.target.checked });
              }}
            />
            Play a quiet sound with check-back and block-over alerts
          </label>
          <p className="muted small" id={`${shortcutId}-idle`}>
            Idle check: when the timer is running and there is no typing or clicking for this long,
            ask on return whether it was work.
          </p>
          <div className="segmented" role="radiogroup" aria-labelledby={`${shortcutId}-idle`}>
            {IDLE_CHOICES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                role="radio"
                aria-checked={settings.idleMinutes === minutes}
                className={
                  settings.idleMinutes === minutes ? 'segmented__opt is-on' : 'segmented__opt'
                }
                onClick={() => {
                  void saveSettings({ idleMinutes: minutes });
                }}
              >
                {minutes === 0 ? 'Off' : `${minutes} min`}
              </button>
            ))}
          </div>
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">Quick add and start-up</h3>
          <form
            className="settings__row"
            onSubmit={(event) => {
              event.preventDefault();
              void saveSettings({ quickAddShortcut: shortcut.trim() });
            }}
          >
            <div className="field">
              <label htmlFor={shortcutId}>Quick add shortcut (empty turns it off)</label>
              <input
                id={shortcutId}
                className="mono"
                value={shortcut}
                placeholder={DEFAULT_QUICK_ADD_SHORTCUT}
                onChange={(event) => {
                  setShortcut(event.target.value);
                }}
              />
            </div>
            <button
              type="submit"
              className="btn btn--small"
              disabled={shortcut.trim() === settings.quickAddShortcut}
            >
              Save shortcut
            </button>
          </form>
          <label className="check-line">
            <input
              type="checkbox"
              className="check"
              checked={autostart === true}
              disabled={autostart === null}
              onChange={(event) => {
                void changeAutostart(event.target.checked);
              }}
            />
            Start with Windows (in the tray)
          </label>
          <p className="muted small">
            Closing the window keeps Waypoint in the tray so alerts still arrive. Quit from the tray
            icon.
          </p>
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">Backup and export</h3>
          <p className="muted small">
            A backup is written automatically once a day to the backups folder (last 14 kept).
          </p>
          <div className="settings__buttons">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void act('save a backup', () => exportBackup(services));
              }}
            >
              Save backup…
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void act('restore the backup', async () => {
                  const result = await restoreFromFile(services);
                  await reload();
                  await services.platform.announceDataChanged();
                  return result;
                });
              }}
            >
              Restore backup…
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void act('export Markdown', () => exportMarkdown(services));
              }}
            >
              Export as Markdown…
            </button>
          </div>
          {message !== null && (
            <p className="small" role="status">
              {message}
            </p>
          )}
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">Data</h3>
          <p className="muted small">
            Everything stays on this computer in <span className="mono">checklist.db</span>
            {directory !== null && (
              <>
                {' '}
                in <span className="mono">{directory}</span>
              </>
            )}
            .
          </p>
          {directory !== null && (
            <button
              type="button"
              className="btn btn--small"
              onClick={() => {
                void act('open the data folder', async () => {
                  await services.platform.revealPath(directory);
                  return null;
                });
              }}
            >
              Open data folder
            </button>
          )}
        </section>
      </div>
    </Modal>
  );
}
