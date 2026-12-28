import React, { useState } from "react";
import {
  Activity,
  AppWindow,
  CheckCircle2,
  FlaskConical,
  Globe,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from "lucide-react";
import type {
  AppBlockEvent,
  AppSettings,
  BlockedApp,
  BlockedSite,
} from "../types";

interface BlockerViewProps {
  sites: BlockedSite[];
  apps: BlockedApp[];
  settings: AppSettings;
  websiteBlockActive: boolean;
  appBlockLog: AppBlockEvent[];
  blockerMessage: string | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onAddSite: (domain: string) => Promise<void>;
  onToggleSite: (id: number, enabled: boolean) => Promise<void>;
  onDeleteSite: (id: number) => Promise<void>;
  onApplyWebsiteBlock: () => Promise<void>;
  onRemoveWebsiteBlock: () => Promise<void>;
  onAddApp: (processName: string) => Promise<void>;
  onToggleApp: (id: number, enabled: boolean) => Promise<void>;
  onDeleteApp: (id: number) => Promise<void>;
  onRunAppCheckNow: () => Promise<void>;
  onScanRunningApps: () => Promise<string[]>;
  onClearAppLog: () => Promise<void>;
}

export const BlockerView: React.FC<BlockerViewProps> = ({
  sites,
  apps,
  settings,
  websiteBlockActive,
  appBlockLog,
  blockerMessage,
  onUpdateSettings,
  onAddSite,
  onToggleSite,
  onDeleteSite,
  onApplyWebsiteBlock,
  onRemoveWebsiteBlock,
  onAddApp,
  onToggleApp,
  onDeleteApp,
  onRunAppCheckNow,
  onScanRunningApps,
  onClearAppLog,
}) => {
  const [domainInput, setDomainInput] = useState("");
  const [domainError, setDomainError] = useState<string | null>(null);
  const [appInput, setAppInput] = useState("");
  const [runningApps, setRunningApps] = useState<string[]>([]);
  const [showRunningPicker, setShowRunningPicker] = useState(false);
  const [scanning, setScanning] = useState(false);

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;
    setDomainError(null);
    try {
      await onAddSite(domainInput);
      setDomainInput("");
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appInput.trim()) return;
    await onAddApp(appInput);
    setAppInput("");
  };

  const handleScanRunning = async () => {
    setScanning(true);
    try {
      const found = await onScanRunningApps();
      setRunningApps(found);
      setShowRunningPicker(true);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-4">
      {blockerMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-500/25 bg-teal-500/10 px-4 py-2.5 text-xs text-teal-700 dark:text-focus-teal">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{blockerMessage}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Website Blocklist Card */}
        <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm backdrop-blur dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 dark:text-focus-teal">
                <Globe className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Website Blocklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Safe hosts markers (<code className="font-mono"># FOCUSDOCK_START</code>) with auto-backup & crash recovery.
                </p>
              </div>
            </div>

            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={settings.websiteBlockingEnabled}
                onChange={(e) =>
                  onUpdateSettings({ websiteBlockingEnabled: e.target.checked })
                }
                className="peer sr-only"
              />
              <div className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-focus-teal dark:bg-midnight-700" />
              <div className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-midnight-950/60">
            <span className="inline-flex items-center gap-1.5 font-medium">
              {websiteBlockActive ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-focus-teal" />
                  <span className="text-teal-600 dark:text-focus-teal">
                    Hosts block currently active
                  </span>
                </>
              ) : (
                <>
                  <ShieldOff className="h-4 w-4 text-slate-400" />
                  <span className="text-slate-500 dark:text-slate-400">
                    {settings.websiteBlockingEnabled
                      ? "Armed — activates automatically when focus starts"
                      : "Disabled — toggle switch to arm"}
                  </span>
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5">
              {!websiteBlockActive ? (
                <button
                  type="button"
                  onClick={() => void onApplyWebsiteBlock()}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-800 dark:text-slate-200 dark:hover:bg-midnight-700"
                >
                  Apply Now
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onRemoveWebsiteBlock()}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                >
                  Unblock & Restore
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleAddDomain} className="mt-4 flex gap-2">
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="e.g. youtube.com, news.ycombinator.com"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-focus-teal focus:bg-white focus:outline-none dark:border-midnight-700 dark:bg-midnight-950/70 dark:text-white dark:focus:border-focus-teal"
            />
            <button
              type="submit"
              disabled={!domainInput.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-focus-blue"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>
          {domainError && (
            <p className="mt-1.5 text-xs text-rose-500">{domainError}</p>
          )}

          <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {sites.map((site) => (
              <div
                key={site.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-sm dark:border-midnight-700/50 dark:bg-midnight-950/50"
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={site.enabled}
                    onChange={(e) => void onToggleSite(site.id, e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-500"
                  />
                  <span
                    className={`font-mono text-xs ${
                      site.enabled
                        ? "text-slate-800 dark:text-slate-100"
                        : "text-slate-400 line-through dark:text-slate-500"
                    }`}
                  >
                    {site.domain}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteSite(site.id)}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                  title="Remove domain"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Desktop App Blocklist Card */}
        <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm backdrop-blur dark:border-midnight-700/70 dark:bg-midnight-900/80">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-focus-blue">
                <AppWindow className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Desktop App Blocklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Monitors running processes via <code className="font-mono">sysinfo</code> during focus sessions.
                </p>
              </div>
            </div>

            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={settings.appBlockingEnabled}
                onChange={(e) =>
                  onUpdateSettings({ appBlockingEnabled: e.target.checked })
                }
                className="peer sr-only"
              />
              <div className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-focus-blue dark:bg-midnight-700" />
              <div className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
            </label>
          </div>

          {/* Dry-run / test mode toggle */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-500" />
              <div>
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  Dry-Run / Test Mode
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.blockerDryRun
                    ? "Safe test mode: logs matches without closing apps."
                    : "Active enforcement: matching apps will be closed."}
                </p>
              </div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={settings.blockerDryRun}
                onChange={(e) =>
                  onUpdateSettings({ blockerDryRun: e.target.checked })
                }
                className="peer sr-only"
              />
              <div className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-amber-500 dark:bg-midnight-700" />
              <div className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
            </label>
          </div>

          <form onSubmit={handleAddApp} className="mt-4 flex gap-2">
            <input
              type="text"
              value={appInput}
              onChange={(e) => setAppInput(e.target.value)}
              placeholder="Process name (e.g. Discord, Steam)"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-focus-blue focus:bg-white focus:outline-none dark:border-midnight-700 dark:bg-midnight-950/70 dark:text-white"
            />
            <button
              type="submit"
              disabled={!appInput.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-focus-blue"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleScanRunning()}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-focus-cyan"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
              Scan running apps
            </button>

            <button
              type="button"
              onClick={() => void onRunAppCheckNow()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-midnight-700 dark:bg-midnight-800 dark:text-slate-200 dark:hover:bg-midnight-700"
            >
              <Play className="h-3 w-3" />
              {settings.blockerDryRun ? "Test Check Now" : "Enforce Now"}
            </button>
          </div>

          {showRunningPicker && (
            <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-midnight-700 dark:bg-midnight-950">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
                <span>Click a running process to add:</span>
                <button
                  type="button"
                  onClick={() => setShowRunningPicker(false)}
                  className="hover:text-slate-900 dark:hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {runningApps.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => void onAddApp(name)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-focus-teal hover:text-teal-600 dark:border-midnight-700 dark:bg-midnight-800 dark:text-slate-200 dark:hover:text-focus-teal"
                  >
                    + {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {apps.map((app) => (
              <div
                key={app.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-sm dark:border-midnight-700/50 dark:bg-midnight-950/50"
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={app.enabled}
                    onChange={(e) => void onToggleApp(app.id, e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-sky-500"
                  />
                  <span
                    className={`font-mono text-xs ${
                      app.enabled
                        ? "text-slate-800 dark:text-slate-100"
                        : "text-slate-400 line-through dark:text-slate-500"
                    }`}
                  >
                    {app.processName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteApp(app.id)}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                  title="Remove app"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Live App Blocker Event Log */}
          <div className="mt-4 border-t border-slate-200/70 pt-3 dark:border-midnight-700/60">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
                <Activity className="h-3.5 w-3.5 text-focus-teal" />
                Process Monitor Log
              </span>
              {appBlockLog.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearAppLog()}
                  className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="mt-2 max-h-28 space-y-1 overflow-y-auto font-mono text-[11px]">
              {appBlockLog.length === 0 ? (
                <p className="text-slate-400 dark:text-slate-500">
                  No process matches recorded yet.
                </p>
              ) : (
                appBlockLog.map((evt, i) => (
                  <div
                    key={`${evt.pid}-${evt.timestamp}-${i}`}
                    className="flex items-center justify-between rounded-lg bg-slate-100/70 px-2.5 py-1 dark:bg-midnight-950/70"
                  >
                    <span className="truncate text-slate-700 dark:text-slate-200">
                      [{evt.timestamp}] {evt.processName} (PID {evt.pid})
                    </span>
                    <span
                      className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        evt.action === "dry_run_match"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : evt.action === "terminated"
                            ? "bg-teal-500/15 text-teal-600 dark:text-focus-teal"
                            : "bg-rose-500/15 text-rose-500"
                      }`}
                    >
                      {evt.action === "dry_run_match"
                        ? "DRY-RUN"
                        : evt.action === "terminated"
                          ? "BLOCKED"
                          : "FAILED"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
