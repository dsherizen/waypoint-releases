import { useEffect } from 'react';
import type { ThemePreference } from '../domain/theme';

/**
 * Applies the theme preference to the document root.
 *
 * `system` follows the OS setting and keeps following it while the app is open,
 * so changing the OS theme takes effect immediately.
 */
export function useAppliedTheme(preference: ThemePreference): void {
  useEffect(() => {
    const root = document.documentElement;

    if (preference !== 'system') {
      root.dataset.theme = preference;
      return;
    }

    const query = window.matchMedia('(prefers-color-scheme: light)');
    const apply = (): void => {
      root.dataset.theme = query.matches ? 'light' : 'dark';
    };

    apply();
    query.addEventListener('change', apply);
    return () => {
      query.removeEventListener('change', apply);
    };
  }, [preference]);
}
