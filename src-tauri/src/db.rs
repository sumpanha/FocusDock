use chrono::{Duration, Local, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::path::Path;
use thiserror::Error;

/// Custom error type for database operations.
///
/// Java-to-Rust note:
/// Rust has no unchecked exceptions (`throw` / `try-catch`). Instead, fallible functions
/// return `Result<T, E>`. Using `#[derive(Error)]` from `thiserror` lets us model domain
/// errors cleanly and convert `rusqlite::Error` automatically with the `?` operator.
#[derive(Debug, Error)]
pub enum DbError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Invalid input: {0}")]
    InvalidInput(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub completed: bool,
    pub sort_order: i64,
    pub focused_seconds: i64,
    pub created_date: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    pub id: i64,
    pub task_id: Option<i64>,
    pub task_title: Option<String>,
    pub preset: String,
    pub duration_seconds: i64,
    pub completed_date: String,
    pub completed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlockedSite {
    pub id: i64,
    pub domain: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlockedApp {
    pub id: i64,
    pub process_name: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DailyFocusStat {
    pub date: String,
    pub label: String,
    pub focused_minutes: i64,
    pub session_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsOverview {
    pub today_focused_minutes: i64,
    pub today_sessions: i64,
    pub total_focused_minutes: i64,
    pub total_sessions: i64,
    pub current_streak: u32,
    pub longest_streak: u32,
    pub last_7_days: Vec<DailyFocusStat>,
    pub recent_sessions: Vec<FocusSession>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub custom_focus_minutes: u32,
    pub custom_break_minutes: u32,
    pub blocker_dry_run: bool,
    pub website_blocking_enabled: bool,
    pub app_blocking_enabled: bool,
    pub sound_enabled: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            custom_focus_minutes: 35,
            custom_break_minutes: 7,
            blocker_dry_run: true,
            website_blocking_enabled: false,
            app_blocking_enabled: false,
            sound_enabled: true,
        }
    }
}

/// Encapsulates the local SQLite database connection.
///
/// Java-to-Rust note:
/// `Database` *owns* its `rusqlite::Connection`. When `Database` is wrapped inside
/// `std::sync::Mutex<Database>` in `AppState`, Rust's borrow checker enforces at compile
/// time that only one thread can access the connection at once (similar to Java's
/// `synchronized`, except data races are impossible to compile).
pub struct Database {
    conn: Connection,
}

impl Database {
    /// Opens (or creates) the SQLite database file at `path` and ensures tables exist.
    pub fn open(path: &Path) -> Result<Self, DbError> {
        let conn = Connection::open(path)?;
        let db = Self { conn };
        db.initialize_schema()?;
        Ok(db)
    }

    /// Opens an in-memory SQLite database — ideal for fast, isolated unit tests.
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, DbError> {
        let conn = Connection::open_in_memory()?;
        let db = Self { conn };
        db.initialize_schema()?;
        Ok(db)
    }

    fn initialize_schema(&self) -> Result<(), DbError> {
        self.conn.execute_batch(
            "
            PRAGMA foreign_keys = ON;
            PRAGMA journal_mode = WAL;

            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                focused_seconds INTEGER NOT NULL DEFAULT 0,
                created_date TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS focus_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER NULL REFERENCES tasks(id) ON DELETE SET NULL,
                task_title TEXT NULL,
                preset TEXT NOT NULL,
                duration_seconds INTEGER NOT NULL,
                completed_date TEXT NOT NULL,
                completed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS blocked_sites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                domain TEXT NOT NULL UNIQUE,
                enabled INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS blocked_apps (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                process_name TEXT NOT NULL UNIQUE,
                enabled INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_date ON focus_sessions(completed_date);
            CREATE INDEX IF NOT EXISTS idx_tasks_order ON tasks(sort_order, id);
            ",
        )?;

        self.seed_defaults_if_needed()?;
        Ok(())
    }

    fn seed_defaults_if_needed(&self) -> Result<(), DbError> {
        // Java-to-Rust note:
        // `.optional()` turns a "no rows found" error into `Ok(None)` instead of an `Err`,
        // mirroring `Optional<String>` in Java without risking a NullPointerException.
        let already_seeded: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'seeded_defaults'",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if already_seeded.is_some() {
            return Ok(());
        }

        let default_sites = ["youtube.com", "reddit.com", "tiktok.com", "x.com"];
        for domain in default_sites {
            self.conn.execute(
                "INSERT OR IGNORE INTO blocked_sites (domain, enabled) VALUES (?1, 1)",
                params![domain],
            )?;
        }

        // Seed desktop apps disabled by default so users opt in intentionally.
        let default_apps = ["Discord", "Steam", "Slack"];
        for app_name in default_apps {
            self.conn.execute(
                "INSERT OR IGNORE INTO blocked_apps (process_name, enabled) VALUES (?1, 0)",
                params![app_name],
            )?;
        }

        self.conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded_defaults', 'true')",
            [],
        )?;

        Ok(())
    }

    // -------------------------------------------------------------------------
    // Daily Task Queue CRUD
    // -------------------------------------------------------------------------

    /// Lists all tasks ordered by `sort_order ASC, id ASC`.
    pub fn list_tasks(&self) -> Result<Vec<Task>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, completed, sort_order, focused_seconds, created_date, created_at
             FROM tasks
             ORDER BY sort_order ASC, id ASC",
        )?;

        let rows = stmt.query_map([], |row| {
            Ok(Task {
                id: row.get(0)?,
                title: row.get(1)?,
                completed: row.get::<_, i64>(2)? != 0,
                sort_order: row.get(3)?,
                focused_seconds: row.get(4)?,
                created_date: row.get(5)?,
                created_at: row.get(6)?,
            })
        })?;

        let mut tasks = Vec::new();
        for row in rows {
            tasks.push(row?);
        }
        Ok(tasks)
    }

    /// Creates a new task at the bottom of the queue.
    ///
    /// Java-to-Rust note:
    /// Accepting `title: &str` (a borrowed string slice) instead of `String` avoids forcing
    /// callers to allocate/clone a new heap string when they only want to lend it briefly.
    pub fn add_task(&self, title: &str) -> Result<Task, DbError> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err(DbError::InvalidInput(
                "Task title cannot be empty".to_string(),
            ));
        }

        let next_order: i64 = self.conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks",
            [],
            |row| row.get(0),
        )?;

        let now = Local::now();
        let created_date = now.format("%Y-%m-%d").to_string();
        let created_at = now.to_rfc3339();

        self.conn.execute(
            "INSERT INTO tasks (title, completed, sort_order, focused_seconds, created_date, created_at)
             VALUES (?1, 0, ?2, 0, ?3, ?4)",
            params![trimmed, next_order, created_date, created_at],
        )?;

        let id = self.conn.last_insert_rowid();
        Ok(Task {
            id,
            title: trimmed.to_string(),
            completed: false,
            sort_order: next_order,
            focused_seconds: 0,
            created_date,
            created_at,
        })
    }

    pub fn update_task(
        &self,
        id: i64,
        title: Option<&str>,
        completed: Option<bool>,
    ) -> Result<Task, DbError> {
        if let Some(new_title) = title {
            let trimmed = new_title.trim();
            if trimmed.is_empty() {
                return Err(DbError::InvalidInput(
                    "Task title cannot be empty".to_string(),
                ));
            }
            self.conn.execute(
                "UPDATE tasks SET title = ?1 WHERE id = ?2",
                params![trimmed, id],
            )?;
        }

        if let Some(is_completed) = completed {
            let flag: i64 = if is_completed { 1 } else { 0 };
            self.conn.execute(
                "UPDATE tasks SET completed = ?1 WHERE id = ?2",
                params![flag, id],
            )?;
        }

        self.get_task_by_id(id)?
            .ok_or_else(|| DbError::InvalidInput(format!("Task {id} not found")))
    }

    pub fn get_task_by_id(&self, id: i64) -> Result<Option<Task>, DbError> {
        self.conn
            .query_row(
                "SELECT id, title, completed, sort_order, focused_seconds, created_date, created_at
                 FROM tasks WHERE id = ?1",
                params![id],
                |row| {
                    Ok(Task {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        completed: row.get::<_, i64>(2)? != 0,
                        sort_order: row.get(3)?,
                        focused_seconds: row.get(4)?,
                        created_date: row.get(5)?,
                        created_at: row.get(6)?,
                    })
                },
            )
            .optional()
            .map_err(DbError::from)
    }

    pub fn delete_task(&self, id: i64) -> Result<(), DbError> {
        self.conn
            .execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        Ok(())
    }

    /// Reorders tasks according to the provided slice of task IDs.
    pub fn reorder_tasks(&mut self, ordered_ids: &[i64]) -> Result<(), DbError> {
        let tx = self.conn.transaction()?;
        for (idx, task_id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE tasks SET sort_order = ?1 WHERE id = ?2",
                params![idx as i64, task_id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Focus Sessions & Stats / Streaks
    // -------------------------------------------------------------------------

    /// Records a completed focus session and increments `focused_seconds` on the active task
    /// (if one was selected).
    pub fn record_session(
        &mut self,
        task_id: Option<i64>,
        preset: &str,
        duration_seconds: i64,
        completed_date_override: Option<NaiveDate>,
    ) -> Result<FocusSession, DbError> {
        if duration_seconds <= 0 {
            return Err(DbError::InvalidInput(
                "Session duration must be positive".to_string(),
            ));
        }

        let now = Local::now();
        let completed_date = completed_date_override
            .unwrap_or_else(|| now.date_naive())
            .format("%Y-%m-%d")
            .to_string();
        let completed_at = now.to_rfc3339();

        let tx = self.conn.transaction()?;

        // Snapshot task title and accumulate focused time atomically in one transaction.
        let mut resolved_task_id: Option<i64> = None;
        let mut resolved_task_title: Option<String> = None;

        if let Some(tid) = task_id {
            let found_title: Option<String> = tx
                .query_row("SELECT title FROM tasks WHERE id = ?1", params![tid], |r| {
                    r.get(0)
                })
                .optional()?;

            if let Some(title) = found_title {
                tx.execute(
                    "UPDATE tasks SET focused_seconds = focused_seconds + ?1 WHERE id = ?2",
                    params![duration_seconds, tid],
                )?;
                resolved_task_id = Some(tid);
                resolved_task_title = Some(title);
            }
        }

        tx.execute(
            "INSERT INTO focus_sessions (task_id, task_title, preset, duration_seconds, completed_date, completed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                resolved_task_id,
                resolved_task_title,
                preset,
                duration_seconds,
                completed_date,
                completed_at
            ],
        )?;

        let id = tx.last_insert_rowid();
        tx.commit()?;

        Ok(FocusSession {
            id,
            task_id: resolved_task_id,
            task_title: resolved_task_title,
            preset: preset.to_string(),
            duration_seconds,
            completed_date,
            completed_at,
        })
    }

    pub fn list_sessions(&self, limit: Option<i64>) -> Result<Vec<FocusSession>, DbError> {
        let query = match limit {
            Some(n) => format!(
                "SELECT id, task_id, task_title, preset, duration_seconds, completed_date, completed_at
                 FROM focus_sessions
                 ORDER BY completed_at DESC, id DESC
                 LIMIT {n}"
            ),
            None => "SELECT id, task_id, task_title, preset, duration_seconds, completed_date, completed_at
                 FROM focus_sessions
                 ORDER BY completed_at DESC, id DESC"
                .to_string(),
        };

        let mut stmt = self.conn.prepare(&query)?;
        let rows = stmt.query_map([], |row| {
            Ok(FocusSession {
                id: row.get(0)?,
                task_id: row.get(1)?,
                task_title: row.get(2)?,
                preset: row.get(3)?,
                duration_seconds: row.get(4)?,
                completed_date: row.get(5)?,
                completed_at: row.get(6)?,
            })
        })?;

        let mut sessions = Vec::new();
        for row in rows {
            sessions.push(row?);
        }
        Ok(sessions)
    }

    /// Computes today's totals, streaks, 7-day focus chart data, and recent sessions.
    pub fn get_stats(&self, today: NaiveDate) -> Result<StatsOverview, DbError> {
        let today_str = today.format("%Y-%m-%d").to_string();

        let (today_seconds, today_sessions): (i64, i64) = self.conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0), COUNT(*)
             FROM focus_sessions
             WHERE completed_date = ?1",
            params![today_str],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;

        let (total_seconds, total_sessions): (i64, i64) = self.conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0), COUNT(*)
             FROM focus_sessions",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;

        // Gather all distinct session dates for streak calculation.
        let mut date_stmt = self
            .conn
            .prepare("SELECT DISTINCT completed_date FROM focus_sessions")?;
        let date_rows = date_stmt.query_map([], |row| row.get::<_, String>(0))?;
        let mut parsed_dates = Vec::new();
        for row in date_rows {
            let raw = row?;
            if let Ok(parsed) = NaiveDate::parse_from_str(&raw, "%Y-%m-%d") {
                parsed_dates.push(parsed);
            }
        }

        let (current_streak, longest_streak) = calculate_streaks(&parsed_dates, today);

        // Build 7-day rolling aggregation map.
        let start_date = today - Duration::days(6);
        let start_str = start_date.format("%Y-%m-%d").to_string();

        let mut week_stmt = self.conn.prepare(
            "SELECT completed_date, COALESCE(SUM(duration_seconds), 0), COUNT(*)
             FROM focus_sessions
             WHERE completed_date >= ?1 AND completed_date <= ?2
             GROUP BY completed_date",
        )?;
        let week_rows = week_stmt.query_map(params![start_str, today_str], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })?;

        let mut day_totals: HashMap<String, (i64, i64)> = HashMap::new();
        for row in week_rows {
            let (date, secs, count) = row?;
            day_totals.insert(date, (secs, count));
        }

        let mut last_7_days = Vec::with_capacity(7);
        for offset in (0..=6).rev() {
            let d = today - Duration::days(offset);
            let key = d.format("%Y-%m-%d").to_string();
            let label = d.format("%a").to_string();
            let (secs, count) = day_totals.get(&key).copied().unwrap_or((0, 0));
            last_7_days.push(DailyFocusStat {
                date: key,
                label,
                focused_minutes: (secs + 30) / 60,
                session_count: count,
            });
        }

        let recent_sessions = self.list_sessions(Some(15))?;

        Ok(StatsOverview {
            today_focused_minutes: (today_seconds + 30) / 60,
            today_sessions,
            total_focused_minutes: (total_seconds + 30) / 60,
            total_sessions,
            current_streak,
            longest_streak,
            last_7_days,
            recent_sessions,
        })
    }

    // -------------------------------------------------------------------------
    // Blocklist Persistence (Websites & Desktop Apps)
    // -------------------------------------------------------------------------

    pub fn list_blocked_sites(&self) -> Result<Vec<BlockedSite>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, domain, enabled FROM blocked_sites ORDER BY domain ASC")?;
        let rows = stmt.query_map([], |row| {
            Ok(BlockedSite {
                id: row.get(0)?,
                domain: row.get(1)?,
                enabled: row.get::<_, i64>(2)? != 0,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn add_blocked_site(&self, domain: &str) -> Result<BlockedSite, DbError> {
        self.conn.execute(
            "INSERT OR IGNORE INTO blocked_sites (domain, enabled) VALUES (?1, 1)",
            params![domain],
        )?;
        let site = self.conn.query_row(
            "SELECT id, domain, enabled FROM blocked_sites WHERE domain = ?1",
            params![domain],
            |row| {
                Ok(BlockedSite {
                    id: row.get(0)?,
                    domain: row.get(1)?,
                    enabled: row.get::<_, i64>(2)? != 0,
                })
            },
        )?;
        Ok(site)
    }

    pub fn toggle_blocked_site(&self, id: i64, enabled: bool) -> Result<(), DbError> {
        self.conn.execute(
            "UPDATE blocked_sites SET enabled = ?1 WHERE id = ?2",
            params![if enabled { 1 } else { 0 }, id],
        )?;
        Ok(())
    }

    pub fn delete_blocked_site(&self, id: i64) -> Result<(), DbError> {
        self.conn
            .execute("DELETE FROM blocked_sites WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn list_blocked_apps(&self) -> Result<Vec<BlockedApp>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, process_name, enabled FROM blocked_apps ORDER BY process_name ASC")?;
        let rows = stmt.query_map([], |row| {
            Ok(BlockedApp {
                id: row.get(0)?,
                process_name: row.get(1)?,
                enabled: row.get::<_, i64>(2)? != 0,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn add_blocked_app(&self, process_name: &str) -> Result<BlockedApp, DbError> {
        let trimmed = process_name.trim();
        if trimmed.is_empty() {
            return Err(DbError::InvalidInput(
                "Process name cannot be empty".to_string(),
            ));
        }

        self.conn.execute(
            "INSERT OR IGNORE INTO blocked_apps (process_name, enabled) VALUES (?1, 1)",
            params![trimmed],
        )?;
        let app = self.conn.query_row(
            "SELECT id, process_name, enabled FROM blocked_apps WHERE process_name = ?1",
            params![trimmed],
            |row| {
                Ok(BlockedApp {
                    id: row.get(0)?,
                    process_name: row.get(1)?,
                    enabled: row.get::<_, i64>(2)? != 0,
                })
            },
        )?;
        Ok(app)
    }

    pub fn toggle_blocked_app(&self, id: i64, enabled: bool) -> Result<(), DbError> {
        self.conn.execute(
            "UPDATE blocked_apps SET enabled = ?1 WHERE id = ?2",
            params![if enabled { 1 } else { 0 }, id],
        )?;
        Ok(())
    }

    pub fn delete_blocked_app(&self, id: i64) -> Result<(), DbError> {
        self.conn
            .execute("DELETE FROM blocked_apps WHERE id = ?1", params![id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // App Settings
    // -------------------------------------------------------------------------

    pub fn get_settings(&self) -> Result<AppSettings, DbError> {
        let mut settings = AppSettings::default();
        let mut stmt = self.conn.prepare("SELECT key, value FROM settings")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;

        for row in rows {
            let (key, val) = row?;
            match key.as_str() {
                "custom_focus_minutes" => {
                    if let Ok(v) = val.parse::<u32>() {
                        settings.custom_focus_minutes = v.clamp(1, 240);
                    }
                }
                "custom_break_minutes" => {
                    if let Ok(v) = val.parse::<u32>() {
                        settings.custom_break_minutes = v.clamp(1, 60);
                    }
                }
                "blocker_dry_run" => settings.blocker_dry_run = val == "true",
                "website_blocking_enabled" => settings.website_blocking_enabled = val == "true",
                "app_blocking_enabled" => settings.app_blocking_enabled = val == "true",
                "sound_enabled" => settings.sound_enabled = val == "true",
                _ => {}
            }
        }
        Ok(settings)
    }

    pub fn save_settings(&mut self, settings: &AppSettings) -> Result<(), DbError> {
        let tx = self.conn.transaction()?;
        let pairs = [
            (
                "custom_focus_minutes",
                settings.custom_focus_minutes.clamp(1, 240).to_string(),
            ),
            (
                "custom_break_minutes",
                settings.custom_break_minutes.clamp(1, 60).to_string(),
            ),
            ("blocker_dry_run", settings.blocker_dry_run.to_string()),
            (
                "website_blocking_enabled",
                settings.website_blocking_enabled.to_string(),
            ),
            (
                "app_blocking_enabled",
                settings.app_blocking_enabled.to_string(),
            ),
            ("sound_enabled", settings.sound_enabled.to_string()),
        ];

        for (k, v) in pairs {
            tx.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                params![k, v],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Local Data Export (JSON & CSV)
    // -------------------------------------------------------------------------

    pub fn export_json(&self, today: NaiveDate) -> Result<String, DbError> {
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct ExportBundle {
            exported_at: String,
            stats: StatsOverview,
            tasks: Vec<Task>,
            sessions: Vec<FocusSession>,
        }

        let bundle = ExportBundle {
            exported_at: Local::now().to_rfc3339(),
            stats: self.get_stats(today)?,
            tasks: self.list_tasks()?,
            sessions: self.list_sessions(None)?,
        };

        Ok(serde_json::to_string_pretty(&bundle)?)
    }

    pub fn export_csv(&self) -> Result<String, DbError> {
        let sessions = self.list_sessions(None)?;
        let mut csv = String::from(
            "id,completed_date,completed_at,preset,duration_minutes,duration_seconds,task_title\n",
        );

        for s in sessions {
            let minutes = (s.duration_seconds + 30) / 60;
            let title = s.task_title.unwrap_or_default();
            csv.push_str(&format!(
                "{},{},{},{},{},{},{}\n",
                s.id,
                csv_escape(&s.completed_date),
                csv_escape(&s.completed_at),
                csv_escape(&s.preset),
                minutes,
                s.duration_seconds,
                csv_escape(&title),
            ));
        }

        Ok(csv)
    }
}

fn csv_escape(field: &str) -> String {
    if field.contains(',') || field.contains('"') || field.contains('\n') || field.contains('\r') {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_string()
    }
}

/// Pure function that computes `(current_streak, longest_streak)` from a list of session dates.
///
/// Rules:
/// - Multiple sessions on the same calendar day count as 1 day.
/// - `current_streak` is active if the user completed a session `today` OR `yesterday`
///   (so your streak doesn't vanish at midnight before your first morning focus block).
pub fn calculate_streaks(dates: &[NaiveDate], today: NaiveDate) -> (u32, u32) {
    if dates.is_empty() {
        return (0, 0);
    }

    // `BTreeSet` deduplicates and keeps dates sorted ascending (like Java's `TreeSet<LocalDate>`).
    let unique: BTreeSet<NaiveDate> = dates.iter().copied().filter(|d| *d <= today).collect();
    if unique.is_empty() {
        return (0, 0);
    }

    // Longest streak across full history.
    let mut longest: u32 = 0;
    let mut running: u32 = 0;
    let mut prev: Option<NaiveDate> = None;

    for &date in &unique {
        match prev {
            Some(p) if date == p + Duration::days(1) => running += 1,
            _ => running = 1,
        }
        if running > longest {
            longest = running;
        }
        prev = Some(date);
    }

    // Current streak anchored at `today`, or `yesterday` if today has no session yet.
    let anchor = if unique.contains(&today) {
        Some(today)
    } else {
        let yesterday = today - Duration::days(1);
        if unique.contains(&yesterday) {
            Some(yesterday)
        } else {
            None
        }
    };

    let mut current: u32 = 0;
    if let Some(mut cursor) = anchor {
        while unique.contains(&cursor) {
            current += 1;
            cursor -= Duration::days(1);
        }
    }

    (current, longest)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(year: i32, month: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(year, month, day).expect("valid date")
    }

    #[test]
    fn sqlite_task_crud_reorder_and_session_logging() {
        let mut db = Database::open_in_memory().expect("in-memory sqlite should open");

        let t1 = db.add_task("Write Rust tests").expect("add t1");
        let t2 = db.add_task("Design circular ring").expect("add t2");

        assert_eq!(db.list_tasks().unwrap().len(), 2);

        // Reorder: put t2 before t1
        db.reorder_tasks(&[t2.id, t1.id]).expect("reorder tasks");
        let ordered = db.list_tasks().unwrap();
        assert_eq!(ordered[0].id, t2.id);
        assert_eq!(ordered[1].id, t1.id);

        // Update title & completion
        let updated = db
            .update_task(t1.id, Some("Write Rust unit tests"), Some(true))
            .expect("update task");
        assert_eq!(updated.title, "Write Rust unit tests");
        assert!(updated.completed);

        // Record a 25-minute focus session linked to t2
        let session = db
            .record_session(Some(t2.id), "pomodoro", 1500, Some(d(2026, 12, 28)))
            .expect("record session");
        assert_eq!(session.task_title.as_deref(), Some("Design circular ring"));

        // Verify task accumulated 1500 seconds
        let refreshed_t2 = db.get_task_by_id(t2.id).unwrap().unwrap();
        assert_eq!(refreshed_t2.focused_seconds, 1500);

        // Deleting task preserves the focus session history
        db.delete_task(t2.id).expect("delete t2");
        let sessions = db.list_sessions(None).unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].task_id, None);
        assert_eq!(
            sessions[0].task_title.as_deref(),
            Some("Design circular ring")
        );
    }

    #[test]
    fn streak_calculation_handles_all_cases() {
        let today = d(2026, 12, 28);

        // Empty
        assert_eq!(calculate_streaks(&[], today), (0, 0));

        // Today only (with duplicates)
        assert_eq!(calculate_streaks(&[today, today], today), (1, 1));

        // Yesterday grace period: no session today yet, 3-day streak ending yesterday
        let grace_dates = vec![d(2026, 12, 25), d(2026, 12, 26), d(2026, 12, 27)];
        assert_eq!(calculate_streaks(&grace_dates, today), (3, 3));

        // Broken current streak, but historical longest streak preserved
        let broken_dates = vec![
            d(2026, 12, 10),
            d(2026, 12, 11),
            d(2026, 12, 12),
            d(2026, 12, 13),
            d(2026, 12, 20),
        ];
        assert_eq!(calculate_streaks(&broken_dates, today), (0, 4));

        // Active 2-day streak with longer 4-day historical streak
        let mixed_dates = vec![
            d(2026, 12, 1),
            d(2026, 12, 2),
            d(2026, 12, 3),
            d(2026, 12, 4),
            d(2026, 12, 27),
            d(2026, 12, 28),
        ];
        assert_eq!(calculate_streaks(&mixed_dates, today), (2, 4));
    }

    #[test]
    fn stats_and_exports_generate_valid_json_and_csv() {
        let mut db = Database::open_in_memory().expect("in-memory sqlite");
        let today = d(2026, 12, 28);

        let task = db.add_task("Ship MVP, v0.1 \"Beta\"").unwrap();
        db.record_session(Some(task.id), "deep_work", 3000, Some(today))
            .unwrap();
        db.record_session(
            Some(task.id),
            "pomodoro",
            1500,
            Some(today - Duration::days(1)),
        )
        .unwrap();

        let stats = db.get_stats(today).unwrap();
        assert_eq!(stats.today_focused_minutes, 50);
        assert_eq!(stats.today_sessions, 1);
        assert_eq!(stats.total_focused_minutes, 75);
        assert_eq!(stats.current_streak, 2);
        assert_eq!(stats.longest_streak, 2);
        assert_eq!(stats.last_7_days.len(), 7);
        assert_eq!(stats.last_7_days[6].focused_minutes, 50);
        assert_eq!(stats.last_7_days[5].focused_minutes, 25);

        // JSON export should deserialize cleanly
        let json_str = db.export_json(today).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json_str).unwrap();
        assert_eq!(parsed["stats"]["currentStreak"], 2);
        assert_eq!(parsed["sessions"].as_array().unwrap().len(), 2);

        // CSV export should escape commas and quotes properly
        let csv_str = db.export_csv().unwrap();
        assert!(csv_str.starts_with("id,completed_date,completed_at,preset"));
        assert!(csv_str.contains("\"Ship MVP, v0.1 \"\"Beta\"\"\""));
    }
}
