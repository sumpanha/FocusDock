import { useEffect } from "react";

interface ShortcutHandlers {
  onToggleStartPause: () => void;
  onReset: () => void;
  enabled?: boolean;
}

/**
 * Global keyboard shortcuts:
 * - `Space`: Start / Pause timer
 * - `R`: Reset current session
 *
 * Automatically ignores keystrokes while typing inside form inputs or editable elements.
 */
export function useKeyboardShortcuts({
  onToggleStartPause,
  onReset,
  enabled = true,
}: ShortcutHandlers) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        onToggleStartPause();
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        onReset();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onToggleStartPause, onReset, enabled]);
}
