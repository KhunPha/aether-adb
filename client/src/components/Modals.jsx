import React, { useState } from 'react';
import { X, Wifi, Cpu, Play, Power, Settings as SettingsIcon, Radar } from 'lucide-react';

const EMULATOR_PRESETS = [
  { label: 'MuMu 12', addr: '127.0.0.1:16384' },
  { label: 'MuMu 12 #2', addr: '127.0.0.1:16416' },
  { label: 'MuMu 6/Pro', addr: '127.0.0.1:7555' },
  { label: 'LDPlayer / AVD', addr: '127.0.0.1:5555' },
  { label: 'LDPlayer #2', addr: '127.0.0.1:5557' },
  { label: 'Waydroid', addr: '192.168.240.112:5555' },
  { label: 'NoxPlayer', addr: '127.0.0.1:62001' },
  { label: 'MEmu', addr: '127.0.0.1:21503' }
];

export function DeviceConnectModal({
  open,
  onClose,
  onConnectTcp,
  onScanAll,
  onRestartAdb,
  onPairTcp,
  mumuInstances,
  onMuMuAction
}) {
  const [hostPort, setHostPort] = useState('127.0.0.1:16384');
  const [pairTarget, setPairTarget] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function handleConnect(e) {
    e.preventDefault();
    if (!hostPort.trim()) return;
    setBusy(true);
    setStatus('');
    try {
      const res = await onConnectTcp(hostPort.trim());
      setStatus(res.output || 'Connected');
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handlePair(e) {
    e.preventDefault();
    if (!pairTarget.trim() || !pairCode.trim()) return;
    setBusy(true);
    setStatus('');
    try {
      const res = await onPairTcp(pairTarget.trim(), pairCode.trim());
      setStatus(res.output || 'Paired');
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg glass-panel rounded-2xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Wifi className="w-4 h-4 text-cyan-400" />
            Connect Devices & Emulators
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-Scan All Emulators & ADBs */}
        {onScanAll && (
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-400/20 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-indigo-200">Universal Emulator & ADB Scanner</div>
              <div className="text-[11px] text-slate-400">
                Auto-detects MuMu, LDPlayer, Waydroid, Android Studio AVD, Nox, BlueStacks & Wi-Fi mDNS
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onRestartAdb && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setStatus('');
                    try {
                      const res = await onRestartAdb();
                      setStatus(res?.output || 'ADB server restarted and rescanned');
                    } catch (err) {
                      setStatus(`Restart error: ${err.message}`);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-2.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                  title="Kill & restart ADB daemon if devices are stuck or offline"
                >
                  Restart ADB
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setStatus('');
                  try {
                    const res = await onScanAll();
                    const eps = res?.scan?.endpoints || [];
                    const connected = res?.scan?.connected || [];
                    setStatus(
                      eps.length > 0
                        ? `Found ${eps.length} open ADB endpoint(s): ${eps.map((e) => `${e.kind} (${e.serial})`).join(', ')}${
                            connected.length > 0 ? ` · Newly connected: ${connected.length}` : ''
                          }`
                        : 'No local emulator ADB ports responded. Make sure your emulator or Waydroid is running.'
                    );
                  } catch (err) {
                    setStatus(`Scan error: ${err.message}`);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Radar className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Scan &amp; Connect All
              </button>
            </div>
          </div>
        )}

        {/* TCP / IP Connect */}
        <form onSubmit={handleConnect} className="space-y-2">
          <label className="text-xs font-medium text-slate-300 block">
            Connect TCP/IP / Wi-Fi / Emulator ADB
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={hostPort}
              onChange={(e) => setHostPort(e.target.value)}
              placeholder="127.0.0.1:16384 or 192.168.240.112:5555"
              className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Connect
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {EMULATOR_PRESETS.map((preset) => (
              <button
                type="button"
                key={preset.addr}
                onClick={() => setHostPort(preset.addr)}
                className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[10px] font-mono text-slate-300 cursor-pointer"
                title={preset.addr}
              >
                {preset.label} ({preset.addr.split(':')[1]})
              </button>
            ))}
          </div>
        </form>

        {/* Android 11+ Pair */}
        <form onSubmit={handlePair} className="space-y-2 pt-2 border-t border-white/[0.07]">
          <label className="text-xs font-medium text-slate-300 block">
            Wireless Debugging Pair (Android 11+)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={pairTarget}
              onChange={(e) => setPairTarget(e.target.value)}
              placeholder="IP:PairingPort"
              className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-indigo-400"
            />
            <input
              type="text"
              value={pairCode}
              onChange={(e) => setPairCode(e.target.value)}
              placeholder="6-digit code"
              className="w-28 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Pair
            </button>
          </div>
        </form>

        {/* MuMuPlayer VMs */}
        {mumuInstances.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/[0.07]">
            <div className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-indigo-400" />
              Detected MuMuPlayer VMs
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {mumuInstances.map((vm) => (
                <div
                  key={vm.index}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                >
                  <div>
                    <div className="text-xs font-medium text-white">
                      {vm.name} <span className="font-mono text-slate-400">#{vm.index}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {vm.isAndroidStarted ? `Running · ${vm.adbSerial || ''}` : 'Stopped'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {!vm.isAndroidStarted ? (
                      <button
                        onClick={() => onMuMuAction('launch', vm.index)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Launch
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => onMuMuAction('connect', vm.index)}
                          className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-200 text-xs cursor-pointer"
                        >
                          Attach ADB
                        </button>
                        <button
                          onClick={() => onMuMuAction('shutdown', vm.index)}
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {status && (
          <div className="rounded-xl bg-black/40 border border-white/[0.08] p-2.5 text-xs font-mono text-cyan-200">
            {status}
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsModal({ open, onClose, settings, health, onSave }) {
  const [form, setForm] = useState(settings || {});
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg glass-panel rounded-2xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <SettingsIcon className="w-4 h-4 text-indigo-400" />
            AetherADB Settings
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="rounded-xl bg-black/35 border border-white/[0.07] p-3 space-y-1 text-[11px]">
            <div className="text-slate-400">
              Active ADB: <span className="font-mono text-cyan-300">{health?.adbPath || 'Auto'}</span>
            </div>
            <div className="text-slate-400">
              MuMuManager: <span className="font-mono text-indigo-300">{health?.mumuManagerPath || 'Not detected'}</span>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-300">Custom adb.exe Path (leave blank for auto-detect)</span>
            <input
              type="text"
              value={form.adbPath || ''}
              onChange={(e) => setForm({ ...form, adbPath: e.target.value })}
              placeholder="Auto-detect from PATH / Android SDK / MuMu"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-slate-300">Custom MuMuManager.exe Path</span>
            <input
              type="text"
              value={form.mumuManagerPath || ''}
              onChange={(e) => setForm({ ...form, mumuManagerPath: e.target.value })}
              placeholder="Auto-detect"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-slate-300">Google Flow Default URL</span>
            <input
              type="text"
              value={form.googleFlowUrl || 'https://flow.google'}
              onChange={(e) => setForm({ ...form, googleFlowUrl: e.target.value })}
              placeholder="https://flow.google"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-slate-300">Optional Gemini API Key (enhances 3-min storyboard prompts)</span>
            <input
              type="password"
              value={form.geminiApiKey || ''}
              onChange={(e) => setForm({ ...form, geminiApiKey: e.target.value })}
              placeholder="Optional — leave blank to use built-in cohesive planner"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-white"
            />
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={Boolean(form.autoConnectMuMu)}
              onChange={(e) => setForm({ ...form, autoConnectMuMu: e.target.checked })}
              className="rounded accent-indigo-500"
            />
            Automatically connect ADB when MuMuPlayer VM starts
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.autoRefreshAfterAction)}
              onChange={(e) => setForm({ ...form, autoRefreshAfterAction: e.target.checked })}
              className="rounded accent-indigo-500"
            />
            Capture fresh screenshot immediately after tap or scroll
          </label>

          <label className="flex items-center gap-2 text-emerald-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.autoInstallPlayStore !== false}
              onChange={(e) => setForm({ ...form, autoInstallPlayStore: e.target.checked })}
              className="rounded accent-emerald-500"
            />
            Auto-download missing apps from Google Play Store (never open browser)
          </label>

          <label className="flex items-center gap-2 text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.allowBrowserFallback)}
              onChange={(e) => setForm({ ...form, allowBrowserFallback: e.target.checked })}
              className="rounded accent-indigo-500"
            />
            Allow web browser fallback if native app is missing
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(form);
                onClose();
              } finally {
                setSaving(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}
