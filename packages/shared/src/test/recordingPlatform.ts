/**
 * Test-only `PlatformServices` that records what the application asked the OS to
 * do, so tests can assert on opened URLs, dialogs, and written files
 * without touching the real system.
 */

import type {
  NotificationRequest,
  ConfirmRequest,
  OpenTextFileRequest,
  OpenedTextFile,
  PlatformServices,
  SaveTextFileRequest,
  WidgetSize,
} from '../platform/services';
import { assertSafeExternalUrl } from '../platform/services';

export interface RecordingPlatform extends PlatformServices {
  openedUrls: string[];
  savedFiles: SaveTextFileRequest[];
  confirmations: ConfirmRequest[];
  revealedPaths: string[];
  /** Files written under the app data folder, keyed by relative path. */
  appFiles: Map<string, string>;
  /** How many times the main window was asked to come to the front. */
  focusRequests: number;

  /** Make the next save dialog behave as if the user cancelled. */
  cancelNextSave: boolean;
  /** Contents the next open dialog should return, or `null` to cancel. */
  nextOpenedFile: OpenedTextFile | null;
  /** What `confirm` should answer. Defaults to declining, the safe choice. */
  confirmAnswer: boolean;
  /** Directory reported as the data location. */
  directory: string;

  /** Whether the task widget is currently shown. */
  widgetVisible: boolean;
  /** Sizes the widget asked for, oldest first. */
  widgetSizes: WidgetSize[];
  /** How many times this window hid itself. */
  hidSelfCount: number;
  /** How many cross-window change announcements were sent. */
  announcements: number;
  /** Fires every registered `onDataChanged` handler, as the other window would. */
  emitDataChanged(): void;

  /** Registered global shortcuts and their handlers. */
  shortcuts: Map<string, () => void>;
  /** Accelerators `registerGlobalShortcut` should reject, as if taken. */
  takenShortcuts: Set<string>;
  /** How many times the quick-add window was shown. */
  quickAddShown: number;
  notifications: NotificationRequest[];
  /** What `idleMs` reports. */
  idle: number | null;
  autostart: boolean;
  /** Fires the tray's "Show/Hide widget", as the tray menu would. */
  emitWidgetToggle(): void;
}

export function createRecordingPlatform(): RecordingPlatform {
  const dataChangedHandlers = new Set<() => void>();
  const toggleHandlers = new Set<() => void>();

  const platform: RecordingPlatform = {
    openedUrls: [],
    savedFiles: [],
    confirmations: [],
    revealedPaths: [],
    appFiles: new Map<string, string>(),
    focusRequests: 0,
    cancelNextSave: false,
    nextOpenedFile: null,
    confirmAnswer: false,
    directory: 'C:\\Users\\test\\AppData\\Roaming\\app.waypoint.checklist',
    widgetVisible: false,
    widgetSizes: [],
    hidSelfCount: 0,
    announcements: 0,
    shortcuts: new Map<string, () => void>(),
    takenShortcuts: new Set<string>(),
    quickAddShown: 0,
    notifications: [],
    idle: 0,
    autostart: false,

    openExternalUrl(url: string): Promise<void> {
      const safe = assertSafeExternalUrl(url);
      platform.openedUrls.push(safe.toString());
      return Promise.resolve();
    },

    saveTextFile(request: SaveTextFileRequest): Promise<string | null> {
      if (platform.cancelNextSave) {
        platform.cancelNextSave = false;
        return Promise.resolve(null);
      }
      platform.savedFiles.push(request);
      return Promise.resolve(`${platform.directory}\\${request.suggestedName}`);
    },

    openTextFile(_request: OpenTextFileRequest): Promise<OpenedTextFile | null> {
      const file = platform.nextOpenedFile;
      platform.nextOpenedFile = null;
      return Promise.resolve(file);
    },

    confirm(request: ConfirmRequest): Promise<boolean> {
      platform.confirmations.push(request);
      return Promise.resolve(platform.confirmAnswer);
    },

    dataDirectory(): Promise<string> {
      return Promise.resolve(platform.directory);
    },

    revealPath(path: string): Promise<void> {
      platform.revealedPaths.push(path);
      return Promise.resolve();
    },

    focusMainWindow(): Promise<void> {
      platform.focusRequests += 1;
      return Promise.resolve();
    },

    registerGlobalShortcut(
      accelerator: string,
      onPressed: () => void,
    ): Promise<() => Promise<void>> {
      if (platform.takenShortcuts.has(accelerator)) {
        return Promise.reject(new Error(`${accelerator} is already in use.`));
      }
      platform.shortcuts.set(accelerator, onPressed);
      return Promise.resolve(() => {
        platform.shortcuts.delete(accelerator);
        return Promise.resolve();
      });
    },

    showQuickAdd(): Promise<void> {
      platform.quickAddShown += 1;
      return Promise.resolve();
    },

    notify(request: NotificationRequest): Promise<boolean> {
      platform.notifications.push(request);
      return Promise.resolve(true);
    },

    idleMs(): Promise<number | null> {
      return Promise.resolve(platform.idle);
    },

    isAutostartEnabled(): Promise<boolean> {
      return Promise.resolve(platform.autostart);
    },

    setAutostart(enabled: boolean): Promise<void> {
      platform.autostart = enabled;
      return Promise.resolve();
    },

    onWidgetToggleRequested(handler: () => void): Promise<() => void> {
      toggleHandlers.add(handler);
      return Promise.resolve(() => {
        toggleHandlers.delete(handler);
      });
    },

    emitWidgetToggle(): void {
      for (const handler of toggleHandlers) handler();
    },

    writeAppDataFile(relativePath: string, contents: string): Promise<void> {
      platform.appFiles.set(relativePath, contents);
      return Promise.resolve();
    },

    readAppDataFile(relativePath: string): Promise<string | null> {
      return Promise.resolve(platform.appFiles.get(relativePath) ?? null);
    },

    listAppDataFiles(relativeDir: string): Promise<string[]> {
      const prefix = `${relativeDir}/`;
      const names = [...platform.appFiles.keys()]
        .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
        .map((path) => path.slice(prefix.length));
      return Promise.resolve(names);
    },

    removeAppDataFile(relativePath: string): Promise<void> {
      platform.appFiles.delete(relativePath);
      return Promise.resolve();
    },

    showTaskWidget(): Promise<void> {
      platform.widgetVisible = true;
      return Promise.resolve();
    },

    hideTaskWidget(): Promise<void> {
      platform.widgetVisible = false;
      return Promise.resolve();
    },

    isTaskWidgetVisible(): Promise<boolean> {
      return Promise.resolve(platform.widgetVisible);
    },

    resizeCurrentWindow(size: WidgetSize): Promise<void> {
      platform.widgetSizes.push(size);
      return Promise.resolve();
    },

    hideCurrentWindow(): Promise<void> {
      platform.hidSelfCount += 1;
      return Promise.resolve();
    },

    announceDataChanged(): Promise<void> {
      platform.announcements += 1;
      return Promise.resolve();
    },

    onDataChanged(handler: () => void): Promise<() => void> {
      dataChangedHandlers.add(handler);
      return Promise.resolve(() => {
        dataChangedHandlers.delete(handler);
      });
    },

    emitDataChanged(): void {
      for (const handler of dataChangedHandlers) handler();
    },
  };

  return platform;
}
