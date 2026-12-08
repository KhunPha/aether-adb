import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sliders,
  ScanSearch,
  ScrollText,
  Radio,
  CircleDot,
  ArrowRight,
  Repeat,
  Crosshair
} from 'lucide-react';
import { api } from './lib/api.js';
import Sidebar from './components/Sidebar.jsx';
import PhoneStage from './components/PhoneStage.jsx';
import ControlsPanel from './components/ControlsPanel.jsx';
import InspectorPanel from './components/InspectorPanel.jsx';
import AutomationStudio from './components/AutomationStudio.jsx';
import FleetView from './components/FleetView.jsx';
import AppsView from './components/AppsView.jsx';
import TerminalView from './components/TerminalView.jsx';
import FlowStoryView from './components/FlowStoryView.jsx';
import RootControlView from './components/RootControlView.jsx';
import SocialPublisherView from './components/SocialPublisherView.jsx';
import GoogleAiView from './components/GoogleAiView.jsx';
import { DeviceConnectModal, SettingsModal } from './components/Modals.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('studio');
  const [rightTab, setRightTab] = useState('controls');

  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [devices, setDevices] = useState([]);
  const [mumuInstances, setMumuInstances] = useState([]);
  const [apps, setApps] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [draftWorkflow, setDraftWorkflow] = useState(null);
  const [runs, setRuns] = useState({ active: [], history: [] });
  const [logs, setLogs] = useState([]);
  const [autoScrollStatus, setAutoScrollStatus] = useState({ active: [], runningCount: 0 });
  const [storyboards, setStoryboards] = useState([]);
  const [activeStoryboard, setActiveStoryboard] = useState(null);
  const [flowStatus, setFlowStatus] = useState({ active: null });
  const [flowCalibration, setFlowCalibration] = useState({
    promptBoxPct: { xPct: 50, yPct: 78 },
    generateBtnPct: { xPct: 88, yPct: 85 }
  });
  const [calibratingTarget, setCalibratingTarget] = useState(null);
  const [publishJobs, setPublishJobs] = useState({ active: [], history: [] });
  const [videoJob, setVideoJob] = useState({ active: null });
  const [googleAiStatus, setGoogleAiStatus] = useState(null);

  const [activeSerial, setActiveSerial] = useState('');
  const [selectedSerials, setSelectedSerials] = useState([]);
  const [scaleBroadcast, setScaleBroadcast] = useState(false);

  const [fps, setFps] = useState(10);
  const [framesBySerial, setFramesBySerial] = useState({});
  const frameSizesRef = useRef({});
  const frameHandlersRef = useRef(new Set());
  const subscribeFrames = useCallback((fn) => {
    frameHandlersRef.current.add(fn);
    return () => frameHandlersRef.current.delete(fn);
  }, []);
  const emitFrameToHandlers = useCallback((frame) => {
    if (!frame?.serial) return;
    frameSizesRef.current[frame.serial] = { width: frame.width, height: frame.height };
    for (const fn of frameHandlersRef.current) {
      fn(frame);
    }
  }, []);
  const [uiData, setUiData] = useState(null);
  const [loadingUi, setLoadingUi] = useState(false);
  const [uiError, setUiError] = useState('');
  const [selectedNode, setSelectedNode] = useState(null);
  const [interactionMode, setInteractionMode] = useState('interact');
  const [showOverlay, setShowOverlay] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordedStepsCount, setRecordedStepsCount] = useState(0);

  const [refreshing, setRefreshing] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const wsRef = useRef(null);

  const showToast = useCallback((message, tone = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  // Load initial REST state
  useEffect(() => {
    Promise.all([
      api.health().then(setHealth).catch(() => {}),
      api.getSettings().then((r) => {
        setSettings(r.settings);
        if (r.settings?.defaultFps !== undefined) setFps(r.settings.defaultFps);
      }).catch(() => {}),
      api.getDevices().then((r) => {
        setDevices(r.devices || []);
        setMumuInstances(r.mumuInstances || []);
      }).catch(() => {}),
      api.getApps().then((r) => setApps(r.apps || [])).catch(() => {}),
      api.getWorkflows().then((r) => setWorkflows(r.workflows || [])).catch(() => {}),
      api.getRuns().then(setRuns).catch(() => {}),
      api.getLogs().then((r) => setLogs(r.logs || [])).catch(() => {}),
      api.getAutoScroll().then(setAutoScrollStatus).catch(() => {}),
      api.getStoryboards().then((r) => setStoryboards(r.storyboards || [])).catch(() => {}),
      api.getFlowStatus().then(setFlowStatus).catch(() => {}),
      api.getPublishJobs().then(setPublishJobs).catch(() => {}),
      api.getVideoJob().then(setVideoJob).catch(() => {}),
      api.getGoogleAiStatus().then(setGoogleAiStatus).catch(() => {})
    ]);
  }, []);

  // Keep activeSerial & selectedSerials synchronized with online devices
  useEffect(() => {
    const online = devices.filter((d) => d.state === 'device');
    if (online.length > 0 && !online.some((d) => d.serial === activeSerial)) {
      setActiveSerial(online[0].serial);
    } else if (devices.length > 0 && !activeSerial) {
      setActiveSerial(devices[0].serial);
    }
    setSelectedSerials((prev) => {
      const valid = prev.filter((s) => online.some((d) => d.serial === s));
      if (valid.length === 0 && online.length > 0) return [online[0].serial];
      return valid;
    });
  }, [devices, activeSerial]);

  // WebSocket connection + auto-reconnect
  useEffect(() => {
    let closedByCleanup = false;
    let retryTimer = null;

    function connectWs() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          const buf = event.data;
          if (buf.byteLength < 14) return;
          const view = new DataView(buf);
          // Check magic 'AF01'
          if (
            view.getUint8(0) !== 0x41 ||
            view.getUint8(1) !== 0x46 ||
            view.getUint8(2) !== 0x30 ||
            view.getUint8(3) !== 0x31
          ) {
            return;
          }
          const fmtByte = view.getUint8(4);
          const width = view.getUint32(5, true);
          const height = view.getUint32(9, true);
          const serialLen = view.getUint8(13);
          if (buf.byteLength < 14 + serialLen) return;
          const serialBytes = new Uint8Array(buf, 14, serialLen);
          const serial = new TextDecoder().decode(serialBytes);
          const payload = new Uint8Array(buf, 14 + serialLen);
          emitFrameToHandlers({
            serial,
            format: fmtByte === 2 ? 'rgba' : 'png',
            width,
            height,
            payload
          });
          return;
        }
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init') {
            if (msg.devices) setDevices(msg.devices);
            if (msg.mumuInstances) setMumuInstances(msg.mumuInstances);
            if (msg.logs) setLogs(msg.logs);
            if (msg.runs) setRuns(msg.runs);
            if (msg.autoScroll) setAutoScrollStatus(msg.autoScroll);
            if (msg.flowStatus) setFlowStatus(msg.flowStatus);
            if (msg.publishJobs) setPublishJobs(msg.publishJobs);
            if (msg.videoJob) setVideoJob(msg.videoJob);
            if (msg.googleAi) setGoogleAiStatus(msg.googleAi);
          } else if (msg.type === 'devices') {
            setDevices(msg.devices || []);
            setMumuInstances(msg.mumuInstances || []);
          } else if (msg.type === 'log' && msg.entry) {
            setLogs((prev) => [...prev.slice(-250), msg.entry]);
          } else if (msg.type === 'frame') {
            emitFrameToHandlers({
              serial: msg.serial,
              format: 'dataUrl',
              width: msg.width,
              height: msg.height,
              dataUrl: msg.dataUrl
            });
          } else if (msg.type === 'workflow') {
            api.getRuns().then(setRuns).catch(() => {});
          } else if (msg.type === 'autoscroll') {
            setAutoScrollStatus({ active: msg.active || [], runningCount: msg.runningCount || 0 });
          } else if (msg.type === 'flow') {
            setFlowStatus({ active: msg.active || null });
            api.getStoryboards().then((r) => {
              const list = r.storyboards || [];
              setStoryboards(list);
              setActiveStoryboard((prev) => (prev ? list.find((s) => s.id === prev.id) || prev : null));
            }).catch(() => {});
          } else if (msg.type === 'publish') {
            api.getPublishJobs().then(setPublishJobs).catch(() => {});
          } else if (msg.type === 'video_gen') {
            setVideoJob({ active: msg.active || null });
          } else if (msg.type === 'google_ai') {
            setGoogleAiStatus(msg);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup) {
          retryTimer = setTimeout(connectWs, 1500);
        }
      };
    }

    connectWs();
    return () => {
      closedByCleanup = true;
      if (retryTimer) clearTimeout(retryTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, []);

  const activeDevice = useMemo(
    () => devices.find((d) => d.serial === activeSerial) || null,
    [devices, activeSerial]
  );

  const isActiveOnline = activeDevice?.state === 'device';

  // Manage live screen subscription
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return;
    if (activeTab === 'studio' && isActiveOnline && fps > 0) {
      ws.send(JSON.stringify({ type: 'subscribe_screen', serial: activeSerial, fps }));
    } else {
      ws.send(JSON.stringify({ type: 'unsubscribe_screen' }));
    }
  }, [activeTab, activeSerial, isActiveOnline, fps]);

  // Also grab initial frame when activeSerial becomes online
  useEffect(() => {
    if (!isActiveOnline || !activeSerial) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === 1 && fps > 0 && activeTab === 'studio') {
      ws.send(JSON.stringify({ type: 'subscribe_screen', serial: activeSerial, fps }));
    }
    api
      .getScreenshotJson(activeSerial)
      .then((frame) => {
        setFramesBySerial((prev) => ({ ...prev, [activeSerial]: frame }));
        emitFrameToHandlers({ ...frame, serial: activeSerial, format: 'dataUrl' });
      })
      .catch(() => {});
  }, [activeSerial, isActiveOnline]);

  // Reset UI inspector when switching active device
  useEffect(() => {
    setUiData(null);
    setSelectedNode(null);
    setUiError('');
  }, [activeSerial]);

  const appendRecordedStep = useCallback(
    (step) => {
      if (!recording) return;
      const newStep = {
        id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        ...step
      };
      setDraftWorkflow((prev) => {
        const base = prev || {
          id: `wf-${Date.now()}`,
          name: 'Recorded Automation Flow',
          description: 'Recorded live from Device Studio',
          repeatCount: 1,
          staggerMs: 300,
          steps: []
        };
        return { ...base, steps: [...(base.steps || []), newStep] };
      });
      setRecordedStepsCount((c) => c + 1);
    },
    [recording]
  );

  const captureAfterAction = useCallback(() => {
    if (!activeSerial || !isActiveOnline) return;
    if (settings?.autoRefreshAfterAction === false) return;
    setTimeout(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'capture_once', serial: activeSerial }));
      } else {
        api
          .getScreenshotJson(activeSerial)
          .then((f) => setFramesBySerial((p) => ({ ...p, [activeSerial]: f })))
          .catch(() => {});
      }
    }, 260);
  }, [activeSerial, isActiveOnline, settings]);

  async function handleRefreshDevices() {
    setRefreshing(true);
    try {
      const res = await api.refreshDevices();
      setDevices(res.devices || []);
      setMumuInstances(res.mumuInstances || []);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDumpUi() {
    if (!activeSerial || !isActiveOnline) return;
    setLoadingUi(true);
    setUiError('');
    try {
      const data = await api.dumpUi(activeSerial);
      setUiData(data);
      setRightTab('inspector');
    } catch (err) {
      setUiError(err.message);
      showToast(`UI Dump failed: ${err.message}`, 'error');
    } finally {
      setLoadingUi(false);
    }
  }

  function getBroadcastTargets() {
    if (scaleBroadcast && selectedSerials.length > 0) return selectedSerials;
    return activeSerial ? [activeSerial] : [];
  }

  async function handleTapDevice(x, y) {
    if (!activeSerial) return;
    const frame = frameSizesRef.current[activeSerial] || framesBySerial[activeSerial];
    const w = frame?.width || activeDevice?.resolution?.width || 1080;
    const h = frame?.height || activeDevice?.resolution?.height || 1920;
    const xPct = Number(((x / w) * 100).toFixed(1));
    const yPct = Number(((y / h) * 100).toFixed(1));

    try {
      if (scaleBroadcast && selectedSerials.length > 1) {
        await api.batchAction(selectedSerials, 'tap_pct', { xPct, yPct });
      } else {
        await api.tap(activeSerial, x, y);
      }
      appendRecordedStep({
        type: 'tap_coords',
        label: `Tap (${xPct}%, ${yPct}%)`,
        mode: 'percent',
        xPct,
        yPct
      });
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleLongPressDevice(x, y, durationMs = 700) {
    if (!activeSerial) return;
    try {
      await api.longPress(activeSerial, x, y, durationMs);
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleSwipeDevice(x1, y1, x2, y2, durationMs = 350) {
    if (!activeSerial) return;
    const frame = frameSizesRef.current[activeSerial] || framesBySerial[activeSerial];
    const w = frame?.width || activeDevice?.resolution?.width || 1080;
    const h = frame?.height || activeDevice?.resolution?.height || 1920;
    try {
      if (scaleBroadcast && selectedSerials.length > 1) {
        await api.batchAction(selectedSerials, 'swipe_pct', {
          x1Pct: (x1 / w) * 100,
          y1Pct: (y1 / h) * 100,
          x2Pct: (x2 / w) * 100,
          y2Pct: (y2 / h) * 100,
          durationMs
        });
      } else {
        await api.swipe(activeSerial, x1, y1, x2, y2, durationMs);
      }
      const dy = y2 - y1;
      const dx = x2 - x1;
      if (Math.abs(dy) >= Math.abs(dx)) {
        appendRecordedStep({
          type: 'scroll',
          label: dy < 0 ? 'Scroll Down' : 'Scroll Up',
          direction: dy < 0 ? 'down' : 'up',
          distancePct: 50,
          durationMs,
          repeat: 1
        });
      }
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleScroll(direction, opts = {}) {
    const targets = getBroadcastTargets();
    if (targets.length === 0) return;
    try {
      if (targets.length > 1) {
        await api.batchAction(targets, 'scroll', { direction, ...opts });
      } else {
        await api.scroll(targets[0], direction, opts);
      }
      appendRecordedStep({
        type: 'scroll',
        label: `Scroll ${direction}`,
        direction,
        distancePct: opts.distancePct ?? 55,
        durationMs: opts.durationMs ?? 380,
        repeat: 1
      });
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleLaunchApp(app) {
    const targets = getBroadcastTargets();
    if (targets.length === 0) return;
    const payload = {
      packageName: app.packageCandidates?.[0] || '',
      fallbackPackages: app.packageCandidates?.slice(1) || [],
      fallbackUrl: app.urlFallback || ''
    };
    try {
      if (app.packageCandidates?.length) {
        showToast(`Opening ${app.name} (auto-installing from Play Store if missing)...`);
      }
      if (targets.length > 1) {
        await api.batchAction(targets, 'launch_app', payload);
        showToast(`Opened ${app.name} on ${targets.length} devices`);
      } else {
        await api.launchApp(targets[0], payload);
        showToast(`Opened ${app.name}`);
      }
      appendRecordedStep({
        type: 'open_app',
        label: `Open ${app.name}`,
        ...payload
      });
      setTimeout(captureAfterAction, 700);
    } catch (err) {
      showToast(`Launch failed: ${err.message}`, 'error');
    }
  }

  async function handleOpenUrl(url) {
    const targets = getBroadcastTargets();
    if (targets.length === 0) return;
    try {
      if (targets.length > 1) {
        await api.batchAction(targets, 'open_url', { url });
      } else {
        await api.openUrl(targets[0], url);
      }
      showToast(`Opened URL`);
      appendRecordedStep({ type: 'open_url', label: `Open ${url}`, url });
      setTimeout(captureAfterAction, 700);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleInputText(text, pressEnter = false) {
    const targets = getBroadcastTargets();
    if (targets.length === 0) return;
    try {
      if (targets.length > 1) {
        await api.batchAction(targets, 'text', { text, pressEnter });
      } else {
        await api.inputText(targets[0], text, pressEnter);
      }
      appendRecordedStep({ type: 'input_text', label: `Type "${text}"`, text, pressEnter });
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleKeyevent(key) {
    const targets = getBroadcastTargets();
    if (targets.length === 0) return;
    try {
      if (targets.length > 1) {
        await api.batchAction(targets, 'keyevent', { key });
      } else {
        await api.keyevent(targets[0], key);
      }
      appendRecordedStep({ type: 'keyevent', label: `Key ${key}`, key });
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleTapNode(node) {
    if (!activeSerial || !node) return;
    try {
      await api.tap(activeSerial, node.center.x, node.center.y);
      const label = node.text || node.contentDesc || node.shortId || node.shortClass;
      showToast(`Tapped "${label}"`);
      if (recording) {
        const selector = node.resourceId
          ? { resourceId: node.resourceId, clickableOnly: node.clickable }
          : node.contentDesc
          ? { contentDesc: node.contentDesc, clickableOnly: node.clickable }
          : node.text
          ? { text: node.text, clickableOnly: node.clickable }
          : null;
        if (selector) {
          appendRecordedStep({
            type: 'tap_element',
            label: `Tap "${label}"`,
            selector,
            timeoutMs: 6000
          });
        }
      }
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleTapAndType(node, text) {
    if (!activeSerial || !node) return;
    try {
      await api.tap(activeSerial, node.center.x, node.center.y);
      await new Promise((r) => setTimeout(r, 250));
      await api.inputText(activeSerial, text, true);
      showToast(`Typed into ${node.shortId || node.shortClass}`);
      captureAfterAction();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function handleAddNodeToWorkflow({ node, selector }) {
    const label = node.text || node.contentDesc || node.shortId || node.shortClass;
    const step = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type: 'tap_element',
      label: `Click "${label}"`,
      selector,
      timeoutMs: 6000,
      optional: false
    };
    setDraftWorkflow((prev) => {
      const base = prev || (workflows[0] ? structuredClone(workflows[0]) : {
        id: `wf-${Date.now()}`,
        name: 'Custom Interactive Flow',
        description: '',
        repeatCount: 1,
        staggerMs: 300,
        steps: []
      });
      return { ...base, steps: [...(base.steps || []), step] };
    });
    showToast(`Added "${label}" to Automation workflow`);
  }

  async function handleMuMuAction(action, vmIndex) {
    try {
      let res;
      if (action === 'launch') res = await api.mumuLaunch(vmIndex);
      else if (action === 'shutdown') res = await api.mumuShutdown(vmIndex);
      else if (action === 'restart') res = await api.mumuRestart(vmIndex);
      else if (action === 'connect') res = await api.mumuConnect(vmIndex);
      if (res?.devices) setDevices(res.devices);
      if (res?.mumuInstances) setMumuInstances(res.mumuInstances);
      showToast(`MuMu #${vmIndex}: ${action} triggered`);
    } catch (err) {
      showToast(`MuMu error: ${err.message}`, 'error');
    }
  }

  function toggleScaleSerial(serial) {
    setSelectedSerials((prev) =>
      prev.includes(serial) ? prev.filter((s) => s !== serial) : [...prev, serial]
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#07090f] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        devices={devices}
        mumuInstances={mumuInstances}
        activeSerial={activeSerial}
        onSelectActive={(serial) => {
          setActiveSerial(serial);
        }}
        selectedSerials={selectedSerials}
        onToggleScaleSerial={toggleScaleSerial}
        onSelectAllOnline={() =>
          setSelectedSerials(devices.filter((d) => d.state === 'device').map((d) => d.serial))
        }
        onClearScaleSelection={() => setSelectedSerials([])}
        onRefreshDevices={handleRefreshDevices}
        refreshing={refreshing}
        onOpenConnect={() => setConnectOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        health={health}
        activeRunsCount={runs.active?.length || 0}
        autoScrollCount={autoScrollStatus.runningCount || 0}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden">
        {/* Recording / Scale / Auto-Scroll / Calibration Status Banner */}
        {(recording ||
          (scaleBroadcast && selectedSerials.length > 1) ||
          autoScrollStatus.runningCount > 0 ||
          calibratingTarget) && (
          <div className="px-4 py-1.5 bg-gradient-to-r from-indigo-950/90 via-slate-900/90 to-cyan-950/90 border-b border-white/[0.08] flex items-center justify-between text-xs z-20">
            <div className="flex items-center gap-4">
              {calibratingTarget && (
                <span className="flex items-center gap-1.5 text-amber-300 font-medium">
                  <Crosshair className="w-3.5 h-3.5 animate-pulse" />
                  Click on the phone screen to save Google Flow{' '}
                  <strong>{calibratingTarget === 'prompt' ? 'Prompt Box' : 'Generate Button'}</strong>
                </span>
              )}
              {recording && (
                <span className="flex items-center gap-1.5 text-rose-300 font-medium">
                  <CircleDot className="w-3.5 h-3.5 animate-pulse" />
                  Recording steps: <strong>{recordedStepsCount}</strong>
                </span>
              )}
              {autoScrollStatus.runningCount > 0 && (
                <span className="flex items-center gap-1.5 text-cyan-300 font-medium">
                  <Repeat className="w-3.5 h-3.5 animate-spin" />
                  Auto-scrolling {autoScrollStatus.runningCount} device(s) ·{' '}
                  {(autoScrollStatus.active || []).reduce((s, j) => s + (j.count || 0), 0)} scrolls
                </span>
              )}
              {scaleBroadcast && selectedSerials.length > 1 && (
                <span className="flex items-center gap-1.5 text-indigo-300 font-medium">
                  <Radio className="w-3.5 h-3.5" />
                  Broadcasting actions to {selectedSerials.length} devices
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {calibratingTarget && (
                <button
                  onClick={() => {
                    setCalibratingTarget(null);
                    setActiveTab('flow');
                  }}
                  className="px-2.5 py-0.5 rounded-lg bg-white/10 text-slate-200 cursor-pointer"
                >
                  Cancel Pick
                </button>
              )}
              {autoScrollStatus.runningCount > 0 && (
                <button
                  onClick={() => api.stopAutoScroll().then(setAutoScrollStatus)}
                  className="px-2.5 py-0.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/35 text-rose-200 cursor-pointer"
                >
                  Stop Auto-Scroll
                </button>
              )}
              {recording && (
                <button
                  onClick={() => {
                    setRecording(false);
                    setActiveTab('automation');
                  }}
                  className="flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-rose-200 cursor-pointer"
                >
                  Finish & Edit Flow
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {activeTab === 'studio' && (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <PhoneStage
              device={activeDevice}
              frame={framesBySerial[activeSerial] || null}
              subscribeFrames={subscribeFrames}
              fps={fps}
              onFpsChange={setFps}
              onRefreshFrame={() => {
                if (!activeSerial) return;
                api
                  .getScreenshotJson(activeSerial)
                  .then((f) => {
                    setFramesBySerial((p) => ({ ...p, [activeSerial]: f }));
                    emitFrameToHandlers({ ...f, serial: activeSerial, format: 'dataUrl' });
                  })
                  .catch((err) => showToast(err.message, 'error'));
              }}
              uiData={uiData}
              loadingUi={loadingUi}
              onDumpUi={handleDumpUi}
              selectedNode={selectedNode}
              onSelectNode={(node) => {
                setSelectedNode(node);
                setRightTab('inspector');
              }}
              interactionMode={interactionMode}
              onModeChange={setInteractionMode}
              showOverlay={showOverlay}
              onToggleOverlay={() => setShowOverlay((v) => !v)}
              onTapDevice={handleTapDevice}
              onLongPressDevice={handleLongPressDevice}
              onSwipeDevice={handleSwipeDevice}
              onScrollDevice={(dir) => handleScroll(dir)}
              onKeyevent={handleKeyevent}
              recording={recording}
              onToggleRecord={() => {
                if (!recording) {
                  setRecordedStepsCount(0);
                  setRecording(true);
                  showToast('Recording started — tap, scroll, or open apps');
                } else {
                  setRecording(false);
                  showToast(`Saved ${recordedStepsCount} recorded steps to draft flow`);
                }
              }}
              mumuInstances={mumuInstances}
              onLaunchMuMu={(vmIndex) => handleMuMuAction('launch', vmIndex)}
              onOpenConnect={() => setConnectOpen(true)}
              calibratingTarget={calibratingTarget}
              onCalibratePick={(target, coords) => {
                setFlowCalibration((prev) => ({
                  ...prev,
                  [target === 'prompt' ? 'promptBoxPct' : 'generateBtnPct']: coords
                }));
                setCalibratingTarget(null);
                setActiveTab('flow');
                showToast(
                  `Saved ${target === 'prompt' ? 'Prompt Box' : 'Generate Button'} at (${coords.xPct}%, ${coords.yPct}%)`
                );
              }}
            />

            {/* Right Studio Control & UI Inspector Dock */}
            <aside className="w-96 shrink-0 h-full border-l border-white/[0.08] bg-[#0a0f1a]/90 flex flex-col">
              <div className="p-2 border-b border-white/[0.07] grid grid-cols-3 gap-1">
                {[
                  { id: 'controls', label: 'Controls', icon: Sliders },
                  { id: 'inspector', label: 'UI Inspector', icon: ScanSearch },
                  { id: 'logs', label: 'Live Logs', icon: ScrollText }
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = rightTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setRightTab(tab.id)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
                {rightTab === 'controls' && (
                  <ControlsPanel
                    apps={apps}
                    isOnline={isActiveOnline}
                    scaleBroadcast={scaleBroadcast}
                    onToggleScaleBroadcast={() => setScaleBroadcast((v) => !v)}
                    targetCount={selectedSerials.length || (isActiveOnline ? 1 : 0)}
                    onLaunchApp={handleLaunchApp}
                    onOpenUrl={handleOpenUrl}
                    onScroll={handleScroll}
                    onInputText={handleInputText}
                    onKeyevent={handleKeyevent}
                    onNotifications={() =>
                      activeSerial && api.expandNotifications(activeSerial).then(captureAfterAction)
                    }
                    onGoToApps={() => setActiveTab('apps')}
                    autoScrollStatus={autoScrollStatus}
                    onStartAutoScroll={async (cfg) => {
                      try {
                        const targets = getBroadcastTargets();
                        const res = await api.startAutoScroll({ serials: targets, ...cfg });
                        setAutoScrollStatus(res);
                        showToast(`Auto-scrolling ${targets.length} device(s)`);
                      } catch (err) {
                        showToast(err.message, 'error');
                      }
                    }}
                    onStopAutoScroll={async () => {
                      const res = await api.stopAutoScroll();
                      setAutoScrollStatus(res);
                      showToast('Auto-scroll stopped');
                    }}
                  />
                )}

                {rightTab === 'inspector' && (
                  <InspectorPanel
                    isOnline={isActiveOnline}
                    uiData={uiData}
                    loadingUi={loadingUi}
                    uiError={uiError}
                    onDumpUi={handleDumpUi}
                    selectedNode={selectedNode}
                    onSelectNode={setSelectedNode}
                    onTapNode={handleTapNode}
                    onLongPressNode={(node) => handleLongPressDevice(node.center.x, node.center.y, 700)}
                    onTapAndType={handleTapAndType}
                    onAddNodeStepToWorkflow={handleAddNodeToWorkflow}
                  />
                )}

                {rightTab === 'logs' && (
                  <div className="space-y-1.5 font-mono text-[11px]">
                    {[...logs].reverse().slice(0, 80).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-cyan-300 truncate">{log.command}</span>
                          <span className={log.ok ? 'text-emerald-400' : 'text-rose-400'}>
                            {log.durationMs}ms
                          </span>
                        </div>
                        {log.output && (
                          <div className="text-slate-400 truncate mt-1">{log.output}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'automation' && (
          <AutomationStudio
            workflows={workflows}
            draftWorkflow={draftWorkflow}
            onSelectDraft={setDraftWorkflow}
            onSaveWorkflow={async (wf) => {
              const res = await api.saveWorkflow(wf);
              setWorkflows(res.workflows);
              showToast(`Saved "${res.workflow.name}"`);
              return res.workflow;
            }}
            onDeleteWorkflow={async (id) => {
              const res = await api.deleteWorkflow(id);
              setWorkflows(res.workflows);
              if (draftWorkflow?.id === id) setDraftWorkflow(res.workflows[0] || null);
              showToast('Workflow deleted');
            }}
            apps={apps}
            devices={devices}
            selectedSerials={selectedSerials}
            onToggleScaleSerial={toggleScaleSerial}
            runs={runs}
            onRunWorkflow={async (wf, deviceSerials) => {
              try {
                await api.runWorkflow({ workflow: wf, deviceSerials });
                api.getRuns().then(setRuns).catch(() => {});
                showToast(`Running "${wf.name}" on ${deviceSerials.length} device(s)`);
              } catch (err) {
                showToast(err.message, 'error');
              }
            }}
            onStopRun={async (runId) => {
              await api.stopRun(runId);
              api.getRuns().then(setRuns).catch(() => {});
            }}
            onStopAllRuns={async () => {
              await api.stopAllRuns();
              api.getRuns().then(setRuns).catch(() => {});
            }}
          />
        )}

        {activeTab === 'google-ai' && (
          <GoogleAiView
            status={googleAiStatus}
            activeDevice={activeDevice}
            onRefresh={() => api.getGoogleAiStatus().then(setGoogleAiStatus).catch((e) => showToast(e.message, 'error'))}
            onSetup={() =>
              api
                .setupGoogleAi()
                .then(setGoogleAiStatus)
                .catch((e) => showToast(e.message, 'error'))
            }
            onRunAction={(action) =>
              api
                .runGoogleAi(action, activeSerial)
                .then(setGoogleAiStatus)
                .catch((e) => showToast(e.message, 'error'))
            }
            onStop={() => api.stopGoogleAi().catch((e) => showToast(e.message, 'error'))}
          />
        )}

        {activeTab === 'fleet' && (
          <FleetView
            devices={devices}
            mumuInstances={mumuInstances}
            selectedSerials={selectedSerials}
            onToggleScaleSerial={toggleScaleSerial}
            onSelectAllOnline={() =>
              setSelectedSerials(devices.filter((d) => d.state === 'device').map((d) => d.serial))
            }
            onFocusDeviceInStudio={(serial) => {
              setActiveSerial(serial);
              setActiveTab('studio');
            }}
            onBatchAction={(serials, action, payload) => api.batchAction(serials, action, payload)}
            apps={apps}
            onMuMuAction={handleMuMuAction}
            onOpenConnect={() => setConnectOpen(true)}
          />
        )}

        {activeTab === 'apps' && (
          <AppsView
            apps={apps}
            activeDevice={activeDevice}
            onLaunchApp={handleLaunchApp}
            onInstallPlayStore={async (pkg) => {
              try {
                const targets = getBroadcastTargets();
                showToast(`Installing ${pkg} from Google Play Store...`);
                if (targets.length > 1) {
                  await api.batchAction(targets, 'playstore_install', { packageName: pkg });
                  showToast(`Installed ${pkg} across ${targets.length} devices`);
                } else {
                  await api.installFromPlayStore(targets[0], pkg);
                  showToast(`Installed ${pkg} from Play Store!`);
                }
              } catch (err) {
                showToast(`Play Store install failed: ${err.message}`, 'error');
              }
            }}
            onSaveApp={async (appPayload) => {
              const res = await api.saveApp(appPayload);
              setApps(res.apps);
              showToast(`Saved app "${res.app.name}"`);
            }}
            onDeleteApp={async (id) => {
              const res = await api.deleteApp(id);
              setApps(res.apps);
              showToast('Removed app shortcut');
            }}
            onLoadPackages={(thirdParty) => api.listPackages(activeSerial, thirdParty)}
            onForceStop={async (pkg) => {
              await api.forceStop(activeSerial, pkg);
              showToast(`Stopped ${pkg}`);
            }}
          />
        )}

        {activeTab === 'flow' && (
          <FlowStoryView
            activeDevice={activeDevice}
            storyboards={storyboards}
            activeStoryboard={activeStoryboard}
            onSelectStoryboard={setActiveStoryboard}
            onFetchStoryLink={(url) => api.fetchStoryLink(url)}
            onGenerateStoryboard={async (payload) => {
              const res = await api.generateStoryboard(payload);
              setStoryboards((prev) => [
                res.storyboard,
                ...prev.filter((s) => s.id !== res.storyboard.id)
              ]);
              showToast(
                `Generated ${res.storyboard.totalParts}-part (${res.storyboard.totalDurationFormatted}) storyboard`
              );
              return res.storyboard;
            }}
            onGenerateFromIdea={async (payload) => {
              const res = await api.generateStoryboardFromIdea(payload);
              setStoryboards((prev) => [
                res.storyboard,
                ...prev.filter((s) => s.id !== res.storyboard.id)
              ]);
              setActiveStoryboard(res.storyboard);
              showToast(
                `Created full ${res.storyboard.totalParts}-part story "${res.storyboard.title}" from your movie idea!`
              );
              return res.storyboard;
            }}
            onImportStoryboardFile={async (payload) => {
              const res = await api.importStoryboardFile(payload);
              setStoryboards((prev) => [
                res.storyboard,
                ...prev.filter((s) => s.id !== res.storyboard.id)
              ]);
              setActiveStoryboard(res.storyboard);
              showToast(
                `Imported ${res.storyboard.totalParts}-part storyboard from ${res.storyboard.importedFromFile || 'file'}`
              );
              return res.storyboard;
            }}
            onRenderStoryboardVideo={async (payload) => {
              const res = await api.renderStoryboardVideo(payload);
              api.getVideoJob().then(setVideoJob).catch(() => {});
              showToast('Started rendering Full Animated Video + TikTok Short (Andrew Voice)');
              return res;
            }}
            onCombineFlowClips={async (payload) => {
              const res = await api.combineFlowClips(payload);
              api.getVideoJob().then(setVideoJob).catch(() => {});
              showToast(`Pulled ${res.pulledCount} Google Flow clip(s) — combining with Andrew voice!`);
              return res;
            }}
            onSaveStoryboard={async (sb) => {
              const res = await api.saveStoryboard(sb);
              setStoryboards(res.storyboards);
              setActiveStoryboard(res.storyboard);
              showToast('Storyboard saved');
            }}
            onDeleteStoryboard={async (id) => {
              const res = await api.deleteStoryboard(id);
              setStoryboards(res.storyboards);
              if (activeStoryboard?.id === id) setActiveStoryboard(res.storyboards[0] || null);
              showToast('Storyboard deleted');
            }}
            onOpenGoogleFlow={async (opts) => {
              try {
                await api.openGoogleFlow(activeSerial, opts);
                showToast(`Opened Google Flow app on ${activeSerial}`);
              } catch (err) {
                showToast(err.message, 'error');
              }
            }}
            onWriteScenePrompt={async (scene, opts) => {
              try {
                await api.writeFlowScene({
                  serial: activeSerial,
                  promptText: scene.googleFlowPrompt,
                  ...opts
                });
                showToast(`Wrote Part ${scene.partNumber} prompt to device`);
              } catch (err) {
                showToast(err.message, 'error');
              }
            }}
            onRunFlowStoryboard={async (payload) => {
              try {
                const res = await api.runFlowStoryboard({ serial: activeSerial, ...payload });
                setFlowStatus(res);
                showToast('Started Google Flow 3D Animation pipeline');
              } catch (err) {
                showToast(err.message, 'error');
              }
            }}
            onStopFlowRun={async () => {
              const res = await api.stopFlowRun();
              setFlowStatus(res);
              showToast('Stopped Google Flow run');
            }}
            flowStatus={flowStatus}
            videoJob={videoJob}
            onStopVideoJob={async () => {
              const res = await api.stopVideoJob();
              setVideoJob(res);
            }}
            flowUrl={settings?.googleFlowUrl || 'https://flow.google'}
            calibration={flowCalibration}
            onStartCalibrate={(target) => {
              setCalibratingTarget(target);
              setActiveTab('studio');
              showToast(
                `Click on the phone screen to calibrate ${
                  target === 'prompt' ? 'Prompt Box' : 'Generate Button'
                }`
              );
            }}
          />
        )}

        {activeTab === 'publish' && (
          <SocialPublisherView
            devices={devices}
            selectedSerials={selectedSerials}
            onToggleScaleSerial={toggleScaleSerial}
            storyboards={storyboards}
            activeStoryboard={activeStoryboard}
            onStoryboardCreated={(sb) => {
              setStoryboards((prev) => [sb, ...prev.filter((s) => s.id !== sb.id)]);
              setActiveStoryboard(sb);
            }}
            publishJobs={publishJobs}
            flowStatus={flowStatus}
            videoJob={videoJob}
            onRefreshFlowStatus={() => api.getFlowStatus().then(setFlowStatus).catch(() => {})}
            onRefreshVideoJob={() => api.getVideoJob().then(setVideoJob).catch(() => {})}
            onRefreshPublishJobs={() => api.getPublishJobs().then(setPublishJobs).catch(() => {})}
            onToast={showToast}
          />
        )}

        {activeTab === 'root' && (
          <RootControlView activeDevice={activeDevice} onToast={showToast} />
        )}

        {activeTab === 'terminal' && (
          <TerminalView
            activeDevice={activeDevice}
            logs={logs}
            onRunShell={(cmd, asRoot) => api.shell(activeSerial, cmd, asRoot)}
            onClearLocalShell={() => setLogs([])}
          />
        )}

        {/* Toast Pill */}
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-md transition-all ${
              toast.tone === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                : 'bg-slate-900/95 border-indigo-400/35 text-slate-100'
            }`}
          >
            {toast.message}
          </div>
        )}
      </main>

      <DeviceConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        onConnectTcp={async (hostPort) => {
          const res = await api.connectDevice(hostPort);
          if (res.devices) setDevices(res.devices);
          return res;
        }}
        onScanAll={async () => {
          const res = await api.scanDevices();
          if (res.devices) setDevices(res.devices);
          if (res.mumuInstances) setMumuInstances(res.mumuInstances);
          return res;
        }}
        onRestartAdb={async () => {
          const res = await api.restartAdb();
          if (res.devices) setDevices(res.devices);
          if (res.mumuInstances) setMumuInstances(res.mumuInstances);
          return res;
        }}
        onPairTcp={(hostPort, code) => api.pairDevice(hostPort, code)}
        mumuInstances={mumuInstances}
        onMuMuAction={handleMuMuAction}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        health={health}
        onSave={async (next) => {
          const res = await api.saveSettings(next);
          setSettings(res.settings);
          const h = await api.health();
          setHealth(h);
          showToast('Settings saved');
        }}
      />
    </div>
  );
}
