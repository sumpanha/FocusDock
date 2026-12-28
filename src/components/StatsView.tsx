import React, { useState } from "react";
import {
  Award,
  BarChart3,
  Clock,
  Download,
  FileJson,
  FileSpreadsheet,
  Flame,
  History,
  Timer,
} from "lucide-react";
import type { StatsOverview } from "../types";

interface StatsViewProps {
  stats: StatsOverview;
  onExportJson: () => Promise<void>;
  onExportCsv: () => Promise<void>;
}

function formatDurationBadge(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export const StatsView: React.FC<StatsViewProps> = ({
  stats,
  onExportJson,
  onExportCsv,
}) => {
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const maxMinutes = Math.max(
    30,
    ...stats.last7Days.map((d) => d.focusedMinutes)
  );

  const handleExport = async (kind: "json" | "csv") => {
    try {
      if (kind === "json") {
        await onExportJson();
        setExportStatus("Exported local focus data to focusdock-export.json");
      } else {
        await onExportCsv();
        setExportStatus("Exported local sessions to focusdock-sessions.csv");
      }
      window.setTimeout(() => setExportStatus(null), 3500);
    } catch (err) {
      setExportStatus(
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Today&apos;s Focus</span>
            <Clock className="h-4 w-4 text-focus-teal" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {formatDurationBadge(stats.todayFocusedMinutes)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.todaySessions} session{stats.todaySessions === 1 ? "" : "s"} today
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Current Streak</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {stats.currentStreak}d
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Consecutive focus days
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Longest Streak</span>
            <Award className="h-4 w-4 text-focus-cyan" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {stats.longestStreak}d
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Personal best
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>All-Time Focus</span>
            <Timer className="h-4 w-4 text-focus-blue" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {formatDurationBadge(stats.totalFocusedMinutes)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.totalSessions} total completed
          </div>
        </div>
      </div>

      {/* 7-Day Focus Bar Chart & Export Toolbar */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-focus-teal" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Last 7 Days
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                100% local SQLite history — zero telemetry.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport("json")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-800 dark:text-slate-200 dark:hover:bg-midnight-700"
            >
              <FileJson className="h-3.5 w-3.5 text-focus-teal" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => void handleExport("csv")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-800 dark:text-slate-200 dark:hover:bg-midnight-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-focus-blue" />
              Export CSV
            </button>
          </div>
        </div>

        {exportStatus && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-teal-500/10 px-3 py-1.5 text-xs text-teal-600 dark:text-focus-teal">
            <Download className="h-3.5 w-3.5" />
            {exportStatus}
          </div>
        )}

        <div className="mt-6 grid h-48 grid-cols-7 items-end gap-3 px-1">
          {stats.last7Days.map((day, idx) => {
            const pct =
              day.focusedMinutes > 0
                ? Math.max(8, Math.round((day.focusedMinutes / maxMinutes) * 100))
                : 0;
            const isToday = idx === stats.last7Days.length - 1;

            return (
              <div key={day.date} className="group flex h-full flex-col items-center justify-end gap-2">
                <span className="font-mono text-[11px] text-slate-500 opacity-85 transition group-hover:opacity-100 dark:text-slate-400">
                  {day.focusedMinutes > 0 ? `${day.focusedMinutes}m` : "—"}
                </span>

                <div className="relative flex h-32 w-full max-w-[44px] items-end rounded-xl bg-slate-100 p-1 dark:bg-midnight-950/70">
                  <div
                    style={{ height: `${pct}%` }}
                    title={`${day.date}: ${day.focusedMinutes} min (${day.sessionCount} sessions)`}
                    className={`w-full rounded-lg transition-all duration-500 ${
                      day.focusedMinutes > 0
                        ? isToday
                          ? "bg-gradient-to-t from-focus-blue via-focus-cyan to-focus-teal shadow-glow"
                          : "bg-gradient-to-t from-focus-blue/75 to-focus-teal/80 group-hover:brightness-110"
                        : "bg-transparent"
                    }`}
                  />
                </div>

                <span
                  className={`text-xs font-medium ${
                    isToday
                      ? "text-teal-600 dark:text-focus-teal"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {isToday ? "Today" : day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Sessions */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-midnight-700/70 dark:bg-midnight-900/80">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-focus-blue" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Recent Focus Sessions
          </h3>
        </div>

        <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1">
          {stats.recentSessions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
              Complete your first focus session to see your history and start a streak.
            </p>
          ) : (
            stats.recentSessions.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-slate-50/70 px-3.5 py-2 text-xs dark:border-midnight-700/50 dark:bg-midnight-950/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                    {session.taskTitle || "Unassigned focus session"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {session.completedDate} · {session.preset.replace("_", " ")}
                  </p>
                </div>
                <span className="ml-3 shrink-0 rounded-full bg-teal-500/10 px-2.5 py-0.5 font-mono font-semibold text-teal-600 dark:text-focus-teal">
                  {Math.round(session.durationSeconds / 60)}m
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
