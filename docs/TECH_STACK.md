# Technical Stack Notes

## Required foundation

- Tauri 2
- React
- TypeScript in strict mode
- Vite
- SQLite through the official Tauri SQL plugin

Use mutually compatible current stable versions. Do not hard-code a version merely because it appears in this planning kit.

## Official references

- Create a Tauri project: <https://v2.tauri.app/start/create-project/>
- Tauri prerequisites: <https://v2.tauri.app/start/prerequisites/>
- SQL plugin: <https://v2.tauri.app/plugin/sql/>
- SQL JavaScript API: <https://v2.tauri.app/reference/javascript/sql/>
- Tauri permissions: <https://v2.tauri.app/security/permissions/>

Verify details against these sources while implementing.

## Platform expectations

The MVP should be cross-platform by architecture. Build and fully test the current development platform first.

On Windows, verify:

- Rust toolchain.
- Microsoft C++ Build Tools with Desktop development with C++.
- WebView2.
- A supported Node.js release.

On macOS, verify:

- Xcode command-line tools.
- Rust toolchain.
- A supported Node.js release.

Do not introduce Electron as a fallback.

## Persistence

- Store the SQLite database in the application-local data directory.
- Use a `sqlite:` path supported by the official plugin.
- Add the minimum required Tauri capabilities and permissions.
- Do not grant broad filesystem scope merely to simplify export.
- Use explicit user-selected destinations for backup and Markdown export.

## Layout

```
packages/shared     generic infrastructure: SQL seam, platform seam, time, ids, theme, Modal, drag-reorder, styles
packages/checklist  the product: domain (board, time tracking, markdown), repositories, actions, UI, widget
apps/waypoint       composition: services, backup/restore, auto-backup, shell, settings; src-tauri (Rust, migrations)
```

`packages/shared` imports nothing above it. `packages/checklist` imports `@shared` only. eslint
`no-restricted-imports` enforces both rules.

## Desktop integration

Official plugins only, plus one small command:

| Need | How |
|---|---|
| Quick-add hotkey | `tauri-plugin-global-shortcut`, registered by the main window through the platform seam. It shows the hidden `quick` window. |
| Alerts | `tauri-plugin-notification`. On Windows, no sound name means a silent toast; `Default` is the quiet chime. |
| Start with Windows | `tauri-plugin-autostart`, launched with `--autostart`. The main window is declared hidden and shown at start-up unless that flag is present. |
| One copy at a time | `tauri-plugin-single-instance`. A second launch shows the existing window. |
| Tray | Tauri's built-in `tray-icon` feature. "Show/Hide widget" emits `waypoint://toggle-widget` to the main window, which owns the widget's placement. |
| Idle time | The `idle_ms` command in `lib.rs`: `GetLastInputInfo` on Windows (via `windows-sys`), `None` elsewhere. |

Closing the main window hides it, so the main webview keeps running and sends alerts. Only the main
window sends notifications and runs the idle check, so nothing is sent twice.

## Frontend

- Plain React state and one context (`ChecklistProvider`). There's no router and no state library.
- All three windows (`main`, `task` for the widget, `quick` for quick add) load the same bundle.
  `main.tsx` mounts the app, the widget, or the quick-add box based on the window label.
- Timers derive elapsed time from stored timestamps. The ticker only triggers re-renders.

## Testing

- Domain: time tracking, board derivation (including Later), Markdown, check-back times, due alerts,
  and the idle check.
- Persistence and rules: actions against real SQLite (`node:sqlite`) running the real migration.
- Backup validation, round-trip, and rollback.
- UI workflows and the widget in jsdom with Testing Library. Only the OS is faked
  (`recordingPlatform`).
