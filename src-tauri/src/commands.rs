use crate::blocker::{
    self, AppBlockEvent, BlockerActionResult, RecoveryReport,
};
use crate::db::{
    AppSettings, BlockedApp, BlockedSite, Database, FocusSession, StatsOverview, Task,
};
use crate::tray::{self, TrayHandles};
use chrono::Local;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State, Wry};

/// Shared application state managed by Tauri and injected into `#[tauri::command]` handlers.
///
/// Java-to-Rust note:
/// Think of `tauri::State<'_, AppState>` like a Spring `@Singleton` bean injected into
/// controller methods. Because Tauri invokes commands across a thread pool, any mutable
/// field inside `AppState` must be wrapped in a synchronization primitive like `Mutex<T>`.
/// Calling `.lock()` gives temporary exclusive access and releases automatically when the
/// guard drops at the end of scope (no `try { ... } finally { unlock(); }` boilerplate!).
pub struct AppState {
    pub db: Mutex<Database>,
    pub backup_dir: PathBuf,
    pub recovery_report: Mutex<RecoveryReport>,
    pub tray_handles: Mutex<Option<TrayHandles<Wry>>>,
    pub app_block_log: Mutex<Vec<AppBlockEvent>>,
}

/// Helper to convert any error into a user-friendly `String` for Tauri's IPC JSON boundary.
fn map_err<E: std::fmt::Display>(err: E) -> String {
    err.to_string()
}

// -----------------------------------------------------------------------------
// Daily Task Queue Commands
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_tasks(state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.list_tasks().map_err(map_err)
}

#[tauri::command]
pub fn add_task(state: State<'_, AppState>, title: String) -> Result<Task, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.add_task(&title).map_err(map_err)
}

#[tauri::command]
pub fn update_task(
    state: State<'_, AppState>,
    id: i64,
    title: Option<String>,
    completed: Option<bool>,
) -> Result<Task, String> {
    let db = state.db.lock().map_err(map_err)?;
    // `title.as_deref()` converts `Option<String>` -> `Option<&str>` without cloning.
    db.update_task(id, title.as_deref(), completed)
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_task(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let db = state.db.lock().map_err(map_err)?;
    db.delete_task(id).map_err(map_err)
}

#[tauri::command]
pub fn reorder_tasks(state: State<'_, AppState>, ordered_ids: Vec<i64>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(map_err)?;
    db.reorder_tasks(&ordered_ids).map_err(map_err)
}

// -----------------------------------------------------------------------------
// Focus Sessions, Stats & Local Export Commands
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn record_focus_session(
    state: State<'_, AppState>,
    task_id: Option<i64>,
    preset: String,
    duration_seconds: i64,
) -> Result<FocusSession, String> {
    let mut db = state.db.lock().map_err(map_err)?;
    db.record_session(task_id, &preset, duration_seconds, None)
        .map_err(map_err)
}

#[tauri::command]
pub fn get_stats(state: State<'_, AppState>) -> Result<StatsOverview, String> {
    let db = state.db.lock().map_err(map_err)?;
    let today = Local::now().date_naive();
    db.get_stats(today).map_err(map_err)
}

#[tauri::command]
pub fn export_data_json(state: State<'_, AppState>) -> Result<String, String> {
    let db = state.db.lock().map_err(map_err)?;
    let today = Local::now().date_naive();
    db.export_json(today).map_err(map_err)
}

#[tauri::command]
pub fn export_data_csv(state: State<'_, AppState>) -> Result<String, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.export_csv().map_err(map_err)
}

// -----------------------------------------------------------------------------
// Settings Commands
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.get_settings().map_err(map_err)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), String> {
    let mut db = state.db.lock().map_err(map_err)?;
    db.save_settings(&settings).map_err(map_err)
}

// -----------------------------------------------------------------------------
// Website Blocker Commands (Safe Hosts-File Markers + Recovery)
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_blocked_sites(state: State<'_, AppState>) -> Result<Vec<BlockedSite>, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.list_blocked_sites().map_err(map_err)
}

#[tauri::command]
pub fn add_blocked_site(state: State<'_, AppState>, domain: String) -> Result<BlockedSite, String> {
    let normalized = blocker::normalize_domain(&domain).map_err(map_err)?;
    let db = state.db.lock().map_err(map_err)?;
    db.add_blocked_site(&normalized).map_err(map_err)
}

#[tauri::command]
pub fn toggle_blocked_site(
    state: State<'_, AppState>,
    id: i64,
    enabled: bool,
) -> Result<(), String> {
    let db = state.db.lock().map_err(map_err)?;
    db.toggle_blocked_site(id, enabled).map_err(map_err)
}

#[tauri::command]
pub fn delete_blocked_site(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let db = state.db.lock().map_err(map_err)?;
    db.delete_blocked_site(id).map_err(map_err)
}

#[tauri::command]
pub fn apply_website_block(state: State<'_, AppState>) -> Result<BlockerActionResult, String> {
    // Release the DB lock before performing file I/O or OS elevation prompts so other
    // commands (like tray updates or task edits) never block waiting on the DB mutex.
    let domains: Vec<String> = {
        let db = state.db.lock().map_err(map_err)?;
        db.list_blocked_sites()
            .map_err(map_err)?
            .into_iter()
            .filter(|s| s.enabled)
            .map(|s| s.domain)
            .collect()
    };

    let hosts_path = blocker::default_hosts_path();
    Ok(blocker::apply_hosts_block_to_path(
        &hosts_path,
        &state.backup_dir,
        &domains,
        true,
    ))
}

#[tauri::command]
pub fn remove_website_block(state: State<'_, AppState>) -> Result<BlockerActionResult, String> {
    let hosts_path = blocker::default_hosts_path();
    Ok(blocker::remove_hosts_block_from_path(
        &hosts_path,
        &state.backup_dir,
        true,
    ))
}

#[tauri::command]
pub fn get_recovery_report(state: State<'_, AppState>) -> Result<RecoveryReport, String> {
    let report = state.recovery_report.lock().map_err(map_err)?;
    Ok(report.clone())
}

// -----------------------------------------------------------------------------
// Desktop App Blocker Commands (`sysinfo`)
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_blocked_apps(state: State<'_, AppState>) -> Result<Vec<BlockedApp>, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.list_blocked_apps().map_err(map_err)
}

#[tauri::command]
pub fn add_blocked_app(
    state: State<'_, AppState>,
    process_name: String,
) -> Result<BlockedApp, String> {
    let db = state.db.lock().map_err(map_err)?;
    db.add_blocked_app(&process_name).map_err(map_err)
}

#[tauri::command]
pub fn toggle_blocked_app(
    state: State<'_, AppState>,
    id: i64,
    enabled: bool,
) -> Result<(), String> {
    let db = state.db.lock().map_err(map_err)?;
    db.toggle_blocked_app(id, enabled).map_err(map_err)
}

#[tauri::command]
pub fn delete_blocked_app(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let db = state.db.lock().map_err(map_err)?;
    db.delete_blocked_app(id).map_err(map_err)
}

#[tauri::command]
pub fn enforce_blocked_apps(
    state: State<'_, AppState>,
    dry_run: bool,
) -> Result<Vec<AppBlockEvent>, String> {
    let enabled_apps: Vec<String> = {
        let db = state.db.lock().map_err(map_err)?;
        db.list_blocked_apps()
            .map_err(map_err)?
            .into_iter()
            .filter(|a| a.enabled)
            .map(|a| a.process_name)
            .collect()
    };

    let events = blocker::enforce_app_blocklist(&enabled_apps, dry_run);

    if !events.is_empty() {
        let mut log = state.app_block_log.lock().map_err(map_err)?;
        for evt in &events {
            log.insert(0, evt.clone());
        }
        log.truncate(50);
    }

    Ok(events)
}

#[tauri::command]
pub fn get_running_apps() -> Vec<String> {
    blocker::list_running_apps()
}

#[tauri::command]
pub fn get_app_block_log(state: State<'_, AppState>) -> Result<Vec<AppBlockEvent>, String> {
    let log = state.app_block_log.lock().map_err(map_err)?;
    Ok(log.clone())
}

#[tauri::command]
pub fn clear_app_block_log(state: State<'_, AppState>) -> Result<(), String> {
    let mut log = state.app_block_log.lock().map_err(map_err)?;
    log.clear();
    Ok(())
}

// -----------------------------------------------------------------------------
// System Tray Status Command
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn update_tray_status(
    app: AppHandle<Wry>,
    state: State<'_, AppState>,
    status_label: String,
    is_running: bool,
    compact_countdown: Option<String>,
) -> Result<(), String> {
    let guard = state.tray_handles.lock().map_err(map_err)?;
    if let Some(handles) = guard.as_ref() {
        tray::update_tray(
            &app,
            handles,
            &status_label,
            is_running,
            compact_countdown.as_deref(),
        );
    }
    Ok(())
}
