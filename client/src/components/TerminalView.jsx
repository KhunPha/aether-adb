import React, { useState } from 'react';
import { Terminal, Play, Trash2, Shield } from 'lucide-react';

const QUICK_COMMANDS = [
  { label: 'Root Check (id)', cmd: 'id' },
  { label: 'Screen Size', cmd: 'wm size' },
  { label: 'Current App Focus', cmd: 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp"' },
  { label: 'Android Version', cmd: 'getprop ro.build.version.release' },
  { label: '3rd-Party Apps', cmd: 'pm list packages -3' },
  { label: 'SELinux Status', cmd: 'getenforce' }
];

export default function TerminalView({ activeDevice, logs, onRunShell, onClearLocalShell }) {
  const [cmdInput, setCmdInput] = useState('');
  const [asRoot, setAsRoot] = useState(true);
  const [history, setHistory] = useState([]);
  const [running, setRunning] = useState(false);

  const isOnline = activeDevice?.state === 'device';

  async function execute(commandText) {
    const clean = commandText.trim();
    if (!clean || !isOnline) return;
    setRunning(true);
    try {
      const res = await onRunShell(clean, asRoot);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          serial: activeDevice.serial,
          command: clean,
          asRoot,
          stdout: res.stdout,
          stderr: res.stderr,
          ok: true
        },
        ...prev
      ]);
      setCmdInput('');
    } catch (err) {
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          serial: activeDevice?.serial || '',
          command: clean,
          asRoot,
          stdout: '',
          stderr: err.message,
          ok: false
        },
        ...prev
      ]);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex-1 min-w-0 h-full grid grid-cols-1 lg:grid-cols-2 overflow-hidden">
      {/* Interactive Shell */}
      <div className="flex flex-col h-full border-r border-white/[0.08] p-5 space-y-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              Interactive ADB Shell
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Target: <span className="font-mono text-indigo-300">{activeDevice?.serial || 'No device'}</span>
            </p>
          </div>

          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-400/30 text-xs text-emerald-300 cursor-pointer">
            <input
              type="checkbox"
              checked={asRoot}
              onChange={(e) => setAsRoot(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <Shield className="w-3.5 h-3.5" />
            Run as Root (`su`)
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_COMMANDS.map((q) => (
            <button
              key={q.cmd}
              disabled={!isOnline || running}
              onClick={() => execute(q.cmd)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer disabled:opacity-40"
            >
              {q.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            execute(cmdInput);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder="adb shell <command> (e.g. wm size)"
            className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/[0.1] text-xs font-mono text-cyan-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={!isOnline || running || !cmdInput.trim()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>
        </form>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
          {history.map((item) => (
            <div key={item.id} className="rounded-xl bg-black/45 border border-white/[0.08] p-3 font-mono text-xs space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-cyan-300">
                  {item.asRoot ? '# ' : '$ '}adb -s {item.serial} shell {item.command}
                </span>
                <span className={item.ok ? 'text-emerald-400' : 'text-rose-400'}>
                  {item.ok ? 'OK' : 'ERR'}
                </span>
              </div>
              {item.stdout && <pre className="text-slate-200 whitespace-pre-wrap break-all">{item.stdout}</pre>}
              {item.stderr && <pre className="text-rose-300 whitespace-pre-wrap break-all">{item.stderr}</pre>}
            </div>
          ))}
        </div>
      </div>

      {/* Live ADB Event Log */}
      <div className="flex flex-col h-full p-5 space-y-3 overflow-hidden">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Live ADB Command Stream</h2>
            <p className="text-[11px] text-slate-400">Every tap, swipe, UI dump, and launch executed</p>
          </div>
          {onClearLocalShell && (
            <button
              onClick={onClearLocalShell}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-xs text-slate-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear View
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 font-mono text-[11px] pr-1">
          {[...logs].reverse().map((log) => (
            <div key={log.id} className="rounded-lg bg-white/[0.025] border border-white/[0.06] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-indigo-300 truncate">{log.command}</span>
                <span className="shrink-0 flex items-center gap-2">
                  <span className="text-slate-500">{log.durationMs}ms</span>
                  <span className={log.ok ? 'text-emerald-400' : 'text-rose-400'}>
                    {log.ok ? 'OK' : 'FAIL'}
                  </span>
                </span>
              </div>
              {log.output && (
                <div className="text-slate-400 truncate mt-0.5">{log.output}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
