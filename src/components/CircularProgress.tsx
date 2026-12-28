import React from "react";
import type { TimerPhase } from "../types";
import { formatClock } from "../hooks/useFocusTimer";

interface CircularProgressProps {
  secondsLeft: number;
  progress: number; // 0..1
  phase: TimerPhase;
  isRunning: boolean;
  activeTaskTitle?: string | null;
  size?: number;
  strokeWidth?: number;
  compact?: boolean;
}

export const CircularProgress: React.FC<CircularProgressProps> = ({
  secondsLeft,
  progress,
  phase,
  isRunning,
  activeTaskTitle,
  size = 264,
  strokeWidth = 11,
  compact = false,
}) => {
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, progress));
  const dashOffset = circumference * (1 - clamped);
  const gradientId = compact ? "focusRingGradMini" : "focusRingGrad";

  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: size, height: size }}
    >
      {/* Ambient glow behind active focus ring */}
      <div
        className={`pointer-events-none absolute inset-4 rounded-full blur-2xl transition-opacity duration-500 ${
          isRunning ? "opacity-35" : "opacity-10"
        } ${
          phase === "focus"
            ? "bg-gradient-to-tr from-focus-teal via-focus-cyan to-focus-blue"
            : "bg-gradient-to-tr from-emerald-400 to-sky-400"
        }`}
      />

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 drop-shadow-sm"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            {phase === "focus" ? (
              <>
                <stop offset="0%" stopColor="#14E8C6" />
                <stop offset="50%" stopColor="#19C4E8" />
                <stop offset="100%" stopColor="#2B8AFF" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#38BDF8" />
              </>
            )}
          </linearGradient>
        </defs>

        {/* Background track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-200 dark:stroke-midnight-700/80"
        />

        {/* Progress arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>

      {/* Center readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
            phase === "focus"
              ? "bg-teal-500/10 text-teal-600 dark:text-focus-teal"
              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isRunning ? "animate-pulse" : ""
            } ${phase === "focus" ? "bg-focus-teal" : "bg-emerald-400"}`}
          />
          {phase === "focus" ? "Deep Focus" : "Recharge Break"}
        </span>

        <div
          className={`mt-2 font-mono font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white ${
            compact ? "text-4xl" : "text-5xl"
          }`}
        >
          {formatClock(secondsLeft)}
        </div>

        {!compact && (
          <div className="mt-2.5 max-w-[190px] truncate text-xs text-slate-500 dark:text-slate-400">
            {activeTaskTitle ? (
              <span title={activeTaskTitle} className="font-medium text-slate-700 dark:text-slate-200">
                {activeTaskTitle}
              </span>
            ) : (
              <span>Select a task to log time</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
