pub mod blocker;
pub mod commands;
pub mod db;
pub mod tray;

use crate::commands::AppState;
use crate::db::Database;
use std::fs;
use std::sync::Mutex;
use tauri::{Manager, RunEvent};

/// Builds and runs the FocusDock Tauri v2 desktop application.
///
/// Java-to-Rust note:
/// `run()` serves a similar role to a Spring Boot `main` bootstrapper: it wires up our
/// local SQLite database inside the OS app data folder, runs startup crash-recovery for
/// the hosts blocker, registers our `AppState` singleton, mounts the system tray, and
/// binds all `#[tauri::command]` endpoints.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve OS app data directory");
            fs::create_dir_all(&app_data_dir)?;

            let db_path = app_data_dir.join("focusdock.db");
            let backup_dir = app_data_dir.join("hosts-backups");
            fs::create_dir_all(&backup_dir)?;

            // Open bundled SQLite database inside the OS app data directory.
            let database = Database::open(&db_path)
                .map_err(|e| std::io::Error::other(format!("Failed to open database: {e}")))?;

            // Startup crash-recovery: if FocusDock crashed mid-session earlier, remove any
            // leftover `# FOCUSDOCK_START ... # FOCUSDOCK_END` entries automatically.
            let recovery = blocker::recover_stale_hosts_block(
                &blocker::default_hosts_path(),
                &backup_dir,
                true,
            );

            // Set up the OS system tray with live timer status & quick actions.
            let tray_handles = tray::setup_tray(app.handle(), backup_dir.clone()).ok();

            app.manage(AppState {
                db: Mutex::new(database),
                backup_dir,
                recovery_report: Mutex::new(recovery),
                tray_handles: Mutex::new(tray_handles),
                app_block_log: Mutex::new(Vec::new()),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_tasks,
            commands::add_task,
            commands::update_task,
            commands::delete_task,
            commands::reorder_tasks,
            commands::record_focus_session,
            commands::get_stats,
            commands::export_data_json,
            commands::export_data_csv,
            commands::get_settings,
            commands::save_settings,
            commands::get_blocked_sites,
            commands::add_blocked_site,
            commands::toggle_blocked_site,
            commands::delete_blocked_site,
            commands::apply_website_block,
            commands::remove_website_block,
            commands::get_recovery_report,
            commands::get_blocked_apps,
            commands::add_blocked_app,
            commands::toggle_blocked_app,
            commands::delete_blocked_app,
            commands::enforce_blocked_apps,
            commands::get_running_apps,
            commands::get_app_block_log,
            commands::clear_app_block_log,
            commands::update_tray_status,
        ])
        .build(tauri::generate_context!())
        .expect("error while building FocusDock application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            // Best-effort cleanup on app shutdown so websites never stay stuck blocked.
            if let Some(state) = app_handle.try_state::<AppState>() {
                let _ = blocker::remove_hosts_block_from_path(
                    &blocker::default_hosts_path(),
                    &state.backup_dir,
                    false,
                );
            }
        }
    });
}
