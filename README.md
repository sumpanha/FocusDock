<div align="center">
  <img src="public/icon.png" alt="FocusDock Logo" width="112" height="112" />
  <h1>FocusDock</h1>
  <p><strong>Free, local-first, open-source deep-work timer, daily task queue, and distraction blocker for Windows, macOS, and Linux.</strong></p>
  <p>Zero accounts · Zero cloud tracking · Zero subscriptions</p>
</div>

---

## Quick Install

### Linux & macOS (One Command)
```bash
curl -fsSL https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/install.sh | bash
```
- Downloads the latest prebuilt release automatically (`.AppImage` + desktop launcher on Linux, `.dmg` on macOS Apple Silicon & Intel), or falls back to building locally from source if no release is published yet.
- After installing on Linux, launch **FocusDock** from your application menu or run `focusdock` in your terminal.
- To force a local source build: `curl -fsSL https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/install.sh | bash -s -- --from-source`

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/install.ps1 | iex
```

### Uninstall (Linux & macOS)
```bash
curl -fsSL https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/uninstall.sh | bash
```
*(Pass `--purge` via `bash -s -- --purge` if you also want to delete your local SQLite focus history.)*

---

## Features

### Focus Timer & System Tray
- **Flexible Presets**: Pomodoro (`25/5`), Deep Work (`50/10`), and Custom focus/break durations.
- **Full Controls & Shortcuts**: Start, Pause, Resume, Reset, and Skip Break—with `Space` to start/pause and `R` to reset.
- **Live Circular Progress Ring & Compact Mini-Mode**: Clean midnight-navy interface (plus Light Mode toggle) and a compact Mini-Mode window for staying out of your way while you work.
- **System Tray Integration**: Live session status and countdown in the system tray menu with quick Start/Pause, Reset, Show/Hide, and Quit actions.
- **Native Notifications & Built-in Chime**: Cross-platform desktop notifications paired with a gentle synthesized chime (Web Audio API, no external audio files).

### Daily Task Queue
- Add, edit, check off, reorder, and delete tasks for today.
- Pick an **Active Focus Task** so every completed focus session automatically logs time spent directly to that task in SQLite.

### Local Distraction Blocker (Safe & Cross-Platform)
- **Safe Website Blocker**:
  - Add and toggle distracting domains (e.g., `youtube.com`, `reddit.com`, `tiktok.com`).
  - Edits your system hosts file safely inside explicit `# FOCUSDOCK_START` / `# FOCUSDOCK_END` markers.
  - Automatic backup before edits + **startup crash-recovery** so sites never stay stuck blocked if the app or OS exits unexpectedly.
  - **Graceful Elevation Fallback**: If OS administrator elevation is declined or unavailable, FocusDock explains why and offers a manual copyable block snippet while keeping all other features working seamlessly.
- **Desktop App Blocker**:
  - Add distracting app process names (e.g., `Discord`, `Steam`, `Slack`) or scan currently running apps.
  - Periodically inspects running processes via `sysinfo` during active focus sessions.
  - Includes a toggleable **Dry-Run / Test Mode** that logs matches without terminating processes.

### Local Stats & Streaks
- All tasks, focus sessions, blocklists, and preferences stay 100% local in a bundled SQLite database inside your OS app data directory.
- Dashboard with today's focused minutes, current & longest daily streaks, a 7-day focus bar chart, and one-click **JSON** and **CSV** export.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop Framework | [Tauri v2](https://v2.tauri.app/) |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| Backend | Rust (modular Tauri commands) |
| Local Database | SQLite via `rusqlite` (`bundled` feature — no external SQLite required) |
| System Integration | Tauri System Tray, `tauri-plugin-notification`, `sysinfo` |

---

## Architecture Overview

```text
FocusDock/
├── src/                        # React + TypeScript + Tailwind UI
│   ├── assets/                 # Transparent FocusDock logo asset
│   ├── components/             # Timer, TaskQueue, Blocker, Stats, MiniMode, Modals
│   ├── hooks/                  # useFocusTimer, useTheme, useKeyboardShortcuts
│   ├── lib/                    # Typed Tauri IPC bridge (tauri.ts) & chime synth
│   └── types/                  # Shared frontend domain types
├── src-tauri/                  # Rust + Tauri v2 backend
│   ├── capabilities/           # Tauri v2 security capability permissions
│   ├── icons/                  # Cross-platform app & tray icons
│   └── src/
│       ├── db.rs               # Bundled SQLite schema, CRUD, streaks, JSON/CSV export
│       ├── blocker.rs          # Safe hosts-file marker engine, crash recovery & sysinfo blocker
│       ├── tray.rs             # System tray status updates & menu actions
│       ├── commands.rs         # Modular #[tauri::command] IPC endpoints
│       ├── lib.rs              # App state, startup recovery & Tauri builder
│       └── main.rs             # Binary entry point
├── scripts/                    # One-line installers (install.sh, install.ps1, uninstall.sh)
└── .github/workflows/          # CI verification & multi-OS Tauri releases
```

> **Coming from Java?** Every Rust module in `src-tauri/src/` includes concise comments explaining Rust ownership/borrowing, `Result`/`Option` error handling, and Tauri `State` / `Mutex` concurrency in familiar terms.

---

## Development Setup

### Prerequisites
- **Node.js** 20+ & **npm** 10+
- **Rust** stable toolchain (`rustup`)
- Platform Tauri v2 build dependencies (see [CONTRIBUTING.md](CONTRIBUTING.md))

### Run Locally

```bash
# 1. Install frontend dependencies
npm install

# 2. Run the full Tauri desktop app
npm run tauri dev
```

To iterate on UI styling in a standard browser without launching the Rust shell:

```bash
npm run dev
```

### Build & Verify

```bash
# TypeScript typecheck
npx tsc --noEmit

# Frontend bundle
npm run build

# Rust compile check & unit tests (hosts tests run strictly on temp files)
cd src-tauri && cargo check && cargo test
```

---

## Releases

Pushing a version tag matching `v*` automatically triggers `.github/workflows/release.yml` using `tauri-apps/tauri-action` to build and publish native installers so users can install via the one-line scripts **without needing Rust or Node.js**:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Published installers attached to each release:
- **Windows**: `.msi` and `.exe` (NSIS)
- **macOS**: `.dmg` for Apple Silicon (`aarch64`) and Intel (`x86_64`)
- **Linux**: `.AppImage` and `.deb`

---

## Contributing

Contributions, bug reports, and ideas are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

Released under the [MIT License](LICENSE).
