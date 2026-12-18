/**
 * Tauri implementation of the platform seam.
 *
 * The only module that imports the dialog, fs, and opener plugins.
 * Backup and export write to a path the user picked in a save dialog; the dialog
 * plugin grants that exact path to the filesystem plugin's runtime scope, so no
 * broad static filesystem scope is required (docs/TECH_STACK.md).
 */

import { ask, open, save } from '@tauri-apps/plugin-dialog';
import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  writeTextFile,
} from '@tauri-apps/plugin-fs';
import { register, unregister } from '@tauri-apps/plugin-global-shortcut';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { invoke } from '@tauri-apps/api/core';
import { appConfigDir } from '@tauri-apps/api/path';
import { getCurrentWindow, Window } from '@tauri-apps/api/window';
import { LogicalPosition, LogicalSize } from '@tauri-apps/api/dpi';
import { emit, listen } from '@tauri-apps/api/event';
import { currentWindowLabel, MAIN_WINDOW_LABEL, QUICK_ADD_LABEL, TASK_WIDGET_LABEL } from './env';
import {
  assertSafeExternalUrl,
  type ConfirmRequest,
  type NotificationRequest,
  type OpenedTextFile,
  type OpenTextFileRequest,
  type PlatformServices,
  type SaveTextFileRequest,
  type WidgetSize,
} from './services';

/** Event name carrying "something wrote to the database" between windows. */
const DATA_CHANGED_EVENT = 'waypoint://data-changed';

/** Sent by the tray menu's "Show/Hide widget" (src-tauri/src/lib.rs). */
const TOGGLE_WIDGET_EVENT = 'waypoint://toggle-widget';

/** Gap from the screen edge when the widget is first parked, in logical pixels. */
const WIDGET_MARGIN = 24;

async function taskWidget(): Promise<Window | null> {
  return await Window.getByLabel(TASK_WIDGET_LABEL);
}

export function createTauriPlatform(): PlatformServices {
  // Whether the widget has been given a position yet. Only the first show parks
  // it, so a later toggle leaves it wherever the user dragged it to.
  let parked = false;

  return {
    async openExternalUrl(url: string): Promise<void> {
      const safe = assertSafeExternalUrl(url);
      await openUrl(safe.toString());
    },

    async saveTextFile(request: SaveTextFileRequest): Promise<string | null> {
      const path = await save({
        title: 'Choose where to save',
        defaultPath: request.suggestedName,
        filters: [{ name: request.filterName, extensions: request.extensions }],
      });
      if (path === null) return null;
      // Absolute path from the dialog: pass it through unchanged and omit
      // baseDir, otherwise the runtime scope grant no longer matches.
      await writeTextFile(path, request.contents);
      return path;
    },

    async openTextFile(request: OpenTextFileRequest): Promise<OpenedTextFile | null> {
      const selected = await open({
        multiple: false,
        directory: false,
        filters: [{ name: request.filterName, extensions: request.extensions }],
      });
      if (typeof selected !== 'string') return null;
      const contents = await readTextFile(selected);
      return { path: selected, contents };
    },

    async confirm(request: ConfirmRequest): Promise<boolean> {
      return await ask(request.message, {
        title: request.title,
        kind: request.kind,
        okLabel: request.confirmLabel,
        cancelLabel: request.cancelLabel,
      });
    },

    async dataDirectory(): Promise<string> {
      return await appConfigDir();
    },

    async revealPath(path: string): Promise<void> {
      await revealItemInDir(path);
    },

    async focusMainWindow(): Promise<void> {
      const main = await Window.getByLabel(MAIN_WINDOW_LABEL);
      if (main === null) return;
      await main.show();
      await main.unminimize();
      await main.setFocus();
    },

    async registerGlobalShortcut(
      accelerator: string,
      onPressed: () => void,
    ): Promise<() => Promise<void>> {
      // The OS fires once on press and once on release; only the press acts.
      await register(accelerator, (event) => {
        if (event.state === 'Pressed') onPressed();
      });
      return async () => {
        await unregister(accelerator);
      };
    },

    /*
     * Declared in tauri.conf.json with `visible: false`, like the widget, so it
     * is shown rather than created and opens instantly.
     */
    async showQuickAdd(): Promise<void> {
      const quick = await Window.getByLabel(QUICK_ADD_LABEL);
      if (quick === null) return;
      await quick.center();
      await quick.show();
      await quick.setFocus();
    },

    async notify(request: NotificationRequest): Promise<boolean> {
      let granted = await isPermissionGranted();
      if (!granted) granted = (await requestPermission()) === 'granted';
      if (!granted) return false;
      // No sound name means a silent toast on Windows; "Default" is the quiet chime.
      sendNotification({
        title: request.title,
        body: request.body,
        ...(request.sound ? { sound: 'Default' } : {}),
      });
      return true;
    },

    async idleMs(): Promise<number | null> {
      return await invoke<number | null>('idle_ms');
    },

    async isAutostartEnabled(): Promise<boolean> {
      return await isEnabled();
    },

    async setAutostart(enabled: boolean): Promise<void> {
      if (enabled) await enable();
      else await disable();
    },

    async onWidgetToggleRequested(handler: () => void): Promise<() => void> {
      return await listen(TOGGLE_WIDGET_EVENT, () => {
        handler();
      });
    },

    /*
     * `AppConfig` rather than `AppData`, to match `dataDirectory()` above — on
     * Windows both resolve to the same Roaming folder, but the capability scope is
     * declared against `$APPCONFIG` and the two must agree.
     */
    async writeAppDataFile(relativePath: string, contents: string): Promise<void> {
      const lastSlash = relativePath.lastIndexOf('/');
      if (lastSlash > 0) {
        await mkdir(relativePath.slice(0, lastSlash), {
          baseDir: BaseDirectory.AppConfig,
          recursive: true,
        });
      }
      await writeTextFile(relativePath, contents, { baseDir: BaseDirectory.AppConfig });
    },

    async readAppDataFile(relativePath: string): Promise<string | null> {
      if (!(await exists(relativePath, { baseDir: BaseDirectory.AppConfig }))) return null;
      return await readTextFile(relativePath, { baseDir: BaseDirectory.AppConfig });
    },

    async listAppDataFiles(relativeDir: string): Promise<string[]> {
      if (!(await exists(relativeDir, { baseDir: BaseDirectory.AppConfig }))) return [];
      const entries = await readDir(relativeDir, { baseDir: BaseDirectory.AppConfig });
      return entries.filter((entry) => entry.isFile).map((entry) => entry.name);
    },

    async removeAppDataFile(relativePath: string): Promise<void> {
      await remove(relativePath, { baseDir: BaseDirectory.AppConfig });
    },

    /*
     * The widget is declared in tauri.conf.json with `visible: false`, so it is
     * shown and hidden rather than created and destroyed. That keeps its position
     * across a toggle, needs no window-creation permission, and cannot race with
     * a second show.
     */
    async showTaskWidget(): Promise<void> {
      const widget = await taskWidget();
      if (widget === null) return;
      if (!parked) {
        /*
         * Park it out of the way on first show. `screen` reports the CSS-pixel
         * size of the display this window is on, which is what LogicalPosition
         * expects, so no monitor query or DPI arithmetic is needed.
         */
        const size = await widget.outerSize();
        const scale = await widget.scaleFactor();
        const logical = size.toLogical(scale);
        const x = Math.max(0, window.screen.availWidth - logical.width - WIDGET_MARGIN);
        const y = Math.max(0, window.screen.availHeight - logical.height - WIDGET_MARGIN);
        await widget.setPosition(new LogicalPosition(x, y));
        parked = true;
      }
      await widget.show();
    },

    async hideTaskWidget(): Promise<void> {
      await (await taskWidget())?.hide();
    },

    async isTaskWidgetVisible(): Promise<boolean> {
      const widget = await taskWidget();
      if (widget === null) return false;
      return await widget.isVisible();
    },

    async resizeCurrentWindow(size: WidgetSize): Promise<void> {
      await getCurrentWindow().setSize(new LogicalSize(size.width, size.height));
    },

    async hideCurrentWindow(): Promise<void> {
      await getCurrentWindow().hide();
    },

    async announceDataChanged(): Promise<void> {
      await emit(DATA_CHANGED_EVENT, { from: currentWindowLabel() });
    },

    /*
     * `emit` broadcasts to every webview including the sender, so the payload
     * carries the sender's label and a window ignores its own announcement. The
     * window that made the change has already reloaded through its own action;
     * reacting again would be a wasted round trip to the database.
     */
    async onDataChanged(handler: () => void): Promise<() => void> {
      const self = currentWindowLabel();
      return await listen<{ from?: string | null }>(DATA_CHANGED_EVENT, (event) => {
        if (event.payload?.from === self) return;
        handler();
      });
    },
  };
}
