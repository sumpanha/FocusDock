import React, { useState } from "react";
import { AlertTriangle, Check, Copy, ShieldAlert, X } from "lucide-react";
import type { BlockerActionResult } from "../types";

interface ElevationFallbackModalProps {
  result: BlockerActionResult | null;
  onClose: () => void;
  onRetry: () => void;
}

export const ElevationFallbackModal: React.FC<ElevationFallbackModalProps> = ({
  result,
  onClose,
  onRetry,
}) => {
  const [copied, setCopied] = useState(false);

  if (!result) return null;

  const handleCopy = async () => {
    if (!result.manualSnippet) return;
    try {
      await navigator.clipboard.writeText(result.manualSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-midnight-700 dark:bg-midnight-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Admin Permission Needed for Website Blocking
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your focus timer, task queue, and desktop app blocker still work normally.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-midnight-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{result.message}</p>
          </div>
        </div>

        <div className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <p>
            Because <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-midnight-800">{result.hostsPath}</code> is protected by your operating system, FocusDock requests temporary administrator elevation only while applying or removing entries inside <code className="font-mono"># FOCUSDOCK_START</code> / <code className="font-mono"># FOCUSDOCK_END</code> markers.
          </p>
          <p>
            FocusDock automatically creates a backup first and runs startup crash-recovery so sites never remain stuck blocked.
          </p>
        </div>

        {result.manualSnippet && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Optional manual hosts snippet</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-teal-600 hover:bg-teal-500/10 dark:text-focus-teal"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="mt-1.5 max-h-36 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-midnight-700 dark:bg-midnight-950 dark:text-slate-300">
              {result.manualSnippet}
            </pre>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-midnight-700 dark:text-slate-200 dark:hover:bg-midnight-800"
          >
            Continue Without Website Block
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-xl bg-gradient-to-r from-focus-teal to-focus-blue px-4 py-2 text-xs font-semibold text-midnight-950 hover:brightness-105"
          >
            Retry Elevation
          </button>
        </div>
      </div>
    </div>
  );
};
