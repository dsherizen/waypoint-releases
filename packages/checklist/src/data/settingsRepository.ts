/**
 * Preferences, as a key/value table parsed defensively: a bad value falls back
 * to the default instead of stopping the app from starting.
 */

import { asText, type SqlDatabase } from '@shared/data/sql';
import { isThemePreference, type ThemePreference } from '@shared/domain/theme';
import { DEFAULT_IDLE_MINUTES, IDLE_CHOICES } from '../domain/alerts';

export const DEFAULT_QUICK_ADD_SHORTCUT = 'Ctrl+Alt+Z';

export interface Settings {
  theme: ThemePreference;
  /** Whether the widget's full list is expanded. */
  widgetExpanded: boolean;
  /** Whether alerts make the system's quiet notification sound. */
  alertSound: boolean;
  /** Minutes without input before the idle check asks; 0 turns it off. */
  idleMinutes: number;
  /** The system-wide quick-add shortcut; empty turns it off. */
  quickAddShortcut: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  widgetExpanded: false,
  alertSound: true,
  idleMinutes: DEFAULT_IDLE_MINUTES,
  quickAddShortcut: DEFAULT_QUICK_ADD_SHORTCUT,
};

function parseIdleMinutes(value: string | undefined): number {
  const minutes = Number(value);
  return (IDLE_CHOICES as readonly number[]).includes(minutes)
    ? minutes
    : DEFAULT_SETTINGS.idleMinutes;
}

function parseShortcut(value: string | undefined): string {
  if (value === undefined) return DEFAULT_SETTINGS.quickAddShortcut;
  const text = value.trim();
  return text.length <= 64 ? text : DEFAULT_SETTINGS.quickAddShortcut;
}

export interface SettingsRepository {
  load(): Promise<Settings>;
  save(patch: Partial<Settings>): Promise<Settings>;
}

export function createSettingsRepository(db: SqlDatabase): SettingsRepository {
  const load = async (): Promise<Settings> => {
    const rows = await db.select<Record<string, unknown>>('SELECT key, value FROM settings');
    const values = new Map(rows.map((row) => [asText(row['key']), asText(row['value'])]));
    const theme = values.get('theme');
    return {
      theme: isThemePreference(theme) ? theme : DEFAULT_SETTINGS.theme,
      widgetExpanded: values.get('widgetExpanded') === 'true',
      alertSound: values.get('alertSound') !== 'false',
      idleMinutes: parseIdleMinutes(values.get('idleMinutes')),
      quickAddShortcut: parseShortcut(values.get('quickAddShortcut')),
    };
  };

  return {
    load,
    async save(patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        await db.execute(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          [key, String(value)],
        );
      }
      return await load();
    },
  };
}
