import React, { useEffect, useState } from 'react';
import {
  Play,
  Square,
  Plus,
  Save,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  CheckCircle2,
  XCircle,
  Loader2,
  Workflow,
  Rocket,
  MousePointerClick,
  Clock,
  ArrowDownUp,
  Keyboard,
  Globe,
  Terminal,
  DownloadCloud
} from 'lucide-react';

const STEP_TYPES = [
  { type: 'open_app', label: 'Open App', icon: Rocket, color: 'text-indigo-300' },
  { type: 'install_playstore', label: 'Play Store Install', icon: DownloadCloud, color: 'text-emerald-300' },
  { type: 'open_url', label: 'Open URL', icon: Globe, color: 'text-cyan-300' },
  { type: 'tap_element', label: 'Click Button (UI)', icon: MousePointerClick, color: 'text-emerald-300' },
  { type: 'tap_coords', label: 'Tap Position (%)', icon: MousePointerClick, color: 'text-teal-300' },
  { type: 'scroll', label: 'Scroll / Swipe', icon: ArrowDownUp, color: 'text-violet-300' },
  { type: 'input_text', label: 'Type Text', icon: Keyboard, color: 'text-amber-300' },
  { type: 'wait', label: 'Wait / Delay', icon: Clock, color: 'text-slate-300' },
  { type: 'keyevent', label: 'Device Key', icon: Terminal, color: 'text-pink-300' },
  { type: 'shell', label: 'ADB Shell', icon: Terminal, color: 'text-orange-300' }
];

function createBlankStep(type) {
  const id = `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'open_app':
      return {
        id,
        type,
        label: 'Open App',
        packageName: 'com.google.android.youtube',
        fallbackUrl: '',
        autoInstallPlayStore: true
      };
    case 'install_playstore':
      return {
        id,
        type,
        label: 'Install from Play Store',
        packageName: 'com.facebook.katana',
        timeoutMs: 150000
      };
    case 'open_url':
      return { id, type, label: 'Open URL', url: 'https://m.youtube.com' };
    case 'tap_element':
      return {
        id,
        type,
        label: 'Tap Element',
        selector: { textContains: '', descContains: '', resourceId: '', clickableOnly: true },
        timeoutMs: 6000,
        optional: false
      };
    case 'tap_coords':
      return { id, type, label: 'Tap Position', mode: 'percent', xPct: 50, yPct: 50 };
    case 'scroll':
      return {
        id,
        type,
        label: 'Scroll Down',
        direction: 'down',
        distancePct: 55,
        durationMs: 400,
        repeat: 2,
        delayBetweenMs: 900
      };
    case 'input_text':
      return { id, type, label: 'Type Text', text: '', pressEnter: true };
    case 'wait':
      return { id, type, label: 'Wait', minMs: 1500, maxMs: 2500 };
    case 'keyevent':
      return { id, type, label: 'Key Back', key: 'BACK' };
    case 'shell':
      return { id, type, label: 'Shell Command', command: 'echo ok' };
    default:
      return { id, type: 'wait', label: 'Wait', minMs: 1000, maxMs: 1000 };
  }
}

export default function AutomationStudio({
  workflows,
  draftWorkflow,
  onSelectDraft,
  onSaveWorkflow,
  onDeleteWorkflow,
  apps,
  devices,
  selectedSerials,
  onToggleScaleSerial,
  runs,
  onRunWorkflow,
  onStopRun,
  onStopAllRuns
}) {
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const onlineDevices = devices.filter((d) => d.state === 'device');
  const activeRun = runs?.active?.[0] || null;
  const recentRuns = [...(runs?.active || []), ...(runs?.history || [])].slice(0, 6);

  useEffect(() => {
    if (!draftWorkflow && workflows.length > 0) {
      onSelectDraft(structuredClone(workflows[0]));
    }
  }, [workflows, draftWorkflow, onSelectDraft]);

  function updateDraft(patch) {
    onSelectDraft({ ...draftWorkflow, ...patch });
  }

  function updateStep(idx, patch) {
    const steps = [...(draftWorkflow?.steps || [])];
    steps[idx] = { ...steps[idx], ...patch };
    updateDraft({ steps });
  }

  function moveStep(idx, delta) {
    const steps = [...(draftWorkflow?.steps || [])];
    const target = idx + delta;
    if (target < 0 || target >= steps.length) return;
    [steps[idx], steps[target]] = [steps[target], steps[idx]];
    updateDraft({ steps });
  }

  function removeStep(idx) {
    const steps = (draftWorkflow?.steps || []).filter((_, i) => i !== idx);
    updateDraft({ steps });
  }

  function addStep(type) {
    const steps = [...(draftWorkflow?.steps || []), createBlankStep(type)];
    updateDraft({ steps });
  }

  async function handleSave() {
    if (!draftWorkflow) return;
    setSaving(true);
    try {
      const saved = await onSaveWorkflow(draftWorkflow);
      onSelectDraft(structuredClone(saved));
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1500);
    } finally {
      setSaving(false);
    }
  }

  const runTargets =
    selectedSerials.length > 0
      ? selectedSerials
      : onlineDevices.length > 0
      ? [onlineDevices[0].serial]
      : [];

  return (
    <div className="flex-1 min-w-0 h-full flex overflow-hidden">
      {/* Left Workflow Library */}
      <div className="w-72 shrink-0 border-r border-white/[0.08] bg-[#0a0f1a]/80 flex flex-col">
        <div className="p-3.5 border-b border-white/[0.07] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-white">Automation Flows</div>
            <div className="text-[11px] text-slate-400">{workflows.length} saved templates</div>
          </div>
          <button
            onClick={() =>
              onSelectDraft({
                id: `wf-${Date.now()}`,
                name: 'New Scalable Flow',
                description: '',
                repeatCount: 1,
                staggerMs: 300,
                steps: [createBlankStep('open_app'), createBlankStep('wait'), createBlankStep('scroll')]
              })
            }
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {workflows.map((wf) => {
            const active = draftWorkflow?.id === wf.id;
            return (
              <div
                key={wf.id}
                onClick={() => onSelectDraft(structuredClone(wf))}
                className={`group rounded-xl p-3 border transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-500/15 border-indigo-400/35'
                    : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{wf.name}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                      {wf.description || `${wf.steps?.length || 0} steps`}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWorkflow(wf.id);
                    }}
                    title="Delete workflow"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                  <span>{wf.steps?.length || 0} steps</span>
                  <span>·</span>
                  <span>{wf.repeatCount || 1}x loop</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Flow Editor */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {!draftWorkflow ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
            Select or create a workflow to get started.
          </div>
        ) : (
          <>
            {/* Top Editor Header */}
            <div className="px-5 py-3.5 border-b border-white/[0.07] bg-[#0a0f1a]/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[240px] space-y-1">
                <input
                  type="text"
                  value={draftWorkflow.name || ''}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  className="w-full bg-transparent text-base font-semibold text-white focus:outline-none border-b border-transparent focus:border-indigo-400/50 pb-0.5"
                  placeholder="Workflow Name"
                />
                <input
                  type="text"
                  value={draftWorkflow.description || ''}
                  onChange={(e) => updateDraft({ description: e.target.value })}
                  className="w-full bg-transparent text-xs text-slate-400 focus:outline-none"
                  placeholder="Add description (e.g. Open Facebook, wait, scroll 5x across 10 devices)..."
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs">
                  <span className="text-slate-400">Loops</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={draftWorkflow.repeatCount ?? 1}
                    onChange={(e) => updateDraft({ repeatCount: Math.max(1, Number(e.target.value)) })}
                    className="w-12 bg-black/40 rounded px-1.5 py-0.5 text-center text-white font-mono focus:outline-none"
                  />
                  <span className="text-slate-400 ml-1">Stagger ms</span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={draftWorkflow.staggerMs ?? 300}
                    onChange={(e) => updateDraft({ staggerMs: Math.max(0, Number(e.target.value)) })}
                    className="w-16 bg-black/40 rounded px-1.5 py-0.5 text-center text-white font-mono focus:outline-none"
                  />
                </div>

                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-slate-100 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-indigo-300" />
                  {savedNotice ? 'Saved!' : saving ? 'Saving...' : 'Save'}
                </button>

                {activeRun ? (
                  <button
                    onClick={onStopAllRuns}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold shadow-lg shadow-rose-500/20 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop All
                  </button>
                ) : (
                  <button
                    disabled={runTargets.length === 0 || (draftWorkflow.steps || []).length === 0}
                    onClick={() => onRunWorkflow(draftWorkflow, runTargets)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-slate-950 text-xs font-bold shadow-lg shadow-indigo-500/20 cursor-pointer disabled:opacity-40"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Run on {runTargets.length} Device{runTargets.length === 1 ? '' : 's'}
                  </button>
                )}
              </div>
            </div>

            {/* Body: Steps + Execution Monitor */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Steps Canvas */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {/* Target Device Pills */}
                <div className="glass-card rounded-xl p-3 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    Scale Targets:
                  </span>
                  {onlineDevices.length === 0 ? (
                    <span className="text-xs text-amber-300">No online ADB devices available</span>
                  ) : (
                    onlineDevices.map((dev) => {
                      const checked = runTargets.includes(dev.serial);
                      return (
                        <button
                          key={dev.serial}
                          onClick={() => onToggleScaleSerial(dev.serial)}
                          className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                              : 'bg-white/[0.03] border-white/[0.07] text-slate-400 hover:text-white'
                          }`}
                        >
                          {dev.displayName || dev.serial}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Step Cards */}
                {(draftWorkflow.steps || []).map((step, idx) => {
                  const meta = STEP_TYPES.find((t) => t.type === step.type) || STEP_TYPES[0];
                  const Icon = meta.icon;
                  return (
                    <div
                      key={step.id || idx}
                      className="rounded-2xl glass-panel p-4 space-y-3 border border-white/[0.08]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="w-6 h-6 rounded-lg bg-white/[0.07] text-xs font-mono font-semibold text-slate-200 flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <Icon className={`w-4 h-4 shrink-0 ${meta.color}`} />
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                            {meta.label}
                          </span>
                          <input
                            type="text"
                            value={step.label || ''}
                            onChange={(e) => updateStep(idx, { label: e.target.value })}
                            placeholder="Step label..."
                            className="flex-1 min-w-0 bg-black/30 border border-white/[0.07] rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-indigo-400"
                          />
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => moveStep(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => moveStep(idx, 1)}
                            disabled={idx === draftWorkflow.steps.length - 1}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              const copy = {
                                ...structuredClone(step),
                                id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
                              };
                              const steps = [...draftWorkflow.steps];
                              steps.splice(idx + 1, 0, copy);
                              updateDraft({ steps });
                            }}
                            title="Duplicate step"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => removeStep(idx)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Step-specific fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                        {step.type === 'open_app' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">App Preset</span>
                              <select
                                value={step.packageName || ''}
                                onChange={(e) => {
                                  const preset = apps.find((a) => a.packageCandidates?.[0] === e.target.value);
                                  updateStep(idx, {
                                    packageName: e.target.value,
                                    fallbackPackages: preset?.packageCandidates?.slice(1) || [],
                                    fallbackUrl: preset?.urlFallback || step.fallbackUrl || ''
                                  });
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              >
                                <option value="">Custom package...</option>
                                {apps.map((a) => (
                                  <option key={a.id} value={a.packageCandidates?.[0] || ''}>
                                    {a.name} ({a.packageCandidates?.[0]})
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Package ID</span>
                              <input
                                type="text"
                                value={step.packageName || ''}
                                onChange={(e) => updateStep(idx, { packageName: e.target.value })}
                                placeholder="com.facebook.katana"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Fallback URL (optional)</span>
                              <input
                                type="text"
                                value={step.fallbackUrl || ''}
                                onChange={(e) => updateStep(idx, { fallbackUrl: e.target.value })}
                                placeholder="https://m.youtube.com"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              />
                            </label>
                            <label className="flex items-center gap-2 text-emerald-300 cursor-pointer sm:col-span-3">
                              <input
                                type="checkbox"
                                checked={step.autoInstallPlayStore !== false}
                                onChange={(e) =>
                                  updateStep(idx, { autoInstallPlayStore: e.target.checked })
                                }
                                className="rounded accent-emerald-500"
                              />
                              Auto-download from Google Play Store if not installed (never use browser)
                            </label>
                          </>
                        )}

                        {step.type === 'install_playstore' && (
                          <>
                            <label className="space-y-1 sm:col-span-2">
                              <span className="text-[11px] text-slate-400">Package ID</span>
                              <input
                                type="text"
                                value={step.packageName || ''}
                                onChange={(e) => updateStep(idx, { packageName: e.target.value })}
                                placeholder="com.facebook.katana"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Timeout (ms)</span>
                              <input
                                type="number"
                                value={step.timeoutMs ?? 150000}
                                onChange={(e) => updateStep(idx, { timeoutMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                          </>
                        )}

                        {step.type === 'open_url' && (
                          <label className="space-y-1 sm:col-span-3">
                            <span className="text-[11px] text-slate-400">URL or Deep Link</span>
                            <input
                              type="text"
                              value={step.url || ''}
                              onChange={(e) => updateStep(idx, { url: e.target.value })}
                              placeholder="https://youtube.com/... or fb://profile"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                            />
                          </label>
                        )}

                        {step.type === 'tap_element' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Text Contains</span>
                              <input
                                type="text"
                                value={step.selector?.textContains || step.selector?.text || ''}
                                onChange={(e) =>
                                  updateStep(idx, {
                                    selector: {
                                      ...step.selector,
                                      text: undefined,
                                      textContains: e.target.value
                                    }
                                  })
                                }
                                placeholder="e.g. Like, Subscribe, Login"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Content-Desc Contains</span>
                              <input
                                type="text"
                                value={step.selector?.descContains || step.selector?.contentDesc || ''}
                                onChange={(e) =>
                                  updateStep(idx, {
                                    selector: {
                                      ...step.selector,
                                      contentDesc: undefined,
                                      descContains: e.target.value
                                    }
                                  })
                                }
                                placeholder="e.g. Search, Close, Play"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Resource ID</span>
                              <input
                                type="text"
                                value={step.selector?.resourceId || ''}
                                onChange={(e) =>
                                  updateStep(idx, {
                                    selector: { ...step.selector, resourceId: e.target.value }
                                  })
                                }
                                placeholder="com.app:id/btn_submit"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Wait Timeout (ms)</span>
                              <input
                                type="number"
                                value={step.timeoutMs ?? 6000}
                                onChange={(e) => updateStep(idx, { timeoutMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="flex items-center gap-2 pt-4 text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(step.optional)}
                                onChange={(e) => updateStep(idx, { optional: e.target.checked })}
                                className="rounded accent-indigo-500"
                              />
                              Optional (skip if missing)
                            </label>
                          </>
                        )}

                        {step.type === 'tap_coords' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">X (%)</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.1}
                                value={step.xPct ?? 50}
                                onChange={(e) => updateStep(idx, { mode: 'percent', xPct: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Y (%)</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.1}
                                value={step.yPct ?? 50}
                                onChange={(e) => updateStep(idx, { mode: 'percent', yPct: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                          </>
                        )}

                        {step.type === 'scroll' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Direction</span>
                              <select
                                value={step.direction || 'down'}
                                onChange={(e) => updateStep(idx, { direction: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              >
                                <option value="down">Down (Feed ↓)</option>
                                <option value="up">Up (Feed ↑)</option>
                                <option value="left">Left (←)</option>
                                <option value="right">Right (→)</option>
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Distance %</span>
                              <input
                                type="number"
                                min={10}
                                max={80}
                                value={step.distancePct ?? 55}
                                onChange={(e) => updateStep(idx, { distancePct: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Repeat Count</span>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={step.repeat ?? 1}
                                onChange={(e) => updateStep(idx, { repeat: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Swipe Duration (ms)</span>
                              <input
                                type="number"
                                min={100}
                                max={2000}
                                value={step.durationMs ?? 400}
                                onChange={(e) => updateStep(idx, { durationMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Delay Between (ms)</span>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={step.delayBetweenMs ?? 900}
                                onChange={(e) => updateStep(idx, { delayBetweenMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                          </>
                        )}

                        {step.type === 'input_text' && (
                          <>
                            <label className="space-y-1 sm:col-span-2">
                              <span className="text-[11px] text-slate-400">Text to Type</span>
                              <input
                                type="text"
                                value={step.text || ''}
                                onChange={(e) => updateStep(idx, { text: e.target.value })}
                                placeholder="Search query or message..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                              />
                            </label>
                            <label className="flex items-center gap-2 pt-4 text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(step.pressEnter)}
                                onChange={(e) => updateStep(idx, { pressEnter: e.target.checked })}
                                className="rounded accent-indigo-500"
                              />
                              Press Enter
                            </label>
                          </>
                        )}

                        {step.type === 'wait' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Min Delay (ms)</span>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={step.minMs ?? step.ms ?? 1000}
                                onChange={(e) => updateStep(idx, { minMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Max Delay (ms)</span>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={step.maxMs ?? step.minMs ?? step.ms ?? 1000}
                                onChange={(e) => updateStep(idx, { maxMs: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                              />
                            </label>
                          </>
                        )}

                        {step.type === 'keyevent' && (
                          <label className="space-y-1">
                            <span className="text-[11px] text-slate-400">Key</span>
                            <select
                              value={step.key || 'BACK'}
                              onChange={(e) => updateStep(idx, { key: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100"
                            >
                              <option value="BACK">BACK</option>
                              <option value="HOME">HOME</option>
                              <option value="RECENTS">RECENTS</option>
                              <option value="ENTER">ENTER</option>
                              <option value="DEL">DEL</option>
                              <option value="MEDIA_PLAY_PAUSE">MEDIA_PLAY_PAUSE</option>
                              <option value="VOL_UP">VOL_UP</option>
                              <option value="VOL_DOWN">VOL_DOWN</option>
                            </select>
                          </label>
                        )}

                        {step.type === 'shell' && (
                          <label className="space-y-1 sm:col-span-3">
                            <span className="text-[11px] text-slate-400">ADB Shell Command</span>
                            <input
                              type="text"
                              value={step.command || ''}
                              onChange={(e) => updateStep(idx, { command: e.target.value })}
                              placeholder="wm size"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-slate-100 font-mono"
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Add Step Palette */}
                <div className="rounded-2xl border border-dashed border-white/[0.12] p-4">
                  <div className="text-xs font-medium text-slate-400 mb-2.5">Add Step to Pipeline</div>
                  <div className="flex flex-wrap gap-2">
                    {STEP_TYPES.map((st) => {
                      const Icon = st.icon;
                      return (
                        <button
                          key={st.type}
                          onClick={() => addStep(st.type)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-slate-200 transition-colors cursor-pointer"
                        >
                          <Icon className={`w-3.5 h-3.5 ${st.color}`} />
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Live Execution Monitor */}
              <div className="w-80 shrink-0 border-l border-white/[0.08] bg-[#090d16]/70 p-4 overflow-y-auto space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Workflow className="w-3.5 h-3.5 text-cyan-300" />
                    Execution Runs
                  </div>
                </div>

                {recentRuns.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-xs text-slate-500">
                    No runs yet. Click <strong className="text-cyan-300">Run</strong> to scale across selected devices.
                  </div>
                ) : (
                  recentRuns.map((run) => (
                    <div key={run.runId} className="rounded-xl glass-card p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {run.workflowName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {new Date(run.startedAt).toLocaleTimeString()}
                          </div>
                        </div>
                        {run.status === 'running' ? (
                          <button
                            onClick={() => onStopRun(run.runId)}
                            className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[10px] font-medium cursor-pointer"
                          >
                            Stop
                          </button>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              run.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : run.status === 'stopped'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {run.status}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {run.devices.map((d) => (
                          <div key={d.serial} className="rounded-lg bg-black/35 p-2 text-[11px]">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-slate-200 truncate">{d.serial}</span>
                              <span className="flex items-center gap-1 shrink-0">
                                {d.status === 'running' || d.status === 'waiting' ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-cyan-300" />
                                ) : d.status === 'completed' ? (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <XCircle className="w-3 h-3 text-rose-400" />
                                )}
                                <span className="text-[10px] text-slate-400">
                                  L{d.loop || 1}/{d.totalLoops} · {Math.max(0, d.stepIndex + 1)}/{d.totalSteps}
                                </span>
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {d.currentStepLabel}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
