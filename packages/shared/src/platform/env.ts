/**
 * Runtime detection.
 *
 * The application needs the Tauri runtime for its database and file access. When
 * the bundle is opened in a plain browser (`npm run dev` without the desktop
 * shell) the UI says so plainly instead of showing controls that cannot work.
 */

interface TauriGlobals {
  __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: unknown } } };
}

export function isTauriRuntime(): boolean {
  return (globalThis as TauriGlobals).__TAURI_INTERNALS__ !== undefined;
}

/** Window labels declared in `src-tauri/tauri.conf.json`. */
export const MAIN_WINDOW_LABEL = 'main';
export const TASK_WIDGET_LABEL = 'task';
export const QUICK_ADD_LABEL = 'quick';

/**
 * Which window this bundle is running in.
 *
 * Both windows load the same bundle, so the entry point branches on this to
 * decide whether to mount the full application or the task widget. Read from the
 * injected metadata rather than through `@tauri-apps/api`, because it is needed
 * synchronously before the first render and must not throw outside Tauri.
 */
export function currentWindowLabel(): string | null {
  const label = (globalThis as TauriGlobals).__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
  return typeof label === 'string' ? label : null;
}

export const APP_VERSION = '2.2.0';
