import React, { useState } from 'react';
import {
  Rocket,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Square,
  Pin,
  Package,
  DownloadCloud
} from 'lucide-react';

export default function AppsView({
  apps,
  activeDevice,
  onLaunchApp,
  onInstallPlayStore,
  onSaveApp,
  onDeleteApp,
  onLoadPackages,
  onForceStop
}) {
  const [packages, setPackages] = useState([]);
  const [loadingPkgs, setLoadingPkgs] = useState(false);
  const [thirdPartyOnly, setThirdPartyOnly] = useState(true);
  const [pkgSearch, setPkgSearch] = useState('');
  const [installingPkg, setInstallingPkg] = useState('');
  const [directInstallPkg, setDirectInstallPkg] = useState('');

  const [newName, setNewName] = useState('');
  const [newPkg, setNewPkg] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newAccent, setNewAccent] = useState('#6366F1');

  const isOnline = activeDevice?.state === 'device';

  async function handleScanPackages() {
    if (!isOnline) return;
    setLoadingPkgs(true);
    try {
      const res = await onLoadPackages(thirdPartyOnly);
      setPackages(res?.packages || []);
    } finally {
      setLoadingPkgs(false);
    }
  }

  async function handleAddPreset(e) {
    e.preventDefault();
    if (!newName.trim() && !newPkg.trim()) return;
    await onSaveApp({
      name: newName.trim() || newPkg.trim(),
      packageCandidates: newPkg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      urlFallback: newUrl.trim(),
      accent: newAccent,
      pinned: true
    });
    setNewName('');
    setNewPkg('');
    setNewUrl('');
  }

  const filteredPkgs = packages.filter((p) =>
    pkgSearch.trim() ? p.toLowerCase().includes(pkgSearch.trim().toLowerCase()) : true
  );

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto p-6 space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">App Hub & Package Manager</h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Launch Facebook, YouTube, TikTok, or add any custom Android app preset to scale across devices.
        </p>
      </div>

      {/* Direct Play Store Install + Add Custom App Preset */}
      <div className="glass-panel rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <DownloadCloud className="w-4 h-4 text-emerald-400" />
            Auto-Download & Install From Google Play Store (No Browser)
          </div>
          <button
            disabled={!isOnline || Boolean(installingPkg)}
            onClick={async () => {
              const pack = [
                'com.facebook.katana',
                'com.google.android.youtube',
                'com.zhiliaoapp.musically',
                'com.instagram.android'
              ];
              for (const pkg of pack) {
                setInstallingPkg(pkg);
                try {
                  await onInstallPlayStore(pkg);
                } catch {
                  // Toast already shown by handler
                }
              }
              setInstallingPkg('');
            }}
            className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/30 text-indigo-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            {installingPkg ? `Installing ${installingPkg}...` : 'Auto-Install FB + YT + TikTok + IG'}
          </button>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={directInstallPkg}
            onChange={(e) => setDirectInstallPkg(e.target.value)}
            placeholder="Package ID (e.g. com.facebook.katana, com.zhiliaoapp.musically, com.google.android.youtube)"
            className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs font-mono text-white placeholder-slate-500"
          />
          <button
            disabled={!isOnline || !directInstallPkg.trim() || Boolean(installingPkg)}
            onClick={async () => {
              const target = directInstallPkg.trim();
              setInstallingPkg(target);
              try {
                await onInstallPlayStore(target);
              } finally {
                setInstallingPkg('');
              }
            }}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-40 shrink-0"
          >
            {installingPkg === directInstallPkg.trim() && installingPkg
              ? 'Installing...'
              : 'Install via Play Store'}
          </button>
        </div>
      </div>

      {/* Add Custom App Preset */}
      <form onSubmit={handleAddPreset} className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="text-xs font-semibold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-400" />
          Add Custom App Shortcut
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Display Name (e.g. Spotify)"
            className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
          <input
            type="text"
            value={newPkg}
            onChange={(e) => setNewPkg(e.target.value)}
            placeholder="Package ID (e.g. com.spotify.music)"
            className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
          <input
            type="text"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="Optional Fallback URL"
            className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
          <div className="flex gap-2">
            <input
              type="color"
              value={newAccent}
              onChange={(e) => setNewAccent(e.target.value)}
              className="w-10 h-9 rounded-xl bg-black/40 border border-white/[0.1] cursor-pointer p-1"
            />
            <button
              type="submit"
              className="flex-1 py-2 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold cursor-pointer"
            >
              Add App
            </button>
          </div>
        </div>
      </form>

      {/* Preset Grid */}
      <div className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Configured App Shortcuts ({apps.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {apps.map((app) => (
            <div key={app.id} className="glass-panel rounded-2xl p-3.5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                    style={{ backgroundColor: app.accent || '#6366F1' }}
                  >
                    {app.shortLabel || app.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{app.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {app.packageCandidates?.[0] || app.urlFallback}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onSaveApp({ ...app, pinned: !app.pinned })}
                    title={app.pinned ? 'Pinned to Quick Launch' : 'Pin to Quick Launch'}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      app.pinned ? 'text-cyan-300 bg-cyan-500/15' : 'text-slate-500 hover:text-white'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onDeleteApp(app.id)}
                    title="Delete preset"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  disabled={!isOnline}
                  onClick={() => onLaunchApp(app)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/30 text-indigo-200 text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  Launch
                </button>
                {app.packageCandidates?.[0] && (
                  <>
                    <button
                      disabled={!isOnline || Boolean(installingPkg)}
                      onClick={async () => {
                        const pkg = app.packageCandidates[0];
                        setInstallingPkg(pkg);
                        try {
                          await onInstallPlayStore(pkg);
                        } finally {
                          setInstallingPkg('');
                        }
                      }}
                      title="Auto-download from Google Play Store"
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/25 text-emerald-200 text-xs cursor-pointer disabled:opacity-40"
                    >
                      <DownloadCloud className={`w-3.5 h-3.5 ${installingPkg === app.packageCandidates[0] ? 'animate-bounce' : ''}`} />
                    </button>
                    <button
                      disabled={!isOnline}
                      onClick={() => onForceStop(app.packageCandidates[0])}
                      title="Force Stop"
                      className="px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/20 border border-white/[0.08] text-slate-300 hover:text-rose-200 text-xs cursor-pointer disabled:opacity-40"
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Installed Packages Browser */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Package className="w-4 h-4 text-cyan-400" />
            Installed Packages on {activeDevice?.displayName || 'Device'}
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={thirdPartyOnly}
                onChange={(e) => setThirdPartyOnly(e.target.checked)}
                className="rounded accent-indigo-500"
              />
              3rd-party only
            </label>
            <button
              disabled={!isOnline || loadingPkgs}
              onClick={handleScanPackages}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPkgs ? 'animate-spin' : ''}`} />
              Scan Installed Apps
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={pkgSearch}
            onChange={(e) => setPkgSearch(e.target.value)}
            placeholder="Filter packages (e.g. facebook, youtube, tiktok)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        {filteredPkgs.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 text-center">
            {packages.length === 0
              ? 'Click "Scan Installed Apps" to list packages installed on the active device.'
              : 'No packages match your search.'}
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
            {filteredPkgs.map((pkg) => (
              <div key={pkg} className="py-2 px-1 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-200 truncate">{pkg}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onLaunchApp({ name: pkg, packageCandidates: [pkg] })}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 text-[11px] cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    onClick={() =>
                      onSaveApp({
                        name: pkg.split('.').pop() || pkg,
                        packageCandidates: [pkg],
                        pinned: true
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-[11px] cursor-pointer"
                  >
                    + Pin
                  </button>
                  <button
                    onClick={() => onForceStop(pkg)}
                    className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 text-[11px] cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
