import React, { useState } from 'react';
import {
  Rocket,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Send,
  Globe,
  Volume2,
  VolumeX,
  Power,
  Bell,
  Play,
  Square,
  Radio,
  Plus,
  Repeat
} from 'lucide-react';

export default function ControlsPanel({
  apps,
  isOnline,
  scaleBroadcast,
  onToggleScaleBroadcast,
  targetCount,
  onLaunchApp,
  onOpenUrl,
  onScroll,
  onInputText,
  onKeyevent,
  onNotifications,
  onGoToApps,
  autoScrollStatus,
  onStartAutoScroll,
  onStopAutoScroll
}) {
  const [urlInput, setUrlInput] = useState('https://flow.google');
  const [textInput, setTextInput] = useState('');
  const [pressEnter, setPressEnter] = useState(true);
  const [distancePct, setDistancePct] = useState(55);
  const [durationMs, setDurationMs] = useState(380);

  const [autoDirection, setAutoDirection] = useState('down');
  const [autoMinSec, setAutoMinSec] = useState(1.8);
  const [autoMaxSec, setAutoMaxSec] = useState(3.2);
  const [autoMaxScrolls, setAutoMaxScrolls] = useState(0);
  const [autoMaxMinutes, setAutoMaxMinutes] = useState(0);
  const [autoHumanize, setAutoHumanize] = useState(true);

  const isAutoScrolling = (autoScrollStatus?.runningCount || 0) > 0;
  const activeAutoCount = (autoScrollStatus?.active || []).reduce((sum, j) => sum + (j.count || 0), 0);

  const pinnedApps = apps.filter((a) => a.pinned);

  return (
    <div className="space-y-4">
      {/* Scale Broadcast Switch */}
      <div className="rounded-xl p-3 bg-gradient-to-r from-cyan-500/10 via-indigo-500/10 to-transparent border border-cyan-400/20 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-cyan-300" />
            Scale Broadcast Mode
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {scaleBroadcast
              ? `Actions run across ${targetCount} checked device(s)`
              : 'Actions run on focused device only'}
          </div>
        </div>
        <button
          onClick={onToggleScaleBroadcast}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
            scaleBroadcast
              ? 'bg-cyan-500 text-slate-950 border-cyan-400'
              : 'bg-white/[0.04] text-slate-300 border-white/[0.1] hover:bg-white/[0.08]'
          }`}
        >
          {scaleBroadcast ? `ON (${targetCount})` : 'OFF'}
        </button>
      </div>

      {/* Quick Launch Apps */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Rocket className="w-3.5 h-3.5 text-indigo-400" />
            Quick Launch Apps
          </span>
          <button
            onClick={onGoToApps}
            className="text-[11px] text-indigo-300 hover:text-indigo-200 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Manage / Add
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {pinnedApps.map((app) => (
            <button
              key={app.id}
              disabled={!isOnline && !scaleBroadcast}
              onClick={() => onLaunchApp(app)}
              className="group flex items-center gap-2.5 p-2.5 rounded-xl glass-card hover:bg-white/[0.07] hover:border-white/[0.15] transition-all text-left cursor-pointer disabled:opacity-40"
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-sm"
                style={{ backgroundColor: app.accent || '#6366F1' }}
              >
                {app.shortLabel || app.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-100 truncate">{app.name}</div>
                <div className="text-[10px] text-slate-500 truncate font-mono">
                  {app.packageCandidates?.[0] || 'url'}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Open URL / Deep Link */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-cyan-400" />
          Open Link / Deep Link
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://youtube.com/... or fb://..."
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
          <button
            disabled={!isOnline || !urlInput.trim()}
            onClick={() => onOpenUrl(urlInput.trim())}
            className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
          >
            Open
          </button>
        </div>
      </div>

      {/* Scroll & Gesture Pad */}
      <div className="glass-card rounded-xl p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">Scroll & Swipe Controls</span>
          <span className="text-[10px] font-mono text-slate-400">
            {distancePct}% · {durationMs}ms
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 max-w-[210px] mx-auto">
          <div />
          <button
            disabled={!isOnline}
            onClick={() => onScroll('up', { distancePct, durationMs })}
            className="flex flex-col items-center justify-center py-2 rounded-xl bg-white/[0.05] hover:bg-indigo-500/25 border border-white/[0.08] text-slate-200 text-[11px] cursor-pointer disabled:opacity-40"
          >
            <ArrowUp className="w-4 h-4 text-cyan-300" />
            Up
          </button>
          <div />

          <button
            disabled={!isOnline}
            onClick={() => onScroll('left', { distancePct, durationMs })}
            className="flex flex-col items-center justify-center py-2 rounded-xl bg-white/[0.05] hover:bg-indigo-500/25 border border-white/[0.08] text-slate-200 text-[11px] cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-300" />
            Left
          </button>
          <button
            disabled={!isOnline}
            onClick={() => onScroll('down', { distancePct, durationMs })}
            className="flex flex-col items-center justify-center py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/30 text-white text-[11px] font-medium cursor-pointer disabled:opacity-40"
          >
            <ArrowDown className="w-4 h-4 text-indigo-300" />
            Down
          </button>
          <button
            disabled={!isOnline}
            onClick={() => onScroll('right', { distancePct, durationMs })}
            className="flex flex-col items-center justify-center py-2 rounded-xl bg-white/[0.05] hover:bg-indigo-500/25 border border-white/[0.08] text-slate-200 text-[11px] cursor-pointer disabled:opacity-40"
          >
            <ArrowRight className="w-4 h-4 text-cyan-300" />
            Right
          </button>
        </div>

        <div className="space-y-2 pt-1">
          <label className="block">
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Scroll Distance</span>
              <span>{distancePct}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={80}
              value={distancePct}
              onChange={(e) => setDistancePct(Number(e.target.value))}
              className="w-full accent-indigo-500 cursor-pointer"
            />
          </label>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">Speed</span>
            <div className="flex gap-1">
              {[
                { label: 'Fast', ms: 200 },
                { label: 'Smooth', ms: 380 },
                { label: 'Slow', ms: 700 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => setDurationMs(preset.ms)}
                  className={`px-2 py-1 rounded-md border cursor-pointer ${
                    durationMs === preset.ms
                      ? 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200'
                      : 'bg-white/[0.03] border-white/[0.07] text-slate-400 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Continuous Auto-Scroll Engine */}
      <div className="rounded-xl p-3 bg-gradient-to-br from-indigo-500/12 via-slate-900/80 to-cyan-500/10 border border-indigo-400/25 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Repeat className={`w-3.5 h-3.5 text-cyan-300 ${isAutoScrolling ? 'animate-spin' : ''}`} />
            Auto-Scroll Engine
          </span>
          {isAutoScrolling && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
              {activeAutoCount} scrolls
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="space-y-1">
            <span className="text-slate-400">Direction</span>
            <select
              value={autoDirection}
              onChange={(e) => setAutoDirection(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-black/45 border border-white/[0.1] text-white"
            >
              <option value="down">Down ↓ (Feed)</option>
              <option value="up">Up ↑ (Feed)</option>
              <option value="left">Left ←</option>
              <option value="right">Right →</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Stop After</span>
            <select
              value={`${autoMaxScrolls}:${autoMaxMinutes}`}
              onChange={(e) => {
                const [sc, mn] = e.target.value.split(':').map(Number);
                setAutoMaxScrolls(sc);
                setAutoMaxMinutes(mn);
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-black/45 border border-white/[0.1] text-white"
            >
              <option value="0:0">Until Stopped (∞)</option>
              <option value="20:0">20 Scrolls</option>
              <option value="50:0">50 Scrolls</option>
              <option value="0:3">3 Minutes</option>
              <option value="0:5">5 Minutes</option>
              <option value="0:10">10 Minutes</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="space-y-1">
            <span className="text-slate-400">Min Delay (sec)</span>
            <input
              type="number"
              min={0.3}
              max={60}
              step={0.1}
              value={autoMinSec}
              onChange={(e) => setAutoMinSec(Number(e.target.value))}
              className="w-full px-2 py-1 rounded-lg bg-black/45 border border-white/[0.1] text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Delay (sec)</span>
            <input
              type="number"
              min={0.3}
              max={60}
              step={0.1}
              value={autoMaxSec}
              onChange={(e) => setAutoMaxSec(Number(e.target.value))}
              className="w-full px-2 py-1 rounded-lg bg-black/45 border border-white/[0.1] text-white font-mono"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={autoHumanize}
            onChange={(e) => setAutoHumanize(e.target.checked)}
            className="rounded accent-cyan-500"
          />
          Humanize swipe jitter & timing
        </label>

        {isAutoScrolling ? (
          <button
            onClick={onStopAutoScroll}
            className="w-full py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Auto-Scroll
          </button>
        ) : (
          <button
            disabled={!isOnline}
            onClick={() =>
              onStartAutoScroll({
                direction: autoDirection,
                distancePct,
                durationMs,
                minIntervalMs: Math.round(autoMinSec * 1000),
                maxIntervalMs: Math.round(Math.max(autoMinSec, autoMaxSec) * 1000),
                maxScrolls: autoMaxScrolls,
                maxMinutes: autoMaxMinutes,
                humanize: autoHumanize
              })
            }
            className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:brightness-110 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start Auto-Scroll ({scaleBroadcast ? `${targetCount} devices` : 'active'})
          </button>
        )}
      </div>

      {/* Type Text */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="text-xs font-medium text-slate-200">Inject Text</div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!textInput || !isOnline) return;
            onInputText(textInput, pressEnter);
            setTextInput('');
          }}
          className="space-y-2"
        >
          <div className="flex gap-1.5">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Type into focused Android field..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              disabled={!isOnline || !textInput}
              className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={pressEnter}
              onChange={(e) => setPressEnter(e.target.checked)}
              className="rounded accent-indigo-500"
            />
            Press Enter after typing
          </label>
        </form>
      </div>

      {/* Hardware & Media Keys */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="text-xs font-medium text-slate-200">Device Keys</div>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { label: 'Vol +', key: 'VOL_UP', icon: Volume2 },
            { label: 'Vol -', key: 'VOL_DOWN', icon: VolumeX },
            { label: 'Play', key: 'MEDIA_PLAY_PAUSE', icon: Play },
            { label: 'Power', key: 'POWER', icon: Power }
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.key}
                disabled={!isOnline}
                onClick={() => onKeyevent(btn.key)}
                className="flex flex-col items-center gap-1 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] text-[10px] text-slate-300 cursor-pointer disabled:opacity-40"
              >
                <Icon className="w-3.5 h-3.5" />
                {btn.label}
              </button>
            );
          })}
        </div>
        <button
          disabled={!isOnline}
          onClick={onNotifications}
          className="w-full py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-xs text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          <Bell className="w-3.5 h-3.5 text-amber-300" />
          Pull Down Notifications
        </button>
      </div>
    </div>
  );
}
