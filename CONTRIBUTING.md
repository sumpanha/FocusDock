# Contributing to FocusDock

Thank you for your interest in contributing to **FocusDock**! FocusDock is a free, local-first, open-source deep-work companion with zero accounts, zero telemetry, and zero subscriptions.

## Development Prerequisites

- **Node.js** 20+ and **npm** 10+
- **Rust** (stable toolchain via [rustup](https://rustup.rs/))
- **Platform dependencies for Tauri v2**:
  - **Linux (Debian/Ubuntu)**: `sudo apt-get install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`
  - **Linux (Fedora)**: `sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel`
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)
  - **Windows**: Microsoft C++ Build Tools & WebView2 Runtime

## Getting Started

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/sumpanha/FocusDock.git
   cd FocusDock
   ```
2. Install frontend dependencies:
   ```bash
   npm install
   ```
3. Launch the desktop app in development mode:
   ```bash
   npm run tauri dev
   ```
   Or preview the UI in a browser (uses safe in-memory mock bindings when outside Tauri):
   ```bash
   npm run dev
   ```

## Code Organization

- `src/` — React + TypeScript + Tailwind CSS frontend
  - `src/components/` — Modular UI views and reusable widgets
  - `src/hooks/` — Timer, keyboard shortcuts, and theme state hooks
  - `src/lib/` — Typed Tauri IPC wrappers (`tauri.ts`) and Web Audio chime (`chime.ts`)
  - `src/types/` — Shared TypeScript domain interfaces matching Rust structs
- `src-tauri/src/` — Modular Rust backend
  - `db.rs` — Bundled SQLite schema, CRUD, streak calculation, JSON/CSV exports
  - `blocker.rs` — Safe hosts-file marker engine, backup & crash recovery, `sysinfo` process blocking
  - `tray.rs` — System tray icon, live timer status, and menu actions
  - `commands.rs` — `#[tauri::command]` IPC handlers
  - `lib.rs` — App state wiring, startup crash recovery, and Tauri builder

## Quality Checks Before Opening a PR

Please make sure all checks pass locally:

```bash
# TypeScript typecheck
npx tsc --noEmit

# Frontend production build
npm run build

# Rust check & unit tests (never mutates system /etc/hosts)
cd src-tauri
cargo check
cargo test
```

## Guidelines

- **Privacy first**: Never add analytics, network calls, telemetry, or account walls.
- **Safety first**: Any changes to `blocker.rs` must keep hosts-file tests isolated to temporary files and preserve crash-recovery guarantees.
- **Keep commits focused**: One clear change per commit with a descriptive message.
- **Friendly Rust comments**: FocusDock includes short comments bridging Rust concepts for developers coming from Java/OOP backgrounds—keep new Rust code equally clear and readable.
