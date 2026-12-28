import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type {
  AppBlockEvent,
  AppSettings,
  BlockedApp,
  BlockedSite,
  BlockerActionResult,
  FocusSession,
  RecoveryReport,
  StatsOverview,
  Task,
} from "../types";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

// -----------------------------------------------------------------------------
// In-Browser Mock Fallback (allows running `npm run dev` in a regular browser)
// -----------------------------------------------------------------------------
interface MockStore {
  nextId: number;
  tasks: Task[];
  sessions: FocusSession[];
  sites: BlockedSite[];
  apps: BlockedApp[];
  settings: AppSettings;
  appLog: AppBlockEvent[];
}

const MOCK_KEY = "focusdock_browser_mock_v1";

function loadMock(): MockStore {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(MOCK_KEY);
    if (raw) return JSON.parse(raw) as MockStore;
  } catch {
    // ignore storage errors
  }
  return {
    nextId: 100,
    tasks: [
      {
        id: 1,
        title: "Deep work: finish core feature spec",
        completed: false,
        sortOrder: 0,
        focusedSeconds: 1500,
        createdDate: today,
        createdAt: new Date().toISOString(),
      },
      {
        id: 2,
        title: "Review pull requests and unblock teammates",
        completed: false,
        sortOrder: 1,
        focusedSeconds: 0,
        createdDate: today,
        createdAt: new Date().toISOString(),
      },
    ],
    sessions: [],
    sites: [
      { id: 1, domain: "youtube.com", enabled: true },
      { id: 2, domain: "reddit.com", enabled: true },
      { id: 3, domain: "tiktok.com", enabled: true },
      { id: 4, domain: "x.com", enabled: true },
    ],
    apps: [
      { id: 1, processName: "Discord", enabled: false },
      { id: 2, processName: "Steam", enabled: false },
      { id: 3, processName: "Slack", enabled: false },
    ],
    settings: {
      customFocusMinutes: 35,
      customBreakMinutes: 7,
      blockerDryRun: true,
      websiteBlockingEnabled: false,
      appBlockingEnabled: false,
      soundEnabled: true,
    },
    appLog: [],
  };
}

function saveMock(store: MockStore): void {
  try {
    localStorage.setItem(MOCK_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

function computeMockStats(store: MockStore): StatsOverview {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const todaySessions = store.sessions.filter((s) => s.completedDate === todayStr);
  const todaySec = todaySessions.reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalSec = store.sessions.reduce((acc, s) => acc + s.durationSeconds, 0);

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    const date = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: "short" });
    const matching = store.sessions.filter((s) => s.completedDate === date);
    const secs = matching.reduce((acc, s) => acc + s.durationSeconds, 0);
    return {
      date,
      label,
      focusedMinutes: Math.round(secs / 60),
      sessionCount: matching.length,
    };
  });

  const hasToday = todaySessions.length > 0;
  return {
    todayFocusedMinutes: Math.round(todaySec / 60),
    todaySessions: todaySessions.length,
    totalFocusedMinutes: Math.round(totalSec / 60),
    totalSessions: store.sessions.length,
    currentStreak: hasToday ? 1 : 0,
    longestStreak: hasToday ? 1 : 0,
    last7Days,
    recentSessions: store.sessions.slice(0, 15),
  };
}

// -----------------------------------------------------------------------------
// Typed Tauri IPC Commands
// -----------------------------------------------------------------------------

export async function getTasks(): Promise<Task[]> {
  if (!isTauriRuntime()) {
    return loadMock().tasks.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return invoke<Task[]>("get_tasks");
}

export async function addTask(title: string): Promise<Task> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const task: Task = {
      id: ++store.nextId,
      title: title.trim(),
      completed: false,
      sortOrder: store.tasks.length,
      focusedSeconds: 0,
      createdDate: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    store.tasks.push(task);
    saveMock(store);
    return task;
  }
  return invoke<Task>("add_task", { title });
}

export async function updateTask(
  id: number,
  updates: { title?: string; completed?: boolean }
): Promise<Task> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const found = store.tasks.find((t) => t.id === id);
    if (!found) throw new Error("Task not found");
    if (updates.title !== undefined) found.title = updates.title.trim();
    if (updates.completed !== undefined) found.completed = updates.completed;
    saveMock(store);
    return found;
  }
  return invoke<Task>("update_task", {
    id,
    title: updates.title ?? null,
    completed: updates.completed ?? null,
  });
}

export async function deleteTask(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    store.tasks = store.tasks.filter((t) => t.id !== id);
    saveMock(store);
    return;
  }
  return invoke<void>("delete_task", { id });
}

export async function reorderTasks(orderedIds: number[]): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    orderedIds.forEach((id, idx) => {
      const t = store.tasks.find((item) => item.id === id);
      if (t) t.sortOrder = idx;
    });
    store.tasks.sort((a, b) => a.sortOrder - b.sortOrder);
    saveMock(store);
    return;
  }
  return invoke<void>("reorder_tasks", { orderedIds });
}

export async function recordFocusSession(
  taskId: number | null,
  preset: string,
  durationSeconds: number
): Promise<FocusSession> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const task = taskId ? store.tasks.find((t) => t.id === taskId) : undefined;
    if (task) task.focusedSeconds += durationSeconds;
    const session: FocusSession = {
      id: ++store.nextId,
      taskId: task?.id ?? null,
      taskTitle: task?.title ?? null,
      preset,
      durationSeconds,
      completedDate: new Date().toISOString().slice(0, 10),
      completedAt: new Date().toISOString(),
    };
    store.sessions.unshift(session);
    saveMock(store);
    return session;
  }
  return invoke<FocusSession>("record_focus_session", {
    taskId,
    preset,
    durationSeconds,
  });
}

export async function getStats(): Promise<StatsOverview> {
  if (!isTauriRuntime()) {
    return computeMockStats(loadMock());
  }
  return invoke<StatsOverview>("get_stats");
}

export async function exportDataJson(): Promise<string> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        stats: computeMockStats(store),
        tasks: store.tasks,
        sessions: store.sessions,
      },
      null,
      2
    );
  }
  return invoke<string>("export_data_json");
}

export async function exportDataCsv(): Promise<string> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const rows = [
      "id,completed_date,completed_at,preset,duration_minutes,duration_seconds,task_title",
      ...store.sessions.map(
        (s) =>
          `${s.id},${s.completedDate},${s.completedAt},${s.preset},${Math.round(
            s.durationSeconds / 60
          )},${s.durationSeconds},"${(s.taskTitle ?? "").replace(/"/g, '""')}"`
      ),
    ];
    return rows.join("\n") + "\n";
  }
  return invoke<string>("export_data_csv");
}

export async function getSettings(): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    return loadMock().settings;
  }
  return invoke<AppSettings>("get_settings");
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    store.settings = settings;
    saveMock(store);
    return;
  }
  return invoke<void>("save_settings", { settings });
}

export async function getBlockedSites(): Promise<BlockedSite[]> {
  if (!isTauriRuntime()) return loadMock().sites;
  return invoke<BlockedSite[]>("get_blocked_sites");
}

export async function addBlockedSite(domain: string): Promise<BlockedSite> {
  if (!isTauriRuntime()) {
    const clean = domain
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0]
      .toLowerCase();
    if (!clean.includes(".")) throw new Error("Please enter a valid domain like youtube.com");
    const store = loadMock();
    const existing = store.sites.find((s) => s.domain === clean);
    if (existing) return existing;
    const created: BlockedSite = { id: ++store.nextId, domain: clean, enabled: true };
    store.sites.push(created);
    saveMock(store);
    return created;
  }
  return invoke<BlockedSite>("add_blocked_site", { domain });
}

export async function toggleBlockedSite(id: number, enabled: boolean): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const s = store.sites.find((item) => item.id === id);
    if (s) s.enabled = enabled;
    saveMock(store);
    return;
  }
  return invoke<void>("toggle_blocked_site", { id, enabled });
}

export async function deleteBlockedSite(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    store.sites = store.sites.filter((item) => item.id !== id);
    saveMock(store);
    return;
  }
  return invoke<void>("delete_blocked_site", { id });
}

export async function applyWebsiteBlock(): Promise<BlockerActionResult> {
  if (!isTauriRuntime()) {
    const enabled = loadMock().sites.filter((s) => s.enabled);
    const snippet = [
      "# FOCUSDOCK_START",
      ...enabled.flatMap((s) => [`127.0.0.1 ${s.domain}`, `127.0.0.1 www.${s.domain}`]),
      "# FOCUSDOCK_END",
    ].join("\n");
    return {
      success: false,
      active: false,
      blockedCount: 0,
      elevationRequired: true,
      elevationDeclined: true,
      hostsPath: "/etc/hosts",
      backupPath: null,
      manualSnippet: snippet,
      message:
        "Browser preview mode cannot modify the OS hosts file. Run the FocusDock desktop app for automatic hosts blocking.",
    };
  }
  return invoke<BlockerActionResult>("apply_website_block");
}

export async function removeWebsiteBlock(): Promise<BlockerActionResult> {
  if (!isTauriRuntime()) {
    return {
      success: true,
      active: false,
      blockedCount: 0,
      elevationRequired: false,
      elevationDeclined: false,
      hostsPath: "/etc/hosts",
      backupPath: null,
      manualSnippet: null,
      message: "Hosts file is clean.",
    };
  }
  return invoke<BlockerActionResult>("remove_website_block");
}

export async function getRecoveryReport(): Promise<RecoveryReport> {
  if (!isTauriRuntime()) {
    return { staleFound: false, recovered: false, message: "Hosts file clean on startup." };
  }
  return invoke<RecoveryReport>("get_recovery_report");
}

export async function getBlockedApps(): Promise<BlockedApp[]> {
  if (!isTauriRuntime()) return loadMock().apps;
  return invoke<BlockedApp[]>("get_blocked_apps");
}

export async function addBlockedApp(processName: string): Promise<BlockedApp> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const clean = processName.trim();
    const existing = store.apps.find((a) => a.processName.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const created: BlockedApp = { id: ++store.nextId, processName: clean, enabled: true };
    store.apps.push(created);
    saveMock(store);
    return created;
  }
  return invoke<BlockedApp>("add_blocked_app", { processName });
}

export async function toggleBlockedApp(id: number, enabled: boolean): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    const a = store.apps.find((item) => item.id === id);
    if (a) a.enabled = enabled;
    saveMock(store);
    return;
  }
  return invoke<void>("toggle_blocked_app", { id, enabled });
}

export async function deleteBlockedApp(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    store.apps = store.apps.filter((item) => item.id !== id);
    saveMock(store);
    return;
  }
  return invoke<void>("delete_blocked_app", { id });
}

export async function enforceBlockedApps(dryRun: boolean): Promise<AppBlockEvent[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppBlockEvent[]>("enforce_blocked_apps", { dryRun });
}

export async function getRunningApps(): Promise<string[]> {
  if (!isTauriRuntime()) return ["Discord", "Steam", "Slack", "Spotify"];
  return invoke<string[]>("get_running_apps");
}

export async function getAppBlockLog(): Promise<AppBlockEvent[]> {
  if (!isTauriRuntime()) return loadMock().appLog;
  return invoke<AppBlockEvent[]>("get_app_block_log");
}

export async function clearAppBlockLog(): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadMock();
    store.appLog = [];
    saveMock(store);
    return;
  }
  return invoke<void>("clear_app_block_log");
}

export async function updateTrayStatus(
  statusLabel: string,
  isRunning: boolean,
  compactCountdown: string | null
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<void>("update_tray_status", {
      statusLabel,
      isRunning,
      compactCountdown,
    });
  } catch {
    // Tray updates are best-effort on headless/minimal Linux WMs.
  }
}

export async function sendDesktopNotification(title: string, body: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      let granted = await isPermissionGranted();
      if (!granted) {
        const perm = await requestPermission();
        granted = perm === "granted";
      }
      if (granted) {
        sendNotification({ title, body });
      }
      return;
    } catch {
      // fall through to Web Notification API
    }
  }

  if (typeof Notification !== "undefined") {
    if (Notification.permission === "granted") {
      new Notification(title, { body });
    } else if (Notification.permission !== "denied") {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        new Notification(title, { body });
      }
    }
  }
}

export async function setCompactMiniWindow(enabled: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const win = getCurrentWindow();
    if (enabled) {
      await win.setSize(new LogicalSize(360, 410));
      await win.setAlwaysOnTop(true);
    } else {
      await win.setAlwaysOnTop(false);
      await win.setSize(new LogicalSize(1060, 720));
    }
  } catch {
    // Window resize is best-effort on tiling window managers.
  }
}

export async function subscribeTrayActions(
  onToggle: () => void,
  onReset: () => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlistenToggle: UnlistenFn = await listen("tray://toggle-timer", onToggle);
  const unlistenReset: UnlistenFn = await listen("tray://reset-timer", onReset);
  return () => {
    unlistenToggle();
    unlistenReset();
  };
}
