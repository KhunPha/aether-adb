import React, { useEffect, useState } from 'react';
import {
  Shield,
  ShieldCheck,
  Folder,
  File,
  Download,
  Upload,
  Trash2,
  RefreshCw,
  Video,
  Square,
  Wifi,
  Sun,
  RotateCw,
  PackagePlus,
  ClipboardPaste,
  CornerLeftUp
} from 'lucide-react';
import { api } from '../lib/api.js';

export default function RootControlView({ activeDevice, onToast }) {
  const [rootStatus, setRootStatus] = useState(null);
  const [asRoot, setAsRoot] = useState(true);
  const [currentPath, setCurrentPath] = useState('/sdcard');
  const [entries, setEntries] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [recordStatus, setRecordStatus] = useState({ recording: false, remotePath: '' });
  const [lastRecordedPath, setLastRecordedPath] = useState('');
  const [clipText, setClipText] = useState('');
  const [wmSizeInput, setWmSizeInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const serial = activeDevice?.serial;
  const isOnline = activeDevice?.state === 'device';

  async function loadRootAndFiles(targetPath = currentPath, rootFlag = asRoot) {
    if (!serial || !isOnline) return;
    setLoadingFiles(true);
    try {
      const [rStat, recStat, filesRes] = await Promise.all([
        api.getRootStatus(serial),
        api.getScreenRecordStatus(serial),
        api.listFiles(serial, targetPath, rootFlag)
      ]);
      setRootStatus(rStat);
      setRecordStatus(recStat);
      setCurrentPath(filesRes.path);
      setEntries(filesRes.entries || []);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoadingFiles(false);
    }
  }

  useEffect(() => {
    if (isOnline) {
      loadRootAndFiles('/sdcard', asRoot);
    }
  }, [serial, isOnline]);

  function navigateUp() {
    if (currentPath === '/' || !currentPath) return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    const next = parts.length === 0 ? '/' : `/${parts.join('/')}`;
    loadRootAndFiles(next, asRoot);
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !isOnline) return;
    setBusyAction(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await api.pushFile(serial, {
        fileName: file.name,
        base64,
        remoteDir: currentPath,
        asRoot
      });
      onToast(`Pushed ${file.name} to ${currentPath}`);
      loadRootAndFiles(currentPath, asRoot);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusyAction(false);
      e.target.value = '';
    }
  }

  async function handleApkUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !isOnline) return;
    setBusyAction(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await api.installApk(serial, {
        fileName: file.name,
        base64,
        grantPermissions: true
      });
      onToast(`Installed ${file.name}: ${res.result?.output || 'Success'}`);
    } catch (err) {
      onToast(`APK install failed: ${err.message}`, 'error');
    } finally {
      setBusyAction(false);
      e.target.value = '';
    }
  }

  if (!isOnline) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-400">
        Select or connect an online ADB device to use Full Root & File Controls.
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto p-6 space-y-5">
      {/* Header & Root Elevation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-400" />
            Full Root ADB & System Control
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Direct root shell, filesystem push/pull, APK installation, screen recording, and system controls on{' '}
            <span className="font-mono text-cyan-300">{serial}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 ${
              rootStatus?.isRooted
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {rootStatus?.adbRoot
              ? 'ADB Root Active (uid=0)'
              : rootStatus?.suAvailable
              ? 'SU Root Ready (su -c)'
              : 'Standard Shell'}
          </span>

          <button
            onClick={async () => {
              try {
                const res = await api.enableAdbRoot(serial);
                setRootStatus(res);
                onToast(res.output || 'adb root executed');
              } catch (err) {
                onToast(err.message, 'error');
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer"
          >
            Run `adb root`
          </button>
        </div>
      </div>

      {/* Power Controls, Screen Recorder, APK & Clipboard */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* System & Power Toggles */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <Sun className="w-4 h-4 text-amber-300" />
            Root System & Display Controls
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              onClick={() => api.setSystemControl(serial, 'stay_on', true).then(() => onToast('Screen stay-awake ON'))}
              className="py-2 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 cursor-pointer"
            >
              Stay Awake ON
            </button>
            <button
              onClick={() => api.setSystemControl(serial, 'wifi', true).then(() => onToast('Wi-Fi enabled'))}
              className="py-2 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Wifi className="w-3.5 h-3.5 text-cyan-300" />
              Wi-Fi ON
            </button>
            <button
              onClick={() => api.setSystemControl(serial, 'wifi', false).then(() => onToast('Wi-Fi disabled'))}
              className="py-2 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 cursor-pointer"
            >
              Wi-Fi OFF
            </button>
            <button
              onClick={() => api.setSystemControl(serial, 'reboot', '').then(() => onToast('Device rebooting...'))}
              className="py-2 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Reboot
            </button>
          </div>

          <div className="flex gap-1.5 pt-1">
            <input
              type="text"
              value={wmSizeInput}
              onChange={(e) => setWmSizeInput(e.target.value)}
              placeholder="Resolution e.g. 1080x1920 or reset"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs font-mono text-white"
            />
            <button
              onClick={() =>
                api
                  .setSystemControl(serial, 'wm_size', wmSizeInput.trim() || 'reset')
                  .then(() => onToast('Updated wm size'))
              }
              className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>

        {/* Screen Recorder & APK Installer */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <Video className="w-4 h-4 text-rose-400" />
            Device Screen Recorder & APK
          </div>
          <div className="flex items-center gap-2">
            {recordStatus.recording ? (
              <button
                onClick={async () => {
                  const res = await api.stopScreenRecord(serial);
                  setRecordStatus({ recording: false, remotePath: '' });
                  if (res.remotePath) setLastRecordedPath(res.remotePath);
                  onToast('Recording saved to device');
                  loadRootAndFiles(currentPath, asRoot);
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer animate-pulse"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Recording
              </button>
            ) : (
              <button
                onClick={async () => {
                  const res = await api.startScreenRecord(serial);
                  setRecordStatus(res);
                  onToast('Screen recording started (up to 3 min)');
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/[0.1] text-slate-100 text-xs font-medium cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-rose-400" />
                Record MP4
              </button>
            )}

            {lastRecordedPath && !recordStatus.recording && (
              <a
                href={api.downloadFileUrl(serial, lastRecordedPath, asRoot)}
                className="flex items-center gap-1 py-2 px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Pull MP4
              </a>
            )}
          </div>

          <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-dashed border-white/[0.15] hover:border-indigo-400/50 bg-white/[0.02] text-xs text-slate-200 cursor-pointer">
            <PackagePlus className="w-4 h-4 text-indigo-400" />
            <span>{busyAction ? 'Installing...' : 'Install .APK onto Device (-r -g)'}</span>
            <input type="file" accept=".apk" onChange={handleApkUpload} className="hidden" />
          </label>
        </div>

        {/* Clipboard Injection */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-cyan-400" />
            Clipboard & Long Prompt Injector
          </div>
          <textarea
            rows={3}
            value={clipText}
            onChange={(e) => setClipText(e.target.value)}
            placeholder="Paste multi-line text or prompt to send to device clipboard..."
            className="w-full px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500"
          />
          <div className="flex gap-2">
            <button
              disabled={!clipText}
              onClick={() => api.setClipboard(serial, clipText, false).then(() => onToast('Copied to device clipboard'))}
              className="flex-1 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              Set Clipboard
            </button>
            <button
              disabled={!clipText}
              onClick={() => api.setClipboard(serial, clipText, true).then(() => onToast('Pasted into focused app'))}
              className="flex-1 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Copy & Paste
            </button>
          </div>
        </div>
      </div>

      {/* Root File Explorer */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={navigateUp}
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 cursor-pointer"
              title="Parent directory"
            >
              <CornerLeftUp className="w-3.5 h-3.5" />
            </button>
            <input
              type="text"
              value={currentPath}
              onChange={(e) => setCurrentPath(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadRootAndFiles(currentPath, asRoot)}
              className="w-72 px-3 py-1.5 rounded-xl bg-black/45 border border-white/[0.1] text-xs font-mono text-cyan-200"
            />
            <button
              onClick={() => loadRootAndFiles(currentPath, asRoot)}
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
            </button>

            {['/sdcard', '/sdcard/Movies', '/sdcard/Download', '/data/local/tmp', '/'].map((quick) => (
              <button
                key={quick}
                onClick={() => loadRootAndFiles(quick, asRoot)}
                className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] font-mono text-slate-300 cursor-pointer"
              >
                {quick}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-emerald-300 cursor-pointer">
              <input
                type="checkbox"
                checked={asRoot}
                onChange={(e) => {
                  setAsRoot(e.target.checked);
                  loadRootAndFiles(currentPath, e.target.checked);
                }}
                className="rounded accent-emerald-500"
              />
              Browse as Root
            </label>

            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Push File
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.05] text-xs">
          {entries.length === 0 ? (
            <div className="py-6 text-center text-slate-500">Directory is empty or requires root access.</div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.path}
                className="py-2 px-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] rounded-lg"
              >
                <div
                  onClick={() => entry.type === 'dir' && loadRootAndFiles(entry.path, asRoot)}
                  className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                    entry.type === 'dir' ? 'cursor-pointer text-cyan-200 font-medium' : 'text-slate-200'
                  }`}
                >
                  {entry.type === 'dir' ? (
                    <Folder className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <File className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate font-mono">{entry.name}</span>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-[11px] font-mono text-slate-400">
                  <span>{entry.permissions}</span>
                  <span className="w-16 text-right">
                    {entry.type === 'dir' ? 'DIR' : `${(entry.size / 1024).toFixed(1)} KB`}
                  </span>
                  {entry.type === 'file' && (
                    <a
                      href={api.downloadFileUrl(serial, entry.path, asRoot)}
                      className="p-1 rounded bg-white/[0.06] hover:bg-cyan-500/20 text-cyan-300"
                      title="Download / Pull to PC"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    onClick={async () => {
                      await api.deleteFile(serial, entry.path, asRoot);
                      onToast(`Deleted ${entry.name}`);
                      loadRootAndFiles(currentPath, asRoot);
                    }}
                    title="Delete"
                    className="p-1 rounded bg-white/[0.04] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
