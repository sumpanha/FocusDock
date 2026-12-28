/**
 * Subtle built-in harmonic chime synthesized with the Web Audio API.
 * Keeps FocusDock lightweight with zero external audio files or network calls.
 */
export function playChime(kind: "focus-done" | "break-done" = "focus-done"): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Warm ascending triad for completed focus session; gentle two-note lift for break end.
    const notes =
      kind === "focus-done"
        ? [523.25, 659.25, 783.99] // C5 -> E5 -> G5
        : [587.33, 880.0]; // D5 -> A5

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.9);
    });

    // Cleanly close the transient AudioContext after playback completes.
    window.setTimeout(() => {
      void ctx.close();
    }, 1600);
  } catch {
    // Audio playback is best-effort if the OS audio device is unavailable.
  }
}
