use chrono::Local;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;
use sysinfo::{ProcessesToUpdate, System};
use thiserror::Error;

pub const FOCUSDOCK_START: &str = "# FOCUSDOCK_START";
pub const FOCUSDOCK_END: &str = "# FOCUSDOCK_END";

/// Critical OS / self process names that FocusDock will NEVER terminate.
const PROTECTED_PROCESSES: &[&str] = &[
    "focusdock",
    "systemd",
    "init",
    "launchd",
    "windowserver",
    "finder",
    "dock",
    "explorer",
    "csrss",
    "wininit",
    "winlogon",
    "lsass",
    "services",
    "svchost",
    "dwm",
    "smss",
    "dbus-daemon",
    "gnome-shell",
    "kwin",
    "xorg",
    "xwayland",
    "plasmashell",
    "pipewire",
    "pulseaudio",
];

#[derive(Debug, Error)]
pub enum BlockerError {
    #[error("Invalid domain '{0}': please enter a valid hostname like youtube.com")]
    InvalidDomain(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockerActionResult {
    pub success: bool,
    pub active: bool,
    pub blocked_count: usize,
    pub elevation_required: bool,
    pub elevation_declined: bool,
    pub hosts_path: String,
    pub backup_path: Option<String>,
    pub manual_snippet: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryReport {
    pub stale_found: bool,
    pub recovered: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBlockEvent {
    pub process_name: String,
    pub pid: u32,
    pub action: String, // "dry_run_match" | "terminated" | "terminate_failed"
    pub timestamp: String,
}

/// Returns the platform-specific hosts file path.
pub fn default_hosts_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        PathBuf::from(r"C:\Windows\System32\drivers\etc\hosts")
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from("/etc/hosts")
    }
}

/// Normalizes and strictly validates a user-entered domain name to prevent hosts-file injection.
///
/// Examples:
/// - `"https://www.YouTube.com/watch?v=123"` -> `Ok("youtube.com")`
/// - `"reddit.com "` -> `Ok("reddit.com")`
/// - `"bad.com\n127.0.0.1 evil"` -> `Err(InvalidDomain)`
pub fn normalize_domain(raw: &str) -> Result<String, BlockerError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\n') || trimmed.contains('\r') {
        return Err(BlockerError::InvalidDomain(raw.to_string()));
    }

    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);

    // Strip path, query, fragment, and optional port.
    let host_part = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();

    let normalized = host_part
        .strip_prefix("www.")
        .unwrap_or(&host_part)
        .trim_end_matches('.');

    if normalized.is_empty()
        || normalized.len() > 253
        || !normalized.contains('.')
        || normalized == "localhost"
    {
        return Err(BlockerError::InvalidDomain(raw.to_string()));
    }

    // Validate RFC-like hostname labels strictly (ASCII letters, digits, hyphens).
    for label in normalized.split('.') {
        if label.is_empty()
            || label.len() > 63
            || label.starts_with('-')
            || label.ends_with('-')
            || !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err(BlockerError::InvalidDomain(raw.to_string()));
        }
    }

    Ok(normalized.to_string())
}

/// Checks whether a hosts file string currently contains FocusDock's block markers.
pub fn has_focusdock_markers(content: &str) -> bool {
    content.lines().any(|line| line.trim() == FOCUSDOCK_START)
}

/// Builds the clearly delimited `# FOCUSDOCK_START` .. `# FOCUSDOCK_END` hosts block.
pub fn build_block_section(domains: &[String]) -> String {
    let mut lines = Vec::new();
    lines.push(FOCUSDOCK_START.to_string());
    lines.push(
        "# Managed automatically by FocusDock. Safely removed when your focus session ends."
            .to_string(),
    );

    // Deduplicate while keeping alphabetical order.
    let unique: BTreeSet<&str> = domains.iter().map(|s| s.as_str()).collect();
    for domain in unique {
        lines.push(format!("127.0.0.1 {domain}"));
        lines.push(format!("::1 {domain}"));
        if !domain.starts_with("www.") {
            lines.push(format!("127.0.0.1 www.{domain}"));
            lines.push(format!("::1 www.{domain}"));
        }
    }
    lines.push(FOCUSDOCK_END.to_string());
    lines.join("\n")
}

/// Pure function that removes any `# FOCUSDOCK_START` .. `# FOCUSDOCK_END` section from `content`,
/// leaving all pre-existing user entries intact.
///
/// Returns `(cleaned_content, removed_anything)`.
pub fn strip_focusdock_block(content: &str) -> (String, bool) {
    let line_ending = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };

    let mut kept_lines: Vec<&str> = Vec::new();
    let mut inside_block = false;
    let mut found_markers = false;

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed == FOCUSDOCK_START {
            inside_block = true;
            found_markers = true;
            continue;
        }
        if inside_block {
            if trimmed == FOCUSDOCK_END {
                inside_block = false;
            }
            continue;
        }
        kept_lines.push(line);
    }

    // Trim extra trailing blank lines that were added right before `# FOCUSDOCK_START`.
    if found_markers {
        while kept_lines
            .last()
            .map(|l| l.trim().is_empty())
            .unwrap_or(false)
        {
            kept_lines.pop();
        }
    }

    let mut cleaned = kept_lines.join(line_ending);
    if !cleaned.is_empty() {
        cleaned.push_str(line_ending);
    }

    (cleaned, found_markers)
}

/// Pure function that idempotently inserts or replaces the FocusDock block inside `content`.
pub fn apply_focusdock_block(content: &str, domains: &[String]) -> String {
    let line_ending = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let (base, _) = strip_focusdock_block(content);

    if domains.is_empty() {
        return base;
    }

    let section = build_block_section(domains).replace('\n', line_ending);
    if base.is_empty() {
        format!("{section}{line_ending}")
    } else {
        format!("{base}{line_ending}{section}{line_ending}")
    }
}

/// Saves a safety backup of the hosts file inside `backup_dir` (clean of FocusDock markers).
pub fn backup_hosts_file(hosts_path: &Path, backup_dir: &Path) -> Result<PathBuf, BlockerError> {
    fs::create_dir_all(backup_dir)?;
    let current = fs::read_to_string(hosts_path).unwrap_or_default();
    let (clean_content, _) = strip_focusdock_block(&current);

    let original_backup = backup_dir.join("hosts.focusdock.original.bak");
    if !original_backup.exists() {
        fs::write(&original_backup, &clean_content)?;
    }

    let latest_backup = backup_dir.join("hosts.focusdock.latest.bak");
    fs::write(&latest_backup, &clean_content)?;
    Ok(latest_backup)
}

/// Applies the website blocklist to `hosts_path`.
///
/// Java-to-Rust note:
/// Notice we take `&Path` and `&[String]` (borrowed references). That lets unit tests pass
/// a temporary file path in `std::env::temp_dir()` while production passes `/etc/hosts`,
/// with zero duplication and zero risk of mutating the real system hosts file during tests.
pub fn apply_hosts_block_to_path(
    hosts_path: &Path,
    backup_dir: &Path,
    domains: &[String],
    allow_elevation: bool,
) -> BlockerActionResult {
    let hosts_path_str = hosts_path.display().to_string();

    if domains.is_empty() {
        return remove_hosts_block_from_path(hosts_path, backup_dir, allow_elevation);
    }

    // Validate every domain before touching disk.
    let mut sanitized = Vec::with_capacity(domains.len());
    for d in domains {
        match normalize_domain(d) {
            Ok(clean) => sanitized.push(clean),
            Err(err) => {
                return BlockerActionResult {
                    success: false,
                    active: false,
                    blocked_count: 0,
                    elevation_required: false,
                    elevation_declined: false,
                    hosts_path: hosts_path_str,
                    backup_path: None,
                    manual_snippet: None,
                    message: err.to_string(),
                };
            }
        }
    }

    let current = match fs::read_to_string(hosts_path) {
        Ok(text) => text,
        Err(err) => {
            return BlockerActionResult {
                success: false,
                active: false,
                blocked_count: 0,
                elevation_required: err.kind() == ErrorKind::PermissionDenied,
                elevation_declined: false,
                hosts_path: hosts_path_str,
                backup_path: None,
                manual_snippet: Some(build_block_section(&sanitized)),
                message: format!("Could not read hosts file: {err}"),
            };
        }
    };

    let backup_path = backup_hosts_file(hosts_path, backup_dir)
        .ok()
        .map(|p| p.display().to_string());

    let updated = apply_focusdock_block(&current, &sanitized);
    let snippet = build_block_section(&sanitized);

    match write_hosts_with_fallback(hosts_path, backup_dir, &updated, allow_elevation) {
        WriteOutcome::Written => BlockerActionResult {
            success: true,
            active: true,
            blocked_count: sanitized.len(),
            elevation_required: false,
            elevation_declined: false,
            hosts_path: hosts_path_str,
            backup_path,
            manual_snippet: None,
            message: format!(
                "Blocked {} distracting website(s) safely using FocusDock markers.",
                sanitized.len()
            ),
        },
        WriteOutcome::ElevationDeclined(reason) => BlockerActionResult {
            success: false,
            active: false,
            blocked_count: 0,
            elevation_required: true,
            elevation_declined: true,
            hosts_path: hosts_path_str,
            backup_path,
            manual_snippet: Some(snippet),
            message: reason,
        },
        WriteOutcome::Failed(reason) => BlockerActionResult {
            success: false,
            active: false,
            blocked_count: 0,
            elevation_required: false,
            elevation_declined: false,
            hosts_path: hosts_path_str,
            backup_path,
            manual_snippet: Some(snippet),
            message: reason,
        },
    }
}

/// Removes FocusDock's `# FOCUSDOCK_START` .. `# FOCUSDOCK_END` section from `hosts_path`.
pub fn remove_hosts_block_from_path(
    hosts_path: &Path,
    backup_dir: &Path,
    allow_elevation: bool,
) -> BlockerActionResult {
    let hosts_path_str = hosts_path.display().to_string();

    let current = match fs::read_to_string(hosts_path) {
        Ok(text) => text,
        Err(err) => {
            return BlockerActionResult {
                success: false,
                active: false,
                blocked_count: 0,
                elevation_required: err.kind() == ErrorKind::PermissionDenied,
                elevation_declined: false,
                hosts_path: hosts_path_str,
                backup_path: None,
                manual_snippet: None,
                message: format!("Could not read hosts file: {err}"),
            };
        }
    };

    let (cleaned, had_markers) = strip_focusdock_block(&current);
    if !had_markers {
        return BlockerActionResult {
            success: true,
            active: false,
            blocked_count: 0,
            elevation_required: false,
            elevation_declined: false,
            hosts_path: hosts_path_str,
            backup_path: None,
            manual_snippet: None,
            message: "Hosts file is already clean — no active FocusDock block found.".to_string(),
        };
    }

    match write_hosts_with_fallback(hosts_path, backup_dir, &cleaned, allow_elevation) {
        WriteOutcome::Written => BlockerActionResult {
            success: true,
            active: false,
            blocked_count: 0,
            elevation_required: false,
            elevation_declined: false,
            hosts_path: hosts_path_str,
            backup_path: None,
            manual_snippet: None,
            message: "Restored hosts file and unblocked all websites.".to_string(),
        },
        WriteOutcome::ElevationDeclined(reason) => BlockerActionResult {
            success: false,
            active: true,
            blocked_count: 0,
            elevation_required: true,
            elevation_declined: true,
            hosts_path: hosts_path_str,
            backup_path: None,
            manual_snippet: None,
            message: reason,
        },
        WriteOutcome::Failed(reason) => BlockerActionResult {
            success: false,
            active: true,
            blocked_count: 0,
            elevation_required: false,
            elevation_declined: false,
            hosts_path: hosts_path_str,
            backup_path: None,
            manual_snippet: None,
            message: reason,
        },
    }
}

/// Startup crash-recovery routine: if `# FOCUSDOCK_START` markers were left behind after an
/// unexpected crash or power loss, cleans them up immediately so websites never stay stuck blocked.
pub fn recover_stale_hosts_block(
    hosts_path: &Path,
    backup_dir: &Path,
    allow_elevation: bool,
) -> RecoveryReport {
    let content = match fs::read_to_string(hosts_path) {
        Ok(c) => c,
        Err(_) => {
            return RecoveryReport {
                stale_found: false,
                recovered: false,
                message: "No crash recovery needed.".to_string(),
            };
        }
    };

    if !has_focusdock_markers(&content) {
        return RecoveryReport {
            stale_found: false,
            recovered: false,
            message: "Hosts file clean on startup.".to_string(),
        };
    }

    let result = remove_hosts_block_from_path(hosts_path, backup_dir, allow_elevation);
    if result.success {
        RecoveryReport {
            stale_found: true,
            recovered: true,
            message: "Detected leftover website blocks from a previous interrupted session and automatically restored your hosts file.".to_string(),
        }
    } else {
        RecoveryReport {
            stale_found: true,
            recovered: false,
            message: format!(
                "Leftover FocusDock entries were detected in {} from an earlier session, but automatic cleanup needs administrator permission: {}",
                hosts_path.display(),
                result.message
            ),
        }
    }
}

enum WriteOutcome {
    Written,
    ElevationDeclined(String),
    Failed(String),
}

fn write_hosts_with_fallback(
    hosts_path: &Path,
    backup_dir: &Path,
    new_content: &str,
    allow_elevation: bool,
) -> WriteOutcome {
    // 1. Try direct write first (succeeds in tests, elevated runs, or custom-permission hosts).
    match fs::write(hosts_path, new_content) {
        Ok(()) => return WriteOutcome::Written,
        Err(err) if err.kind() == ErrorKind::PermissionDenied => {
            if !allow_elevation {
                return WriteOutcome::ElevationDeclined(
                    "Administrator permission is required to modify the system hosts file."
                        .to_string(),
                );
            }
        }
        Err(err) => {
            return WriteOutcome::Failed(format!("Failed writing hosts file: {err}"));
        }
    }

    // 2. Stage new content in a temporary file inside our app data directory and request
    //    OS-native elevation to copy it atomically over the hosts file.
    if let Err(err) = fs::create_dir_all(backup_dir) {
        return WriteOutcome::Failed(format!("Could not prepare staging directory: {err}"));
    }

    let staged_path = backup_dir.join("hosts.focusdock.staged");
    if let Err(err) = fs::write(&staged_path, new_content) {
        return WriteOutcome::Failed(format!("Could not write staged hosts file: {err}"));
    }

    let elevated = run_elevated_copy(&staged_path, hosts_path);
    let _ = fs::remove_file(&staged_path);

    elevated
}

#[cfg(target_os = "linux")]
fn run_elevated_copy(src: &Path, dest: &Path) -> WriteOutcome {
    let status = Command::new("pkexec")
        .arg("cp")
        .arg(src)
        .arg(dest)
        .status();

    match status {
        Ok(s) if s.success() => WriteOutcome::Written,
        Ok(_) => WriteOutcome::ElevationDeclined(
            "OS administrator prompt was cancelled or denied. Website blocking was skipped, while your timer, tasks, and app blocker continue normally.".to_string(),
        ),
        Err(_) => WriteOutcome::ElevationDeclined(
            "Polkit elevation (`pkexec`) is unavailable on this Linux environment. You can run FocusDock with elevated permissions or apply the hosts snippet manually.".to_string(),
        ),
    }
}

#[cfg(target_os = "macos")]
fn run_elevated_copy(src: &Path, dest: &Path) -> WriteOutcome {
    let src_escaped = src.display().to_string().replace('"', "\\\"");
    let dest_escaped = dest.display().to_string().replace('"', "\\\"");
    let script = format!(
        "do shell script \"cp \\\"{src_escaped}\\\" \\\"{dest_escaped}\\\"\" with administrator privileges"
    );

    let status = Command::new("osascript").arg("-e").arg(script).status();
    match status {
        Ok(s) if s.success() => WriteOutcome::Written,
        _ => WriteOutcome::ElevationDeclined(
            "macOS administrator permission was declined. Website blocking was skipped, while your timer, tasks, and app blocker continue normally.".to_string(),
        ),
    }
}

#[cfg(target_os = "windows")]
fn run_elevated_copy(src: &Path, dest: &Path) -> WriteOutcome {
    let cmd_args = format!(
        "/c copy /Y \"{}\" \"{}\"",
        src.display(),
        dest.display()
    );
    let ps_script = format!(
        "Start-Process cmd -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '{}'",
        cmd_args.replace('\'', "''")
    );

    let status = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
        .status();

    match status {
        Ok(s) if s.success() => WriteOutcome::Written,
        _ => WriteOutcome::ElevationDeclined(
            "Windows UAC administrator permission was declined. Website blocking was skipped, while your timer, tasks, and app blocker continue normally.".to_string(),
        ),
    }
}

// -----------------------------------------------------------------------------
// Cross-Platform Desktop App Blocker (`sysinfo`)
// -----------------------------------------------------------------------------

fn normalize_proc_name(name: &str) -> String {
    let lower = name.trim().to_ascii_lowercase();
    lower.strip_suffix(".exe").unwrap_or(&lower).to_string()
}

pub fn is_protected_process(name: &str) -> bool {
    let norm = normalize_proc_name(name);
    PROTECTED_PROCESSES.iter().any(|p| norm == *p || norm.starts_with(&format!("{p}-")))
}

/// Checks running desktop processes against `blocked_names`.
///
/// - When `dry_run` is `true`, matching processes are only logged and returned without termination.
/// - When `dry_run` is `false`, matching non-protected processes are terminated safely.
pub fn enforce_app_blocklist(blocked_names: &[String], dry_run: bool) -> Vec<AppBlockEvent> {
    let targets: Vec<String> = blocked_names
        .iter()
        .map(|s| normalize_proc_name(s))
        .filter(|s| !s.is_empty() && !is_protected_process(s))
        .collect();

    if targets.is_empty() {
        return Vec::new();
    }

    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let self_pid = std::process::id();
    let timestamp = Local::now().format("%H:%M:%S").to_string();
    let mut events = Vec::new();

    for (pid, process) in sys.processes() {
        let pid_u32 = pid.as_u32();
        if pid_u32 == self_pid {
            continue;
        }

        let proc_raw = process.name().to_string_lossy().to_string();
        let proc_norm = normalize_proc_name(&proc_raw);

        if is_protected_process(&proc_norm) {
            continue;
        }

        let matched = targets
            .iter()
            .any(|target| proc_norm == *target || proc_norm.contains(target));

        if matched {
            let action = if dry_run {
                "dry_run_match".to_string()
            } else if process.kill() {
                "terminated".to_string()
            } else {
                "terminate_failed".to_string()
            };

            events.push(AppBlockEvent {
                process_name: proc_raw,
                pid: pid_u32,
                action,
                timestamp: timestamp.clone(),
            });
        }
    }

    events
}

/// Returns a sorted, deduplicated list of currently running non-system desktop process names
/// so users can easily add running apps to their blocklist.
pub fn list_running_apps() -> Vec<String> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let self_pid = std::process::id();
    let mut names = BTreeSet::new();

    for (pid, process) in sys.processes() {
        if pid.as_u32() == self_pid {
            continue;
        }
        let raw = process.name().to_string_lossy().trim().to_string();
        if raw.is_empty() || raw.len() < 2 || raw.starts_with('[') {
            continue;
        }
        if is_protected_process(&raw) {
            continue;
        }
        names.insert(raw);
    }

    names.into_iter().take(120).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "focusdock_test_{}_{}_{}",
            label,
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn normalize_domain_sanitizes_and_rejects_injection() {
        assert_eq!(
            normalize_domain("https://www.YouTube.com/watch?v=abc").unwrap(),
            "youtube.com"
        );
        assert_eq!(normalize_domain("  Reddit.com/r/rust ").unwrap(), "reddit.com");
        assert_eq!(normalize_domain("news.ycombinator.com:443").unwrap(), "news.ycombinator.com");

        // Must reject injection attempts, whitespace, empty strings, and localhost.
        assert!(normalize_domain("youtube.com\n127.0.0.1 evil.com").is_err());
        assert!(normalize_domain("not a domain").is_err());
        assert!(normalize_domain("localhost").is_err());
        assert!(normalize_domain("").is_err());
    }

    #[test]
    fn hosts_marker_insertion_idempotency_and_removal_on_temp_file() {
        let temp_dir = unique_temp_dir("hosts_markers");
        let temp_hosts = temp_dir.join("hosts");
        let backup_dir = temp_dir.join("backups");

        let original_hosts = "\
127.0.0.1 localhost
::1 localhost
192.168.1.50 dev.internal
";
        fs::write(&temp_hosts, original_hosts).expect("write initial temp hosts");

        // 1. Apply website blocklist to temp hosts file (never touches /etc/hosts).
        let domains = vec!["youtube.com".to_string(), "reddit.com".to_string()];
        let apply_res = apply_hosts_block_to_path(&temp_hosts, &backup_dir, &domains, false);
        assert!(apply_res.success, "apply should succeed: {}", apply_res.message);
        assert!(apply_res.active);
        assert_eq!(apply_res.blocked_count, 2);

        let after_apply = fs::read_to_string(&temp_hosts).unwrap();
        assert!(after_apply.contains("192.168.1.50 dev.internal"));
        assert!(after_apply.contains(FOCUSDOCK_START));
        assert!(after_apply.contains("127.0.0.1 youtube.com"));
        assert!(after_apply.contains("::1 www.reddit.com"));
        assert!(after_apply.contains(FOCUSDOCK_END));

        // Verify backup file was created cleanly without FocusDock markers.
        let original_bak = backup_dir.join("hosts.focusdock.original.bak");
        assert!(original_bak.exists());
        let bak_content = fs::read_to_string(&original_bak).unwrap();
        assert!(!has_focusdock_markers(&bak_content));
        assert!(bak_content.contains("192.168.1.50 dev.internal"));

        // 2. Re-applying with a new list must be idempotent (only one marker block).
        let updated_domains = vec!["tiktok.com".to_string()];
        let reapply_res =
            apply_hosts_block_to_path(&temp_hosts, &backup_dir, &updated_domains, false);
        assert!(reapply_res.success);
        let after_reapply = fs::read_to_string(&temp_hosts).unwrap();
        assert_eq!(after_reapply.matches(FOCUSDOCK_START).count(), 1);
        assert_eq!(after_reapply.matches(FOCUSDOCK_END).count(), 1);
        assert!(after_reapply.contains("127.0.0.1 tiktok.com"));
        assert!(!after_reapply.contains("youtube.com"));

        // 3. Startup crash recovery removes leftover markers and restores original content.
        let recovery = recover_stale_hosts_block(&temp_hosts, &backup_dir, false);
        assert!(recovery.stale_found);
        assert!(recovery.recovered);

        let after_recovery = fs::read_to_string(&temp_hosts).unwrap();
        assert!(!has_focusdock_markers(&after_recovery));
        assert_eq!(after_recovery, original_hosts);

        // 4. Second recovery run should report clean (no-op).
        let second_recovery = recover_stale_hosts_block(&temp_hosts, &backup_dir, false);
        assert!(!second_recovery.stale_found);
        assert!(!second_recovery.recovered);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn protected_process_guard_prevents_killing_self_or_os() {
        assert!(is_protected_process("focusdock"));
        assert!(is_protected_process("FocusDock.exe"));
        assert!(is_protected_process("explorer.exe"));
        assert!(is_protected_process("systemd"));
        assert!(!is_protected_process("Discord"));
        assert!(!is_protected_process("steam.exe"));
    }
}
