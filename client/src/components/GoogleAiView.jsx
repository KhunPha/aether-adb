import React, { useEffect, useRef } from 'react';
import {
  Sparkles,
  Play,
  Square,
  RefreshCw,
  Terminal,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  ListChecks,
  ExternalLink
} from 'lucide-react';

export default function GoogleAiView({
  status,
  activeDevice,
  onRefresh,
  onSetup,
  onRunAction,
  onStop
}) {
  const logEndRef = useRef(null);
  const isRunning = status?.active?.status === 'running';
  const isOnline = activeDevice?.state === 'device';
  const catalog = status?.catalog || null;

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [status?.output?.length]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-cyan-400" />
            Google AI Toolkit (ePlus / google-ai-main)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect Google One / Google AI Pro &amp; Ultra SKU offers, run Frida/ADB diagnostics, and launch the TUI dashboard.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          {isRunning && (
            <button
              onClick={onStop}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs text-rose-200 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop
            </button>
          )}
        </div>
      </div>

      {/* Status & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-200">Toolkit Environment</div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">google-ai-main</span>
              {status?.available ? (
                <span className="text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="text-rose-300 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Missing
                </span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Python .venv (Frida 16.5.9)</span>
              {status?.venvReady ? (
                <span className="text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Installed
                </span>
              ) : (
                <span className="text-amber-300 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Not installed
                </span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Target ADB Device</span>
              <span className="font-mono text-cyan-300 truncate max-w-[160px]">
                {isOnline ? activeDevice.serial : 'No online device'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Root Access (Frida)</span>
              {!isOnline ? (
                <span className="text-slate-500">—</span>
              ) : activeDevice?.isRooted ? (
                <span className="text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Rooted
                </span>
              ) : (
                <span className="text-amber-300 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Non-rooted
                </span>
              )}
            </div>
          </div>

          <button
            onClick={onSetup}
            disabled={isRunning || !status?.available}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            <Wrench className="w-3.5 h-3.5" />
            {status?.venvReady ? 'Reinstall / Verify .venv' : 'Setup Python .venv (Frida + TUI)'}
          </button>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-3 lg:col-span-2">
          <div className="text-xs font-semibold text-slate-200">Device Actions &amp; Offer Inspection</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              onClick={() => onRunAction('check')}
              disabled={isRunning || !status?.venvReady || !isOnline}
              className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-left cursor-pointer disabled:opacity-40"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                <Play className="w-3.5 h-3.5" />
                Step 0: Check Setup
              </div>
              <div className="text-[11px] text-slate-400">
                Verify root, Frida server &amp; Google Play on device
              </div>
            </button>

            <button
              onClick={() => onRunAction('list')}
              disabled={isRunning || !status?.venvReady || !isOnline}
              className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-left cursor-pointer disabled:opacity-40"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <ListChecks className="w-3.5 h-3.5" />
                Step 1: List Offers
              </div>
              <div className="text-[11px] text-slate-400">
                Read-only query of Google One &amp; AI SKUs
              </div>
            </button>

            <button
              onClick={() => onRunAction('launch_tui')}
              disabled={!status?.available}
              className="flex flex-col items-start gap-1 p-3 rounded-xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/15 hover:brightness-110 border border-indigo-400/30 text-left cursor-pointer disabled:opacity-40"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <ExternalLink className="w-3.5 h-3.5 text-indigo-300" />
                Open Interactive TUI
              </div>
              <div className="text-[11px] text-slate-300">
                Launch Textual terminal dashboard (Steps 0–4)
              </div>
            </button>
          </div>

          {status?.active && (
            <div className="text-[11px] px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] flex items-center justify-between">
              <span className="text-slate-300">
                Last task: <span className="font-mono text-cyan-300">{status.active.action}</span> ·{' '}
                <span
                  className={
                    status.active.status === 'completed'
                      ? 'text-emerald-400'
                      : status.active.status === 'failed'
                      ? 'text-rose-400'
                      : 'text-amber-300'
                  }
                >
                  {status.active.status}
                </span>
              </span>
              {status.active.error && <span className="text-rose-300 truncate max-w-[260px]">{status.active.error}</span>}
            </div>
          )}
        </div>
      </div>

      {/* SKU Catalog */}
      {catalog && (
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-200">
            Maintained SKU Catalog (v{catalog.schema_version})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-black/35 border border-white/[0.06] space-y-1">
              <div className="font-semibold text-indigo-300">Plan A</div>
              <div className="font-mono text-[11px] text-slate-300">Base: {catalog.plan_a?.base}</div>
              <div className="font-mono text-[11px] text-slate-300">Addon: {catalog.plan_a?.gmail_addon}</div>
              <div className="font-mono text-[11px] text-slate-300">Ultra: {catalog.plan_a?.ultra}</div>
            </div>
            <div className="p-3 rounded-xl bg-black/35 border border-white/[0.06] space-y-1">
              <div className="font-semibold text-cyan-300">Ultra Monthly</div>
              {Object.entries(catalog.ultra_monthly?.products || {}).map(([label, sku]) => (
                <div key={label} className="font-mono text-[11px] text-slate-300">
                  {label}: {sku}
                </div>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-black/35 border border-white/[0.06] space-y-1">
              <div className="font-semibold text-emerald-300">Pro Trial SKUs</div>
              <div className="font-mono text-[11px] text-slate-300">
                Reference: {catalog.pro_trials?.reference_product}
              </div>
              <div className="text-[11px] text-slate-400">
                {catalog.pro_trials?.products?.length || 0} trial products configured
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Output Console */}
      <div className="glass-panel rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          Toolkit Output
        </div>
        <div className="h-64 overflow-y-auto rounded-xl bg-black/60 border border-white/[0.08] p-3 font-mono text-[11px] text-slate-200 space-y-1">
          {(status?.output || []).length === 0 ? (
            <div className="text-slate-500">No output yet. Run Setup, Step 0 Check, or Step 1 List Offers.</div>
          ) : (
            status.output.map((line, idx) => (
              <div key={idx} className="whitespace-pre-wrap break-all">
                {line}
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
}

