import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Minimize2,
  Moon,
  Shield,
  Sun,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import focusdockLogo from "./assets/focusdock-logo.png";
import { BlockerView } from "./components/BlockerView";
import { ElevationFallbackModal } from "./components/ElevationFallbackModal";
import { MiniModeView } from "./components/MiniModeView";
import { StatsView } from "./components/StatsView";
import { TaskQueue } from "./components/TaskQueue";
import { TimerView } from "./components/TimerView";
import { useFocusTimer } from "./hooks/useFocusTimer";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useTheme } from "./hooks/useTheme";
import { playChime } from "./lib/chime";
import * as api from "./lib/tauri";
import type {
  AppBlockEvent,
  AppSettings,
  BlockedApp,
  BlockedSite,
  BlockerActionResult,
  NavTab,
  RecoveryReport,
  StatsOverview,
  Task,
  TimerPreset,
} from "./types";

const DEFAULT_SETTINGS: AppSettings = {
  customFocusMinutes: 35,
  customBreakMinutes: 7,
  blockerDryRun: true,
  websiteBlockingEnabled: false,
  appBlockingEnabled: false,
  soundEnabled: true,
};

const EMPTY_STATS: StatsOverview = {
  todayFocusedMinutes: 0,
  todaySessions: 0,
  totalFocusedMinutes: 0,
  totalSessions: 0,
  currentStreak: 0,
  longestStreak: 0,
  last7Days: [],
  recentSessions: [],
};

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<NavTab>("focus");
  const [miniMode, setMiniMode] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [stats, setStats] = useState<StatsOverview>(EMPTY_STATS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [sites, setSites] = useState<BlockedSite[]>([]);
  const [apps, setApps] = useState<BlockedApp[]>([]);
  const [appBlockLog, setAppBlockLog] = useState<AppBlockEvent[]>([]);
  const [websiteBlockActive, setWebsiteBlockActive] = useState(false);
  const [blockerMessage, setBlockerMessage] = useState<string | null>(null);
  const [elevationModal, setElevationModal] = useState<BlockerActionResult | null>(null);
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryReport | null>(null);

  const activeTaskIdRef = useRef<number | null>(activeTaskId);
  activeTaskIdRef.current = activeTaskId;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const refreshStatsAndTasks = useCallback(async () => {
    const [loadedTasks, loadedStats] = await Promise.all([
      api.getTasks(),
      api.getStats(),
    ]);
    setTasks(loadedTasks);
    setStats(loadedStats);
  }, []);

  // Load initial local SQLite state & startup hosts crash-recovery report.
  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      const [
        loadedTasks,
        loadedStats,
        loadedSettings,
        loadedSites,
        loadedApps,
        loadedLog,
        recovery,
      ] = await Promise.all([
        api.getTasks(),
        api.getStats(),
        api.getSettings(),
        api.getBlockedSites(),
        api.getBlockedApps(),
        api.getAppBlockLog(),
        api.getRecoveryReport(),
      ]);

      if (!mounted) return;
      setTasks(loadedTasks);
      setStats(loadedStats);
      setSettings(loadedSettings);
      setSites(loadedSites);
      setApps(loadedApps);
      setAppBlockLog(loadedLog);

      const firstIncomplete = loadedTasks.find((t) => !t.completed);
      if (firstIncomplete) {
        setActiveTaskId(firstIncomplete.id);
      }

      if (recovery.staleFound) {
        setRecoveryBanner(recovery);
      }
    }
    void hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  const handleApplyWebsiteBlock = useCallback(async () => {
    const res = await api.applyWebsiteBlock();
    if (res.success) {
      setWebsiteBlockActive(res.active);
      setBlockerMessage(res.message);
      setElevationModal(null);
    } else if (res.elevationDeclined || res.elevationRequired) {
      setWebsiteBlockActive(false);
      setElevationModal(res);
    } else {
      setBlockerMessage(res.message);
    }
  }, []);

  const handleRemoveWebsiteBlock = useCallback(async () => {
    const res = await api.removeWebsiteBlock();
    setWebsiteBlockActive(res.active);
    if (res.success) {
      setBlockerMessage(res.message);
    } else if (res.elevationDeclined || res.elevationRequired) {
      setElevationModal(res);
    }
  }, []);

  const handleFocusComplete = useCallback(
    async (durationSeconds: number, preset: TimerPreset) => {
      if (settingsRef.current.soundEnabled) {
        playChime("focus-done");
      }

      const activeTask = tasks.find((t) => t.id === activeTaskIdRef.current);
      await api.recordFocusSession(
        activeTaskIdRef.current,
        preset,
        durationSeconds
      );
      await refreshStatsAndTasks();

      void api.sendDesktopNotification(
        "Focus session complete!",
        activeTask
          ? `Logged ${Math.round(durationSeconds / 60)}m on "${activeTask.title}". Time for a short break.`
          : `Logged ${Math.round(durationSeconds / 60)} minutes of deep work. Enjoy your break!`
      );
    },
    [refreshStatsAndTasks, tasks]
  );

  const handleBreakComplete = useCallback(() => {
    if (settingsRef.current.soundEnabled) {
      playChime("break-done");
    }
    void api.sendDesktopNotification(
      "Break complete",
      "Ready to dive back into your next focus block?"
    );
  }, []);

  const timer = useFocusTimer({
    customFocusMinutes: settings.customFocusMinutes,
    customBreakMinutes: settings.customBreakMinutes,
    onFocusComplete: handleFocusComplete,
    onBreakComplete: handleBreakComplete,
  });

  // Automatically engage / disengage website hosts block with active focus sessions.
  const prevFocusActiveRef = useRef(false);
  useEffect(() => {
    const wasActive = prevFocusActiveRef.current;
    prevFocusActiveRef.current = timer.isFocusActive;

    if (!wasActive && timer.isFocusActive) {
      if (settings.websiteBlockingEnabled) {
        void handleApplyWebsiteBlock();
      }
    } else if (wasActive && !timer.isFocusActive) {
      if (websiteBlockActive) {
        void handleRemoveWebsiteBlock();
      }
    }
  }, [
    timer.isFocusActive,
    settings.websiteBlockingEnabled,
    websiteBlockActive,
    handleApplyWebsiteBlock,
    handleRemoveWebsiteBlock,
  ]);

  // Periodically check running desktop apps via `sysinfo` while a focus session is active.
  useEffect(() => {
    if (!timer.isFocusActive || !settings.appBlockingEnabled) return;

    const runCheck = async () => {
      const events = await api.enforceBlockedApps(settings.blockerDryRun);
      if (events.length > 0) {
        const updatedLog = await api.getAppBlockLog();
        setAppBlockLog(updatedLog);
      }
    };

    void runCheck();
    const intervalId = window.setInterval(() => {
      void runCheck();
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [timer.isFocusActive, settings.appBlockingEnabled, settings.blockerDryRun]);

  // Subscribe to native OS system tray menu actions (Start/Pause, Reset).
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void api
      .subscribeTrayActions(
        () => timer.toggle(),
        () => timer.reset()
      )
      .then((unsub) => {
        cleanup = unsub;
      });
    return () => {
      cleanup?.();
    };
  }, [timer.toggle, timer.reset]);

  // Global keyboard shortcuts: Space (Start/Pause), R (Reset).
  useKeyboardShortcuts({
    onToggleStartPause: timer.toggle,
    onReset: timer.reset,
    enabled: !elevationModal,
  });

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const next = { ...settings, ...partial };
    setSettings(next);
    await api.saveSettings(next);
  };

  const handleToggleMiniMode = async () => {
    const next = !miniMode;
    setMiniMode(next);
    await api.setCompactMiniWindow(next);
  };

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === activeTaskId) ?? null,
    [tasks, activeTaskId]
  );

  const enabledSitesCount = useMemo(
    () => sites.filter((s) => s.enabled).length,
    [sites]
  );
  const enabledAppsCount = useMemo(
    () => apps.filter((a) => a.enabled).length,
    [apps]
  );

  // Task handlers
  const handleAddTask = async (title: string) => {
    const created = await api.addTask(title);
    setTasks((prev) => [...prev, created]);
    if (activeTaskId === null) setActiveTaskId(created.id);
  };

  const handleUpdateTask = async (
    id: number,
    updates: { title?: string; completed?: boolean }
  ) => {
    const updated = await api.updateTask(id, updates);
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
  };

  const handleDeleteTask = async (id: number) => {
    await api.deleteTask(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (activeTaskId === id) setActiveTaskId(null);
  };

  const handleReorderTasks = async (orderedIds: number[]) => {
    const map = new Map(tasks.map((t) => [t.id, t]));
    const reordered = orderedIds
      .map((id, idx) => {
        const item = map.get(id);
        return item ? { ...item, sortOrder: idx } : null;
      })
      .filter((t): t is Task => t !== null);
    setTasks(reordered);
    await api.reorderTasks(orderedIds);
  };

  // Blocker handlers
  const handleAddSite = async (domain: string) => {
    await api.addBlockedSite(domain);
    setSites(await api.getBlockedSites());
  };

  const handleToggleSite = async (id: number, enabled: boolean) => {
    await api.toggleBlockedSite(id, enabled);
    setSites((prev) => prev.map((s) => (s.id === id ? { ...s, enabled } : s)));
  };

  const handleDeleteSite = async (id: number) => {
    await api.deleteBlockedSite(id);
    setSites((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAddApp = async (processName: string) => {
    await api.addBlockedApp(processName);
    setApps(await api.getBlockedApps());
  };

  const handleToggleApp = async (id: number, enabled: boolean) => {
    await api.toggleBlockedApp(id, enabled);
    setApps((prev) => prev.map((a) => (a.id === id ? { ...a, enabled } : a)));
  };

  const handleDeleteApp = async (id: number) => {
    await api.deleteBlockedApp(id);
    setApps((prev) => prev.filter((a) => a.id !== id));
  };

  const handleRunAppCheckNow = async () => {
    const events = await api.enforceBlockedApps(settings.blockerDryRun);
    setAppBlockLog(await api.getAppBlockLog());
    setBlockerMessage(
      events.length > 0
        ? `Matched ${events.length} running process(es) (${
            settings.blockerDryRun ? "Dry-Run mode" : "Enforced"
          }).`
        : "Process scan complete — no enabled blocked apps are currently running."
    );
  };

  const handleExportJson = async () => {
    const data = await api.exportDataJson();
    downloadTextFile("focusdock-export.json", data, "application/json");
  };

  const handleExportCsv = async () => {
    const data = await api.exportDataCsv();
    downloadTextFile("focusdock-sessions.csv", data, "text/csv;charset=utf-8");
  };

  if (miniMode) {
    return (
      <MiniModeView
        secondsLeft={timer.secondsLeft}
        progress={timer.progress}
        phase={timer.phase}
        isRunning={timer.isRunning}
        activeTask={activeTask}
        onToggleStartPause={timer.toggle}
        onReset={timer.reset}
        onSkipBreak={timer.skipBreak}
        onExitMiniMode={() => void handleToggleMiniMode()}
      />
    );
  }

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-900 dark:bg-midnight-950 dark:text-slate-100">
      {/* Top Navigation Bar */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/80 px-5 py-3 backdrop-blur dark:border-midnight-800 dark:bg-midnight-900/90">
        <div className="flex items-center gap-2.5">
          <img
            src={focusdockLogo}
            alt="FocusDock Logo"
            className="h-8 w-8 drop-shadow-sm"
          />
          <div>
            <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              Focus<span className="focus-gradient-text">Dock</span>
            </h1>
            <p className="hidden text-[10px] text-slate-500 sm:block dark:text-slate-400">
              Local-first deep work · Zero cloud
            </p>
          </div>
        </div>

        {/* Center Tabs */}
        <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-midnight-950">
          {(
            [
              { id: "focus", label: "Focus", icon: Timer },
              { id: "blocker", label: "Blocker", icon: Shield },
              { id: "stats", label: "Stats", icon: BarChart3 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-white text-slate-900 shadow-sm dark:bg-midnight-800 dark:text-white"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-focus-teal" : ""}`} />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Right Utilities */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            title={settings.soundEnabled ? "Mute completion chime" : "Enable completion chime"}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-midnight-800 dark:hover:text-white"
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 opacity-60" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleMiniMode()}
            title="Compact Mini-Mode"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-midnight-800 dark:hover:text-white"
          >
            <Minimize2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-midnight-800 dark:hover:text-white"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Startup Crash Recovery Banner (if leftover hosts markers were found on launch) */}
      {recoveryBanner && (
        <div className="flex items-center justify-between gap-3 border-b border-teal-500/20 bg-teal-500/10 px-5 py-2 text-xs text-teal-800 dark:text-focus-teal">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{recoveryBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setRecoveryBanner(null)}
            className="rounded p-0.5 hover:bg-teal-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto max-w-5xl">
          {activeTab === "focus" && (
            <div className="grid gap-5 md:grid-cols-12">
              <div className="md:col-span-5">
                <TimerView
                  preset={timer.preset}
                  phase={timer.phase}
                  isRunning={timer.isRunning}
                  hasStarted={timer.hasStarted}
                  secondsLeft={timer.secondsLeft}
                  progress={timer.progress}
                  activeTask={activeTask}
                  settings={settings}
                  websiteBlockActive={websiteBlockActive}
                  enabledSitesCount={enabledSitesCount}
                  enabledAppsCount={enabledAppsCount}
                  onSelectPreset={timer.selectPreset}
                  onToggleStartPause={timer.toggle}
                  onReset={timer.reset}
                  onSkipBreak={timer.skipBreak}
                  onUpdateSettings={(p) => void handleUpdateSettings(p)}
                  onNavigateBlocker={() => setActiveTab("blocker")}
                />
              </div>
              <div className="md:col-span-7">
                <TaskQueue
                  tasks={tasks}
                  activeTaskId={activeTaskId}
                  onSelectActiveTask={setActiveTaskId}
                  onAddTask={handleAddTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onReorderTasks={handleReorderTasks}
                />
              </div>
            </div>
          )}

          {activeTab === "blocker" && (
            <BlockerView
              sites={sites}
              apps={apps}
              settings={settings}
              websiteBlockActive={websiteBlockActive}
              appBlockLog={appBlockLog}
              blockerMessage={blockerMessage}
              onUpdateSettings={(p) => void handleUpdateSettings(p)}
              onAddSite={handleAddSite}
              onToggleSite={handleToggleSite}
              onDeleteSite={handleDeleteSite}
              onApplyWebsiteBlock={handleApplyWebsiteBlock}
              onRemoveWebsiteBlock={handleRemoveWebsiteBlock}
              onAddApp={handleAddApp}
              onToggleApp={handleToggleApp}
              onDeleteApp={handleDeleteApp}
              onRunAppCheckNow={handleRunAppCheckNow}
              onScanRunningApps={api.getRunningApps}
              onClearAppLog={async () => {
                await api.clearAppBlockLog();
                setAppBlockLog([]);
              }}
            />
          )}

          {activeTab === "stats" && (
            <StatsView
              stats={stats}
              onExportJson={handleExportJson}
              onExportCsv={handleExportCsv}
            />
          )}
        </div>
      </main>

      <ElevationFallbackModal
        result={elevationModal}
        onClose={() => setElevationModal(null)}
        onRetry={() => void handleApplyWebsiteBlock()}
      />
    </div>
  );
}
