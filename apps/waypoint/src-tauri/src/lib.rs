// `Manager` is what provides `Window::app_handle`, used by the window-event hook,
// and `AppHandle::get_webview_window`, used to find the main window from the tray.
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_sql::{Builder as SqlBuilder, Migration, MigrationKind};

mod data_move;

/// Database URL. Must match `DB_URL` in the frontend's `services.ts` and the
/// `plugins.sql.preload` entry in `tauri.conf.json` character for character:
/// the plugin keys its migration table by this exact string.
///
/// A new file for the checklist (2.0). The old instrument database,
/// `waypoint.db`, is left untouched in the same folder.
pub const DB_URL: &str = "sqlite:checklist.db";

/// Schema migrations, applied in version order when the connection opens.
/// Never edit an applied migration; add a new version instead.
fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create_checklist_schema",
            sql: include_str!("../migrations/0001_checklist.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "check_back_and_later",
            sql: include_str!("../migrations/0002_check_back_and_later.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

/// Passed by the autostart entry, so a sign-in launch starts quietly in the tray.
const AUTOSTART_ARG: &str = "--autostart";

/// Sent to the main window by the tray's "Show/Hide widget". The widget's
/// first-show placement lives in the frontend, so the frontend does the toggle.
const TOGGLE_WIDGET_EVENT: &str = "waypoint://toggle-widget";

/// Milliseconds since the last keyboard or mouse input anywhere in the session,
/// for the idle check. `None` where the OS cannot say.
#[tauri::command]
fn idle_ms() -> Option<u64> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::SystemInformation::GetTickCount;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: `info` is a valid, initialised LASTINPUTINFO with cbSize set,
        // which is all GetLastInputInfo requires.
        if unsafe { GetLastInputInfo(&mut info) } == 0 {
            return None;
        }
        // Both are 32-bit tick counts that wrap every ~49.7 days; a wrapping
        // difference stays correct across the wrap.
        let now = unsafe { GetTickCount() };
        Some(u64::from(now.wrapping_sub(info.dwTime)))
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Label of the main application window, as declared in `tauri.conf.json`.
const MAIN_WINDOW_LABEL: &str = "main";

/// Brings the main window back from the tray.
///
/// All three calls are needed and in this order: the window was hidden while
/// minimised, so `show` alone returns a window that is still minimised, and
/// `set_focus` on a minimised window does nothing. Every step is best-effort —
/// a window that has gone away is not worth taking the app down for.
fn restore_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Shows a blocking native error dialog. Used only on the way down.
///
/// `detail` is always a developer-written or library-written message, never
/// user content, which keeps `docs/PRIVACY_AND_SAFETY.md` honest.
fn show_fatal(summary: &str, detail: &str) {
    let _ = rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title("Waypoint")
        .set_description(format!("{summary}\n\nDetails: {detail}"))
        .set_buttons(rfd::MessageButtons::Ok)
        .show();
}

/// Explains a startup failure in the user's terms before exiting.
///
/// The one failure a normal machine actually reaches is the database being newer
/// than the binary. Without this, that refusal is a silent `0xc0000409` abort
/// (release builds set `panic = "abort"`), which reads as "the app crashes on
/// launch" with nothing to act on.
fn fail_at_startup(error: &tauri::Error) -> ! {
    let detail = error.to_string();
    let summary = if detail.to_lowercase().contains("migrat") {
        "Waypoint could not start because your data file was written by a newer \
         version of the app than this one.\n\nYour records are safe. Install the \
         newest version and they will open unchanged."
    } else {
        "Waypoint could not start.\n\nIf another copy of the app is running, close \
         it and try again. Your records are safe."
    };
    show_fatal(summary, &detail);
    std::process::exit(1);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    /*
     * Release builds abort on panic, and an abort is invisible: no window, no
     * message, one line in the Windows event log. The hook runs before the abort
     * and gives the failure a face.
     */
    std::panic::set_hook(Box::new(|info| {
        show_fatal(
            "Waypoint hit a problem it could not recover from and has to close. \
             Your list is safe — everything is saved the moment it happens.",
            &info.to_string(),
        );
    }));

    // Before any plugin starts: the SQL plugin must open the moved database.
    if let Err(error) = data_move::run() {
        show_fatal(
            "Waypoint could not copy your list to its new data folder, so it has \
             stopped rather than open an empty list.\n\nYour records are safe in the \
             old folder. Try again; if it keeps happening, check free disk space.",
            &error.to_string(),
        );
        std::process::exit(1);
    }

    let app = tauri::Builder::default()
        // First, so a second launch is caught before anything else starts.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            restore_main_window(app);
        }))
        /*
         * Closing or minimising the main window puts it away into the tray, and
         * the app keeps running so check-back and block-over alerts still fire.
         * Quit is in the tray menu.
         */
        .on_window_event(|window, event| {
            if window.label() != MAIN_WINDOW_LABEL {
                return;
            }
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                /*
                 * Minimise sends the window to the tray instead of the taskbar.
                 * Windows reports a minimise as a resize rather than an event of
                 * its own, so the state has to be asked for; hiding the window is
                 * what removes the taskbar button, and the tray icon is then the
                 * only way back. Restoring goes through `restore_main_window`,
                 * which undoes the minimise the hide left in place.
                 */
                tauri::WindowEvent::Resized(_) => {
                    if window.is_minimized().unwrap_or(false) {
                        let _ = window.hide();
                    }
                }
                _ => {}
            }
        })
        .plugin(SqlBuilder::default().add_migrations(DB_URL, migrations()).build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        // The dialog plugin grants the path the user picks to the filesystem
        // plugin's runtime scope, which is what lets backup export write to a
        // chosen location without a broad static filesystem scope.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        .invoke_handler(tauri::generate_handler![idle_ms])
        /*
         * The tray icon is the app's only surface once the main window is
         * minimised away, so it is built at start-up and lives for the whole
         * run rather than appearing and disappearing with the window. A failure
         * here is not fatal: the app is still usable from its window, and taking
         * the process down over a missing tray icon would be the worse outcome.
         */
        .setup(|app| {
            // The main window is declared hidden so a sign-in launch can stay
            // in the tray; every other launch shows it straight away.
            if !std::env::args().any(|arg| arg == AUTOSTART_ARG) {
                restore_main_window(app.handle());
            }

            let show = MenuItem::with_id(app, "show", "Show Waypoint", true, None::<&str>)?;
            let widget = MenuItem::with_id(app, "widget", "Show/Hide widget", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &widget, &quit])?;

            let tray = TrayIconBuilder::with_id("main")
                .tooltip("Waypoint")
                .menu(&menu)
                // Left click restores the window; the menu belongs on right
                // click, which is what a Windows tray icon is expected to do.
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => restore_main_window(app),
                    "widget" => {
                        let _ = app.emit_to(MAIN_WINDOW_LABEL, TOGGLE_WIDGET_EVENT, ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    // `Up` rather than `Down`, so a click that turns into a drag
                    // does not also raise the window.
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        restore_main_window(tray.app_handle());
                    }
                });

            // The window icon is already bundled and already looks like the app;
            // a second asset would only be one more thing to keep in step.
            let tray = match app.default_window_icon() {
                Some(icon) => tray.icon(icon.clone()),
                None => tray,
            };
            tray.build(app)?;
            Ok(())
        })
        .build(tauri::generate_context!());

    match app {
        Ok(app) => app.run(|_app_handle, _event| {}),
        Err(error) => fail_at_startup(&error),
    }
}
