/**
 * The platform seam.
 *
 * External links, file dialogs, windows, and path lookup are declared here as
 * an interface so the UI never imports a Tauri module directly and component
 * tests can substitute a recording implementation.
 */

export interface SaveTextFileRequest {
  /** Pre-filled name shown in the save dialog. */
  suggestedName: string;
  contents: string;
  filterName: string;
  /** Extensions without a leading dot, e.g. `['json']`. */
  extensions: string[];
}

export interface OpenedTextFile {
  path: string;
  contents: string;
}

export interface OpenTextFileRequest {
  filterName: string;
  extensions: string[];
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  kind: 'warning' | 'info';
}

/** A Windows notification. */
export interface NotificationRequest {
  title: string;
  body: string;
  /** Play the system's quiet notification sound; otherwise silent. */
  sound: boolean;
}

/** Window sizes the task widget asks for as it expands and collapses. */
export interface WidgetSize {
  width: number;
  height: number;
}

export interface PlatformServices {
  /** Opens an `https:` or `http:` URL in the user's browser. Rejects anything else. */
  openExternalUrl(url: string): Promise<void>;
  /** Returns the chosen path, or `null` if the user cancelled. */
  saveTextFile(request: SaveTextFileRequest): Promise<string | null>;
  /** Returns the file's path and contents, or `null` if the user cancelled. */
  openTextFile(request: OpenTextFileRequest): Promise<OpenedTextFile | null>;
  confirm(request: ConfirmRequest): Promise<boolean>;
  /** Absolute path of the directory holding the SQLite database. */
  dataDirectory(): Promise<string>;
  /** Opens the containing folder in the system file manager. */
  revealPath(path: string): Promise<void>;

  /** Brings the main window to the front, restoring it if minimised. */
  focusMainWindow(): Promise<void>;

  // --- Things that reach you outside the window ---

  /**
   * Registers a system-wide shortcut and resolves to an unregister function.
   * Rejects when the combination is invalid or taken by another application.
   */
  registerGlobalShortcut(accelerator: string, onPressed: () => void): Promise<() => Promise<void>>;
  /** Shows the small quick-add window (label `quick`) and focuses it. */
  showQuickAdd(): Promise<void>;
  /** Sends a notification, asking for permission the first time. Resolves `false` if refused. */
  notify(request: NotificationRequest): Promise<boolean>;
  /** Milliseconds since the last keyboard or mouse input anywhere, or `null` if unknown. */
  idleMs(): Promise<number | null>;
  /** Whether Waypoint starts when you sign in to Windows. */
  isAutostartEnabled(): Promise<boolean>;
  setAutostart(enabled: boolean): Promise<void>;
  /** Subscribes to the tray's "Show/Hide widget". Resolves to an unsubscribe function. */
  onWidgetToggleRequested(handler: () => void): Promise<() => void>;

  // --- Files inside the app's own data folder, written without a dialog ---
  // Exists for the automatic daily backup, which must not interrupt anyone.
  // The static filesystem scope is confined to the `backups` folder, so this
  // is not a general write path (src-tauri/capabilities/default.json).

  /** Writes `relativePath` under the app data directory, creating folders on the way. */
  writeAppDataFile(relativePath: string, contents: string): Promise<void>;
  /** Reads `relativePath` under the app data directory, or `null` when it does not exist. */
  readAppDataFile(relativePath: string): Promise<string | null>;
  /** Names of the files directly inside `relativeDir`, or `[]` when it does not exist. */
  listAppDataFiles(relativeDir: string): Promise<string[]>;
  removeAppDataFile(relativePath: string): Promise<void>;

  // --- The always-on-top task widget (a second window, label `task`) ---

  /** Shows the widget, parking it in the bottom-right corner the first time. */
  showTaskWidget(): Promise<void>;
  hideTaskWidget(): Promise<void>;
  isTaskWidgetVisible(): Promise<boolean>;
  /** Resizes the window this code is running in. The widget grows as it expands. */
  resizeCurrentWindow(size: WidgetSize): Promise<void>;
  /** Hides the window this code is running in. The widget dismisses itself. */
  hideCurrentWindow(): Promise<void>;

  /**
   * Announces that stored data changed, so the other window can reload.
   *
   * The two windows are separate webviews with separate memory, sharing only the
   * database, so neither sees the other's writes without being told.
   */
  announceDataChanged(): Promise<void>;
  /** Subscribes to that announcement. Resolves to an unsubscribe function. */
  onDataChanged(handler: () => void): Promise<() => void>;
}

/** Raised when a platform capability is not available in the current runtime. */
export class PlatformUnavailableError extends Error {
  constructor(capability: string) {
    super(`${capability} needs the desktop application. Start it with "npm run waypoint:dev".`);
    this.name = 'PlatformUnavailableError';
  }
}

/**
 * Guards every URL before it reaches the opener, so a value that somehow reached
 * settings cannot become a `javascript:` or `file:` navigation.
 */
export function assertSafeExternalUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('That is not a valid web address.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https addresses can be opened.');
  }
  return parsed;
}
