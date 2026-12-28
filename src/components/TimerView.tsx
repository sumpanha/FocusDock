import React from "react";
import {
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
} from "lucide-react";
import type { AppSettings, Task, TimerPhase, TimerPreset } from "../types";
import { CircularProgress } from "./CircularProgress";

interface TimerViewProps {
  preset: TimerPreset;
  phase: TimerPhase;
  isRunning: boolean;
  hasStarted: boolean;
  secondsLeft: number;
  progress: number;
  activeTask: Task | null;
  settings: AppSettings;
  websiteBlockActive: boolean;
  enabledSitesCount: number;
  enabledAppsCount: number;
  onSelectPreset: (preset: TimerPreset) => void;
  onToggleStartPause: () => void;
  onReset: () => void;
  onSkipBreak: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onNavigateBlocker: () => void;
}

export const TimerView: React.FC<TimerViewProps> = ({
  preset,
  phase,
  isRunning,
  hasStarted,
  secondsLeft,
  progress,
  activeTask,
  settings,
  websiteBlockActive,
  enabledSitesCount,
  enabledAppsCount,
  onSelectPreset,
  onToggleStartPause,
  onReset,
  onSkipBreak,
  onUpdateSettings,
  onNavigateBlocker,
}) => {
  const presets: { id: TimerPreset; label: string; sub: string }[] = [
    { id: "pomodoro", label: "Pomodoro", sub: "25 / 5" },
    { id: "deep_work", label: "Deep Work", sub: "50 / 10" },
    {
      id: "custom",
      label: "Custom",
      sub: `${settings.customFocusMinutes} / ${settings.customBreakMinutes}`,
    },
  ];

  const primaryLabel = isRunning
    ? "Pause"
    : hasStarted
      ? "Resume"
      : phase === "focus"
        ? "Start Focus"
        : "Start Break";

  return (
    <section className="flex flex-col items-center justify-between rounded-2xl border border-slate-200/80 bg-white/80 p-6 shadow-sm backdrop-blur dark:border-midnight-700/70 dark:bg-midnight-900/80">
      {/* Preset selector */}
      <div className="w-full">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-midnight-950/80">
          {presets.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPreset(p.id)}
                className={`flex flex-col items-center rounded-lg px-2 py-2 text-xs font-medium transition-all ${
                  active
                    ? "bg-white text-slate-900 shadow-sm dark:bg-midnight-800 dark:text-white"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span>{p.label}</span>
                <span className="mt-0.5 font-mono text-[10px] opacity-70">{p.sub}</span>
              </button>
            );
          })}
        </div>

        {/* Custom duration controls */}
        {preset === "custom" && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-midnight-700/60 dark:bg-midnight-950/60">
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-focus-teal" />
              <span>Focus</span>
              <input
                type="number"
                min={1}
                max={240}
                value={settings.customFocusMinutes}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(240, Number(e.target.value) || 1));
                  onUpdateSettings({ customFocusMinutes: val });
                }}
                className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-slate-900 focus:border-focus-teal focus:outline-none dark:border-midnight-700 dark:bg-midnight-800 dark:text-white"
              />
              <span>min</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span>Break</span>
              <input
                type="number"
                min={1}
                max={60}
                value={settings.customBreakMinutes}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                  onUpdateSettings({ customBreakMinutes: val });
                }}
                className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-slate-900 focus:border-focus-teal focus:outline-none dark:border-midnight-700 dark:bg-midnight-800 dark:text-white"
              />
              <span>min</span>
            </div>
          </div>
        )}
      </div>

      {/* Circular progress ring */}
      <div className="my-5">
        <CircularProgress
          secondsLeft={secondsLeft}
          progress={progress}
          phase={phase}
          isRunning={isRunning}
          activeTaskTitle={activeTask?.title}
        />
      </div>

      {/* Controls */}
      <div className="flex w-full flex-col items-center gap-4">
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReset}
            title="Reset Timer (R)"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-midnight-700 dark:bg-midnight-850 dark:text-slate-300 dark:hover:bg-midnight-800 dark:hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleStartPause}
            className={`flex h-12 min-w-[164px] items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold text-midnight-950 shadow-glow transition active:scale-[0.98] ${
              phase === "focus"
                ? "bg-gradient-to-r from-focus-teal via-focus-cyan to-focus-blue hover:brightness-105"
                : "bg-gradient-to-r from-emerald-400 to-sky-400 hover:brightness-105"
            }`}
          >
            {isRunning ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
            {primaryLabel}
          </button>

          {phase === "break" && (
            <button
              type="button"
              onClick={onSkipBreak}
              title="Skip Break"
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-850 dark:text-slate-200 dark:hover:bg-midnight-800"
            >
              <FastForward className="h-3.5 w-3.5" />
              Skip
            </button>
          )}
        </div>

        {/* Keyboard shortcut hint & Blocker shield strip */}
        <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3.5 text-[11px] text-slate-500 dark:border-midnight-700/60 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-midnight-800 dark:text-slate-300">
              Space
            </kbd>
            <span>Start/Pause</span>
            <span className="opacity-40">·</span>
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-midnight-800 dark:text-slate-300">
              R
            </kbd>
            <span>Reset</span>
          </div>

          <button
            type="button"
            onClick={onNavigateBlocker}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              websiteBlockActive || (settings.appBlockingEnabled && isRunning && phase === "focus")
                ? "bg-teal-500/15 text-teal-600 dark:text-focus-teal"
                : settings.websiteBlockingEnabled || settings.appBlockingEnabled
                  ? "bg-sky-500/10 text-sky-600 hover:bg-sky-500/20 dark:text-sky-400"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-midnight-800 dark:text-slate-400 dark:hover:bg-midnight-700"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            {websiteBlockActive
              ? "Blocker Active"
              : settings.websiteBlockingEnabled || settings.appBlockingEnabled
                ? `Armed (${enabledSitesCount} sites · ${enabledAppsCount} apps)`
                : "Blocker Off"}
          </button>
        </div>
      </div>
    </section>
  );
};
