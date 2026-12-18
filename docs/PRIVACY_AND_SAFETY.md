# Privacy and safety

- **Local only.** Everything is stored in `checklist.db` in the app's data folder. There's no
  account, server, sync, integration, or telemetry.
- **No network.** The CSP allows only `'self'` and Tauri IPC. No `connect-src` origin outside the
  app is permitted.
- **Narrow permissions.** The main window may use SQL, save/open/ask dialogs, the opener (to reveal
  the data folder), window show/hide, and filesystem access confined to `$APPCONFIG/backups`. The
  widget may use SQL, its own size and position, dragging, and hiding itself. It has no dialogs and
  no filesystem access. See `apps/waypoint/src-tauri/capabilities/`.
- **Logs carry no user content.** All diagnostics go through `@shared/platform/logger`, which prints
  only in development and only error messages. eslint `no-console` enforces this.
- **Backups are in clear.** Automatic backups go to `backups/` beside the database. Don't point that
  folder at a cloud-synced location.
- **Not a medical device.** Waypoint makes no diagnoses or recommendations. It has no streaks,
  badges, scores, or shame messages.
