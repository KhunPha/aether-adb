import React from 'react';
import {
  Smartphone,
  Workflow,
  Layers,
  LayoutGrid,
  Terminal,
  Plus,
  RefreshCw,
  Settings,
  Radio,
  Cpu,
  Check,
  Wifi,
  Usb,
  Clapperboard,
  Shield,
  Share2,
  Sparkles
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'studio', label: 'Device Studio', icon: Smartphone, desc: 'Live screen & auto-scroll' },
  { id: 'flow', label: 'Google Flow Story', icon: Clapperboard, desc: '3-min video storyboard' },
  { id: 'publish', label: 'Auto-Post Social', icon: Share2, desc: 'YT, FB (Full) & TikTok (Short)' },
  { id: 'google-ai', label: 'Google AI Toolkit', icon: Sparkles, desc: 'Pro/Ultra SKU & Frida check' },
  { id: 'root', label: 'Root & Files', icon: Shield, desc: 'Root ADB, files, APK, rec' },
  { id: 'automation', label: 'Automation', icon: Workflow, desc: 'Scalable flow builder' },
  { id: 'fleet', label: 'Fleet & MuMu', icon: Layers, desc: 'Multi-device & VMs' },
  { id: 'apps', label: 'App Hub', icon: LayoutGrid, desc: 'Packages & presets' },
  { id: 'terminal', label: 'ADB Console', icon: Terminal, desc: 'Root shell & live logs' }
];

export default function Sidebar({
  activeTab,
  onTabChange,
  devices,
  mumuInstances,
  activeSerial,
  onSelectActive,
  selectedSerials,
  onToggleScaleSerial,
  onSelectAllOnline,
  onClearScaleSelection,
  onRefreshDevices,
  refreshing,
  onOpenConnect,
  onOpenSettings,
  health,
  activeRunsCount,
  autoScrollCount = 0
}) {
  const onlineDevices = devices.filter((d) => d.state === 'device');
  const stoppedMuMuCount = mumuInstances.filter((m) => !m.isAndroidStarted).length;

  return (
    <aside className="w-72 shrink-0 h-full flex flex-col border-r border-white/[0.08] bg-[#090d16]/95 select-none">
      {/* Brand */}
      <div className="px-4 py-4 border-b border-white/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 p-[1px] shadow-lg shadow-indigo-500/20">
            <div className="w-full h-full rounded-[11px] bg-[#0b101d] flex items-center justify-center">
              <Cpu className="w-4.5 h-4.5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="font-semibold text-sm tracking-tight text-white flex items-center gap-1.5">
              AetherADB
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-400/20">
                STUDIO
              </span>
            </div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  health?.adbOk ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
                }`}
              />
              {onlineDevices.length} online
              {stoppedMuMuCount > 0 ? ` · ${stoppedMuMuCount} VM idle` : ''}
            </div>
          </div>
        </div>
        <button
          onClick={onOpenSettings}
          title="Settings"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="p-2.5 space-y-1 border-b border-white/[0.07]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-indigo-500/20 via-indigo-500/10 to-transparent text-white border border-indigo-400/25 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium leading-tight flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span>{item.label}</span>
                    {item.id === 'studio' && autoScrollCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[9px] rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                        SCROLL
                      </span>
                    )}
                  </span>
                  {item.id === 'automation' && activeRunsCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 animate-pulse">
                      {activeRunsCount} running
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.desc}</div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Connected Devices & Scale Fleet Selector */}
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="px-3.5 pt-3 pb-2 flex items-center justify-between">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Target Devices
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onRefreshDevices}
              title="Refresh devices"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-indigo-300' : ''}`} />
            </button>
            <button
              onClick={onOpenConnect}
              title="Connect TCP/IP or launch MuMu VM"
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 border border-indigo-400/25 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Connect
            </button>
          </div>
        </div>

        {/* Scale multi-select toolbar */}
        {onlineDevices.length > 0 && (
          <div className="px-3.5 pb-2 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Radio className="w-3 h-3 text-cyan-400" />
              Scale targets:{' '}
              <strong className="text-cyan-300 font-semibold">{selectedSerials.length}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={onSelectAllOnline}
                className="text-indigo-300 hover:text-indigo-200 cursor-pointer"
              >
                All
              </button>
              {selectedSerials.length > 0 && (
                <button
                  onClick={onClearScaleSelection}
                  className="text-slate-500 hover:text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1.5">
          {devices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] p-4 text-center">
              <p className="text-xs text-slate-300 font-medium">No ADB devices active</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Plug in USB, connect Wi-Fi ADB, or start a MuMuPlayer VM.
              </p>
              <button
                onClick={onOpenConnect}
                className="mt-3 w-full py-1.5 px-3 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Connect / Launch VM
              </button>
            </div>
          ) : (
            devices.map((dev) => {
              const isFocused = dev.serial === activeSerial;
              const isChecked = selectedSerials.includes(dev.serial);
              const isOnline = dev.state === 'device';
              return (
                <div
                  key={dev.serial}
                  onClick={() => onSelectActive(dev.serial)}
                  className={`group rounded-xl p-2.5 border transition-all cursor-pointer ${
                    isFocused
                      ? 'bg-indigo-500/12 border-indigo-400/35 shadow-sm shadow-indigo-500/10'
                      : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleScaleSerial(dev.serial);
                      }}
                      title="Include in multi-device Scale actions"
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                        !isOnline
                          ? 'border-white/10 opacity-30 cursor-not-allowed'
                          : isChecked
                          ? 'bg-cyan-500 border-cyan-400 text-slate-950 cursor-pointer'
                          : 'border-white/20 hover:border-cyan-400/60 cursor-pointer'
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-medium text-white truncate">
                          {dev.displayName || dev.serial}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${
                            isOnline
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {dev.state}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400 font-mono">
                        <span className="flex items-center gap-1 truncate">
                          {dev.connectionType === 'tcpip' ? (
                            <Wifi className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
                          ) : (
                            <Usb className="w-2.5 h-2.5 text-indigo-400 shrink-0" />
                          )}
                          {dev.serial}
                        </span>
                      </div>

                      {isOnline && (
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                          {dev.androidVersion && <span>Android {dev.androidVersion}</span>}
                          {dev.resolution?.width && (
                            <span>
                              {dev.resolution.width}×{dev.resolution.height}
                            </span>
                          )}
                          {dev.isRooted && (
                            <span className="px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 font-semibold">
                              ROOT
                            </span>
                          )}
                          {dev.isMuMu && (
                            <span className="text-indigo-300/90 font-medium">MuMu #{dev.mumuIndex}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
