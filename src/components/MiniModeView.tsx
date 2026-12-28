import React from "react";
import { FastForward, Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import focusdockLogo from "../assets/focusdock-logo.png";
import type { Task, TimerPhase } from "../types";
import { CircularProgress } from "./CircularProgress";

interface MiniModeViewProps {
  secondsLeft: number;
  progress: number;
  phase: TimerPhase;
  isRunning: boolean;
  activeTask: Task | null;
  onToggleStartPause: () => void;
  onReset: () => void;
  onSkipBreak: () => void;
  onExitMiniMode: () => void;
}

export const MiniModeView: React.FC<MiniModeViewProps> = ({
  secondsLeft,
  progress,
  phase,
  isRunning,
  activeTask,
  onToggleStartPause,
  onReset,
  onSkipBreak,
  onExitMiniMode,
}) => {
  return (
    <div className="flex h-full flex-col items-center justify-between bg-slate-50 p-4 dark:bg-midnight-950">
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={focusdockLogo} alt="FocusDock" className="h-6 w-6" />
          <span className="text-xs font-semibold tracking-tight text-slate-800 dark:text-slate-100">
            FocusDock
          </span>
        </div>
        <button
          type="button"
          onClick={onExitMiniMode}
          title="Return to full workspace"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-850 dark:text-slate-300 dark:hover:bg-midnight-800"
        >
          <Maximize2 className="h-3 w-3" />
          Expand
        </button>
      </div>

      <CircularProgress
        secondsLeft={secondsLeft}
        progress={progress}
        phase={phase}
        isRunning={isRunning}
        size={196}
        strokeWidth={9}
        compact
      />

      <div className="w-full space-y-3 text-center">
        <p className="truncate px-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          {activeTask ? activeTask.title : "Deep work mode"}
        </p>

        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onReset}
            title="Reset (R)"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-850 dark:text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleStartPause}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-focus-teal to-focus-blue px-4 text-xs font-semibold text-midnight-950 shadow-glow hover:brightness-105"
          >
            {isRunning ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            {isRunning ? "Pause" : "Start"}
          </button>

          {phase === "break" && (
            <button
              type="button"
              onClick={onSkipBreak}
              title="Skip break"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-850 dark:text-slate-300"
            >
              <FastForward className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
