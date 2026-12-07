import React, { useState } from 'react';
import {
  Play,
  Power,
  RotateCw,
  Wifi,
  Smartphone,
  ArrowDown,
  ArrowUp,
  Home,
  ArrowLeft,
  Radio,
  Plus,
  Cpu
} from 'lucide-react';

export default function FleetView({
  devices,
  mumuInstances,
  selectedSerials,
  onToggleScaleSerial,
  onSelectAllOnline,
  onFocusDeviceInStudio,
  onBatchAction,
  apps,
  onMuMuAction,
  onOpenConnect
}) {
  const [busyVm, setBusyVm] = useState(null);
  const [batchStatus, setBatchStatus] = useState('');

  const onlineDevices = devices.filter((d) => d.state === 'device');
  const broadcastTargets =
    selectedSerials.length > 0 ? selectedSerials : onlineDevices.map((d) => d.serial);

  async function runBatch(action, payload, label) {
    if (broadcastTargets.length === 0) return;
    setBatchStatus(`Running "${label}" on ${broadcastTargets.length} device(s)...`);
    try {
      const res = await onBatchAction(broadcastTargets, action, payload);
      const okCount = (res?.results || []).filter((r) => r.ok).length;
      setBatchStatus(`Completed "${label}": ${okCount}/${broadcastTargets.length} succeeded`);
    } catch (err) {
      setBatchStatus(`Failed: ${err.message}`);
    }
  }

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto p-6 space-y-6">
      {/* Header + Batch Broadcast Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Device Fleet & MuMuPlayer VMs</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Scale actions across multiple phones or emulators simultaneously, and start/stop MuMu instances.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onSelectAllOnline}
            className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-slate-200 cursor-pointer"
          >
            Select All Online ({onlineDevices.length})
          </button>
          <button
            onClick={onOpenConnect}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Connect TCP/IP
          </button>
        </div>
      </div>

      {/* Multi-Device Quick Broadcast */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400" />
            Fleet Broadcast ({broadcastTargets.length} target{broadcastTargets.length === 1 ? '' : 's'})
          </div>
          {batchStatus && <span className="text-xs text-cyan-300">{batchStatus}</span>}
        </div>

        <div className="flex flex-wrap gap-2">
          {apps.slice(0, 5).map((app) => (
            <button
              key={app.id}
              disabled={broadcastTargets.length === 0}
              onClick={() =>
                runBatch(
                  'launch_app',
                  {
                    packageName: app.packageCandidates?.[0],
                    fallbackPackages: app.packageCandidates?.slice(1),
                    fallbackUrl: app.urlFallback
                  },
                  `Open ${app.name}`
                )
              }
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-slate-100 cursor-pointer disabled:opacity-40"
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: app.accent || '#6366F1' }}
              />
              Open {app.name}
            </button>
          ))}

          <button
            disabled={broadcastTargets.length === 0}
            onClick={() => runBatch('scroll', { direction: 'down', distancePct: 55 }, 'Scroll Down')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/25 text-xs text-cyan-200 cursor-pointer disabled:opacity-40"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            Scroll Down
          </button>
          <button
            disabled={broadcastTargets.length === 0}
            onClick={() => runBatch('scroll', { direction: 'up', distancePct: 55 }, 'Scroll Up')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/25 text-xs text-cyan-200 cursor-pointer disabled:opacity-40"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            Scroll Up
          </button>
          <button
            disabled={broadcastTargets.length === 0}
            onClick={() => runBatch('keyevent', { key: 'HOME' }, 'Home')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
          >
            <Home className="w-3.5 h-3.5" />
            Home
          </button>
          <button
            disabled={broadcastTargets.length === 0}
            onClick={() => runBatch('keyevent', { key: 'BACK' }, 'Back')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
        </div>
      </div>

      {/* MuMuPlayer VMs */}
      {mumuInstances.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-400" />
            MuMuPlayer Instances ({mumuInstances.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {mumuInstances.map((vm) => {
              const running = vm.isAndroidStarted;
              const isBusy = busyVm === vm.index;
              return (
                <div key={vm.index} className="glass-panel rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {vm.name} <span className="text-slate-400 font-mono text-xs">#{vm.index}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Android {vm.androidVersion || '?'} · {vm.adbSerial || 'ADB port ready on launch'}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        running
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                          : 'bg-slate-700/40 text-slate-400'
                      }`}
                    >
                      {running ? 'Running' : 'Stopped'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!running ? (
                      <button
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyVm(vm.index);
                          try {
                            await onMuMuAction('launch', vm.index);
                          } finally {
                            setBusyVm(null);
                          }
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isBusy ? 'Launching...' : 'Launch VM'}
                      </button>
                    ) : (
                      <>
                        <button
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyVm(vm.index);
                            try {
                              await onMuMuAction('connect', vm.index);
                            } finally {
                              setBusyVm(null);
                            }
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 text-xs font-medium cursor-pointer"
                        >
                          <Wifi className="w-3.5 h-3.5" />
                          Connect ADB
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyVm(vm.index);
                            try {
                              await onMuMuAction('restart', vm.index);
                            } finally {
                              setBusyVm(null);
                            }
                          }}
                          title="Restart VM"
                          className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyVm(vm.index);
                            try {
                              await onMuMuAction('shutdown', vm.index);
                            } finally {
                              setBusyVm(null);
                            }
                          }}
                          title="Shutdown VM"
                          className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ADB Devices Grid */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-cyan-400" />
          ADB Devices ({devices.length})
        </h2>

        {devices.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-400">
            No ADB devices connected yet. Launch a MuMuPlayer VM above or connect a USB/Wi-Fi device.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {devices.map((dev) => {
              const online = dev.state === 'device';
              const checked = selectedSerials.includes(dev.serial);
              return (
                <div key={dev.serial} className="glass-panel rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {dev.displayName || dev.serial}
                      </div>
                      <div className="text-xs font-mono text-slate-400 truncate mt-0.5">
                        {dev.serial}
                      </div>
                    </div>
                    <button
                      disabled={!online}
                      onClick={() => onToggleScaleSerial(dev.serial)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer disabled:opacity-40 ${
                        checked
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-white/[0.04] text-slate-300 border-white/[0.1]'
                      }`}
                    >
                      {checked ? 'Selected' : 'Select'}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-300">
                    <div className="bg-black/30 rounded-lg px-2 py-1.5">
                      <div className="text-[10px] text-slate-500">Status</div>
                      <div className={online ? 'text-emerald-300 font-medium' : 'text-amber-300'}>
                        {dev.state}
                      </div>
                    </div>
                    <div className="bg-black/30 rounded-lg px-2 py-1.5">
                      <div className="text-[10px] text-slate-500">Android</div>
                      <div>{dev.androidVersion || '—'}</div>
                    </div>
                    <div className="bg-black/30 rounded-lg px-2 py-1.5">
                      <div className="text-[10px] text-slate-500">Screen</div>
                      <div>
                        {dev.resolution?.width ? `${dev.resolution.width}×${dev.resolution.height}` : '—'}
                      </div>
                    </div>
                  </div>

                  <button
                    disabled={!online}
                    onClick={() => onFocusDeviceInStudio(dev.serial)}
                    className="w-full py-2 rounded-xl bg-white/[0.06] hover:bg-indigo-500/25 border border-white/[0.09] hover:border-indigo-400/40 text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Open in Live Studio
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
