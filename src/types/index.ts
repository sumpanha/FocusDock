export type TimerPreset = "pomodoro" | "deep_work" | "custom";
export type TimerPhase = "focus" | "break";
export type NavTab = "focus" | "blocker" | "stats";

export interface Task {
  id: number;
  title: string;
  completed: boolean;
  sortOrder: number;
  focusedSeconds: number;
  createdDate: string;
  createdAt: string;
}

export interface FocusSession {
  id: number;
  taskId: number | null;
  taskTitle: string | null;
  preset: string;
  durationSeconds: number;
  completedDate: string;
  completedAt: string;
}

export interface BlockedSite {
  id: number;
  domain: string;
  enabled: boolean;
}

export interface BlockedApp {
  id: number;
  processName: string;
  enabled: boolean;
}

export interface DailyFocusStat {
  date: string;
  label: string;
  focusedMinutes: number;
  sessionCount: number;
}

export interface StatsOverview {
  todayFocusedMinutes: number;
  todaySessions: number;
  totalFocusedMinutes: number;
  totalSessions: number;
  currentStreak: number;
  longestStreak: number;
  last7Days: DailyFocusStat[];
  recentSessions: FocusSession[];
}

export interface AppSettings {
  customFocusMinutes: number;
  customBreakMinutes: number;
  blockerDryRun: boolean;
  websiteBlockingEnabled: boolean;
  appBlockingEnabled: boolean;
  soundEnabled: boolean;
}

export interface BlockerActionResult {
  success: boolean;
  active: boolean;
  blockedCount: number;
  elevationRequired: boolean;
  elevationDeclined: boolean;
  hostsPath: string;
  backupPath: string | null;
  manualSnippet: string | null;
  message: string;
}

export interface RecoveryReport {
  staleFound: boolean;
  recovered: boolean;
  message: string;
}

export interface AppBlockEvent {
  processName: string;
  pid: number;
  action: "dry_run_match" | "terminated" | "terminate_failed" | string;
  timestamp: string;
}
