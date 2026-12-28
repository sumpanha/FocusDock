use crate::blocker;
use std::path::PathBuf;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime,
};

pub const TRAY_ID: &str = "focusdock-tray";

/// Holds references to dynamic system tray menu items so we can update the live countdown
/// label without tearing down and rebuilding the OS menu every second.
///
/// Java-to-Rust note:
/// Tauri menu handles are internally reference-counted (`Arc` under the hood), similar to
/// holding a Java object reference to a Swing/JavaFX `MenuItem`. Wrapping `TrayHandles` in
/// `Mutex<Option<TrayHandles>>` inside `AppState` lets any Tauri command update it safely.
pub struct TrayHandles<R: Runtime> {
    pub status_item: MenuItem<R>,
    pub toggle_item: MenuItem<R>,
}

/// Initializes the FocusDock system tray icon and menu.
pub fn setup_tray<R: Runtime>(
    app: &AppHandle<R>,
    backup_dir: PathBuf,
) -> tauri::Result<TrayHandles<R>> {
    let status_item = MenuItem::with_id(app, "tray_status", "FocusDock · Ready", false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_item = MenuItem::with_id(app, "tray_toggle", "Start Focus", true, None::<&str>)?;
    let reset_item = MenuItem::with_id(app, "tray_reset", "Reset Timer", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let show_item = MenuItem::with_id(app, "tray_show", "Show / Hide FocusDock", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "tray_quit", "Quit FocusDock", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &status_item,
            &sep1,
            &toggle_item,
            &reset_item,
            &sep2,
            &show_item,
            &quit_item,
        ],
    )?;

    // Embed our transparent FocusDock icon at compile time so the tray icon always loads
    // cleanly across Windows, macOS, and Linux regardless of working directory.
    let tray_icon = Image::from_bytes(include_bytes!("../icons/tray-icon.png"))?;

    // Java-to-Rust note:
    // The `move` keyword transfers ownership of `backup_dir` into the closure so it remains
    // valid for the entire lifetime of the app event loop (similar to effectively-final
    // captures in Java lambdas, except Rust explicitly tracks ownership).
    let _tray = TrayIconBuilder::with_id(TRAY_ID)
        .icon(tray_icon)
        .tooltip("FocusDock · Ready")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id.as_ref() {
            "tray_toggle" => {
                let _ = app_handle.emit("tray://toggle-timer", ());
            }
            "tray_reset" => {
                let _ = app_handle.emit("tray://reset-timer", ());
            }
            "tray_show" => {
                toggle_main_window(app_handle);
            }
            "tray_quit" => {
                // Ensure hosts-file blocks are safely removed before exiting.
                let _ = blocker::remove_hosts_block_from_path(
                    &blocker::default_hosts_path(),
                    &backup_dir,
                    true,
                );
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(TrayHandles {
        status_item,
        toggle_item,
    })
}

/// Updates the system tray status menu entry, toggle button text, and hover tooltip.
pub fn update_tray<R: Runtime>(
    app: &AppHandle<R>,
    handles: &TrayHandles<R>,
    status_label: &str,
    is_running: bool,
    compact_countdown: Option<&str>,
) {
    let _ = handles.status_item.set_text(status_label);
    let _ = handles
        .toggle_item
        .set_text(if is_running { "Pause Timer" } else { "Start / Resume" });

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(status_label));
        #[cfg(target_os = "macos")]
        {
            let _ = tray.set_title(compact_countdown);
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = compact_countdown;
        }
    }
}

fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        if is_visible {
            let _ = window.hide();
        } else {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}
