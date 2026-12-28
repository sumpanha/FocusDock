import { useCallback, useEffect, useRef, useState } from "react";
import type { TimerPhase, TimerPreset } from "../types";
import { updateTrayStatus } from "../lib/tauri";

export interface PresetConfig {
  id: TimerPreset;
  label: string;
  focusMinutes: number;
  breakMinutes: number;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface UseFocusTimerOptions {
  customFocusMinutes: number;
  customBreakMinutes: number;
  onFocusComplete: (durationSeconds: number, preset: TimerPreset) => void;
  onBreakComplete: () => void;
}

export function useFocusTimer({
  customFocusMinutes,
  customBreakMinutes,
  onFocusComplete,
  onBreakComplete,
}: UseFocusTimerOptions) {
  const [preset, setPreset] = useState<TimerPreset>("pomodoro");
  const [phase, setPhase] = useState<TimerPhase>("focus");
  const [isRunning, setIsRunning] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const getDurations = useCallback(
    (targetPreset: TimerPreset) => {
      switch (targetPreset) {
        case "pomodoro":
          return { focus: 25 * 60, brk: 5 * 60 };
        case "deep_work":
          return { focus: 50 * 60, brk: 10 * 60 };
        case "custom":
          return {
            focus: Math.max(1, customFocusMinutes) * 60,
            brk: Math.max(1, customBreakMinutes) * 60,
          };
      }
    },
    [customFocusMinutes, customBreakMinutes]
  );

  const [totalSeconds, setTotalSeconds] = useState<number>(25 * 60);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);

  // Keep fresh callback refs to avoid stale closures inside the interval timer.
  const onFocusCompleteRef = useRef(onFocusComplete);
  const onBreakCompleteRef = useRef(onBreakComplete);
  onFocusCompleteRef.current = onFocusComplete;
  onBreakCompleteRef.current = onBreakComplete;

  // Track wall-clock target end timestamp so background tab throttling never causes drift.
  const endTimeRef = useRef<number | null>(null);
  const completedGuardRef = useRef<boolean>(false);

  // When custom durations change while idle on the Custom preset, update the clock preview.
  useEffect(() => {
    if (preset === "custom" && !isRunning && !hasStarted) {
      const { focus, brk } = getDurations("custom");
      const next = phase === "focus" ? focus : brk;
      setTotalSeconds(next);
      setSecondsLeft(next);
    }
  }, [preset, phase, isRunning, hasStarted, getDurations]);

  const start = useCallback(() => {
    completedGuardRef.current = false;
    endTimeRef.current = Date.now() + secondsLeft * 1000;
    setIsRunning(true);
    setHasStarted(true);
  }, [secondsLeft]);

  const pause = useCallback(() => {
    if (endTimeRef.current !== null) {
      const remaining = Math.max(
        0,
        Math.ceil((endTimeRef.current - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
    }
    endTimeRef.current = null;
    setIsRunning(false);
  }, []);

  const toggle = useCallback(() => {
    if (isRunning) {
      pause();
    } else {
      start();
    }
  }, [isRunning, pause, start]);

  const reset = useCallback(() => {
    endTimeRef.current = null;
    completedGuardRef.current = false;
    setIsRunning(false);
    setHasStarted(false);
    const { focus, brk } = getDurations(preset);
    const next = phase === "focus" ? focus : brk;
    setTotalSeconds(next);
    setSecondsLeft(next);
  }, [getDurations, preset, phase]);

  const skipBreak = useCallback(() => {
    endTimeRef.current = null;
    completedGuardRef.current = false;
    setIsRunning(false);
    setHasStarted(false);
    setPhase("focus");
    const { focus } = getDurations(preset);
    setTotalSeconds(focus);
    setSecondsLeft(focus);
  }, [getDurations, preset]);

  const selectPreset = useCallback(
    (nextPreset: TimerPreset) => {
      endTimeRef.current = null;
      completedGuardRef.current = false;
      setIsRunning(false);
      setHasStarted(false);
      setPreset(nextPreset);
      setPhase("focus");
      const { focus } = getDurations(nextPreset);
      setTotalSeconds(focus);
      setSecondsLeft(focus);
    },
    [getDurations]
  );

  // Accurate countdown tick loop.
  useEffect(() => {
    if (!isRunning) return;

    const timerId = window.setInterval(() => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(
        0,
        Math.ceil((endTimeRef.current - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);

      if (remaining <= 0 && !completedGuardRef.current) {
        completedGuardRef.current = true;
        endTimeRef.current = null;
        setIsRunning(false);
        setHasStarted(false);

        if (phase === "focus") {
          const completedDuration = totalSeconds;
          onFocusCompleteRef.current(completedDuration, preset);
          const { brk } = getDurations(preset);
          setPhase("break");
          setTotalSeconds(brk);
          setSecondsLeft(brk);
        } else {
          onBreakCompleteRef.current();
          const { focus } = getDurations(preset);
          setPhase("focus");
          setTotalSeconds(focus);
          setSecondsLeft(focus);
        }
      }
    }, 250);

    return () => window.clearInterval(timerId);
  }, [isRunning, phase, preset, totalSeconds, getDurations]);

  // Sync live countdown & status to the native OS system tray + document title.
  useEffect(() => {
    const formatted = formatClock(secondsLeft);
    const phaseLabel = phase === "focus" ? "Focus" : "Break";

    let statusLabel: string;
    let compact: string | null = null;

    if (isRunning) {
      statusLabel = `${phaseLabel} · ${formatted}`;
      compact = formatted;
      document.title = `${formatted} · ${phaseLabel} — FocusDock`;
    } else if (hasStarted) {
      statusLabel = `Paused (${phaseLabel}) · ${formatted}`;
      compact = formatted;
      document.title = `Paused ${formatted} — FocusDock`;
    } else {
      statusLabel = `FocusDock · Ready (${formatted})`;
      document.title = "FocusDock — Deep Work, Tasks & Local Blocker";
    }

    void updateTrayStatus(statusLabel, isRunning, compact);
  }, [secondsLeft, isRunning, hasStarted, phase]);

  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;

  return {
    preset,
    phase,
    isRunning,
    hasStarted,
    secondsLeft,
    totalSeconds,
    progress,
    isFocusActive: isRunning && phase === "focus",
    start,
    pause,
    toggle,
    reset,
    skipBreak,
    selectPreset,
  };
}
