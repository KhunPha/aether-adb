import React, { useEffect, useRef, useState } from 'react';
import {
  MousePointerClick,
  Crosshair,
  Eye,
  EyeOff,
  RefreshCw,
  ArrowLeft,
  Home,
  Square,
  ArrowUp,
  ArrowDown,
  CircleDot,
  PlugZap,
  Play,
  ScanSearch
} from 'lucide-react';

function pickNodeAtDevicePoint(flatNodes, devX, devY) {
  const candidates = (flatNodes || []).filter((n) => {
    const [x1, y1, x2, y2] = n.bounds || [0, 0, 0, 0];
    return n.rect?.width > 0 && n.rect?.height > 0 && devX >= x1 && devX <= x2 && devY >= y1 && devY <= y2;
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const areaA = a.rect.width * a.rect.height;
    const areaB = b.rect.width * b.rect.height;
    if (areaA !== areaB) return areaA - areaB;
    if (a.clickable !== b.clickable) return a.clickable ? -1 : 1;
    return b.depth - a.depth;
  });
  return candidates[0];
}

export default function PhoneStage({
  device,
  frame,
  subscribeFrames,
  fps,
  onFpsChange,
  onRefreshFrame,
  uiData,
  loadingUi,
  onDumpUi,
  selectedNode,
  onSelectNode,
  interactionMode,
  onModeChange,
  showOverlay,
  onToggleOverlay,
  onTapDevice,
  onLongPressDevice,
  onSwipeDevice,
  onScrollDevice,
  onKeyevent,
  recording,
  onToggleRecord,
  mumuInstances,
  onLaunchMuMu,
  onOpenConnect,
  calibratingTarget = null,
  onCalibratePick
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const prevBlobUrlRef = useRef(null);
  const pointerRef = useRef(null);
  const frameCounterRef = useRef({ count: 0, lastAt: Date.now() });
  const [ripples, setRipples] = useState([]);
  const [dragTrail, setDragTrail] = useState(null);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [launchingVm, setLaunchingVm] = useState(false);
  const [liveDims, setLiveDims] = useState(null);
  const [renderMode, setRenderMode] = useState('none'); // 'none' | 'canvas' | 'img'
  const [liveFps, setLiveFps] = useState(0);

  const imgWidth = liveDims?.width || frame?.width || device?.resolution?.width || 1080;
  const imgHeight = liveDims?.height || frame?.height || device?.resolution?.height || 1920;
  const isOnline = device && device.state === 'device';

  useEffect(() => {
    setLiveDims(null);
    setRenderMode('none');
    setLiveFps(0);
    frameCounterRef.current = { count: 0, lastAt: Date.now() };
  }, [device?.serial]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = (now - frameCounterRef.current.lastAt) / 1000;
      if (dt > 0) {
        const measured = frameCounterRef.current.count / dt;
        setLiveFps(measured > 0.1 ? Number(measured.toFixed(1)) : 0);
      }
      frameCounterRef.current = { count: 0, lastAt: now };
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!subscribeFrames || !device?.serial) return;
    return subscribeFrames((incoming) => {
      if (incoming.serial !== device.serial) return;
      frameCounterRef.current.count += 1;

      setLiveDims((prev) =>
        prev && prev.width === incoming.width && prev.height === incoming.height
          ? prev
          : { width: incoming.width, height: incoming.height }
      );

      if (incoming.format === 'rgba' && incoming.payload) {
        setRenderMode((m) => (m === 'canvas' ? m : 'canvas'));
        requestAnimationFrame(() => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          if (canvas.width !== incoming.width || canvas.height !== incoming.height) {
            canvas.width = incoming.width;
            canvas.height = incoming.height;
          }
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const clamped = new Uint8ClampedArray(
            incoming.payload.buffer,
            incoming.payload.byteOffset,
            incoming.payload.byteLength
          );
          if (clamped.length === incoming.width * incoming.height * 4) {
            ctx.putImageData(new ImageData(clamped, incoming.width, incoming.height), 0, 0);
          }
        });
      } else if (incoming.format === 'png' && incoming.payload) {
        setRenderMode((m) => (m === 'img' ? m : 'img'));
        const blob = new Blob([incoming.payload], { type: 'image/png' });
        const url = URL.createObjectURL(blob);
        if (prevBlobUrlRef.current) {
          URL.revokeObjectURL(prevBlobUrlRef.current);
        }
        prevBlobUrlRef.current = url;
        if (imgRef.current) {
          imgRef.current.src = url;
        }
      } else if (incoming.dataUrl) {
        setRenderMode((m) => (m === 'img' ? m : 'img'));
        if (imgRef.current) {
          imgRef.current.src = incoming.dataUrl;
        }
      }
    });
  }, [subscribeFrames, device?.serial]);

  useEffect(() => {
    return () => {
      if (prevBlobUrlRef.current) {
        URL.revokeObjectURL(prevBlobUrlRef.current);
        prevBlobUrlRef.current = null;
      }
    };
  }, []);

  function clientToDeviceCoords(clientX, clientY) {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0, pctX: 0, pctY: 0 };
    const rect = el.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return {
      x: Math.round(normX * imgWidth),
      y: Math.round(normY * imgHeight),
      pctX: normX * 100,
      pctY: normY * 100
    };
  }

  function addRipple(pctX, pctY, color = 'cyan') {
    const id = `${Date.now()}-${Math.random()}`;
    setRipples((prev) => [...prev.slice(-5), { id, pctX, pctY, color }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 600);
  }

  function handlePointerDown(e) {
    if (!isOnline || e.button !== 0) return;
    const coords = clientToDeviceCoords(e.clientX, e.clientY);
    pointerRef.current = {
      start: coords,
      startedAt: Date.now()
    };
    if (interactionMode === 'interact') {
      setDragTrail({
        x1Pct: coords.pctX,
        y1Pct: coords.pctY,
        x2Pct: coords.pctX,
        y2Pct: coords.pctY
      });
    }
  }

  function handlePointerMove(e) {
    const coords = clientToDeviceCoords(e.clientX, e.clientY);
    if (uiData?.flatNodes?.length && (showOverlay || interactionMode === 'inspect')) {
      const hit = pickNodeAtDevicePoint(uiData.flatNodes, coords.x, coords.y);
      setHoveredNode(hit);
    } else if (hoveredNode) {
      setHoveredNode(null);
    }

    if (pointerRef.current && interactionMode === 'interact') {
      setDragTrail({
        x1Pct: pointerRef.current.start.pctX,
        y1Pct: pointerRef.current.start.pctY,
        x2Pct: coords.pctX,
        y2Pct: coords.pctY
      });
    }
  }

  function handlePointerUp(e) {
    if (!pointerRef.current) return;
    const { start, startedAt } = pointerRef.current;
    pointerRef.current = null;
    setDragTrail(null);

    const end = clientToDeviceCoords(e.clientX, e.clientY);
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const elapsed = Date.now() - startedAt;

    if (calibratingTarget && onCalibratePick) {
      onCalibratePick(calibratingTarget, {
        xPct: Number(end.pctX.toFixed(1)),
        yPct: Number(end.pctY.toFixed(1))
      });
      addRipple(end.pctX, end.pctY, 'amber');
      return;
    }

    if (interactionMode === 'inspect') {
      if (uiData?.flatNodes?.length) {
        const hit = pickNodeAtDevicePoint(uiData.flatNodes, end.x, end.y);
        if (hit) {
          onSelectNode(hit);
          addRipple(end.pctX, end.pctY, 'indigo');
        }
      }
      return;
    }

    if (dist > 26) {
      onSwipeDevice(start.x, start.y, end.x, end.y, Math.max(180, Math.min(700, elapsed)));
      addRipple(end.pctX, end.pctY, 'indigo');
    } else if (elapsed > 550) {
      onLongPressDevice(start.x, start.y, elapsed);
      addRipple(start.pctX, start.pctY, 'amber');
    } else {
      onTapDevice(start.x, start.y);
      addRipple(start.pctX, start.pctY, 'cyan');
    }
  }

  function handleMouseLeave() {
    setHoveredNode(null);
    if (pointerRef.current) {
      pointerRef.current = null;
      setDragTrail(null);
    }
  }

  const idleMuMu = (mumuInstances || []).find((m) => !m.isAndroidStarted);

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col items-center justify-between py-3 px-4 relative overflow-hidden">
      {/* Ambient radial lighting */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-indigo-600/10 blur-[120px]" />
        <div className="absolute top-1/3 left-1/3 w-[320px] h-[320px] rounded-full bg-cyan-500/8 blur-[100px]" />
      </div>

      {/* Top Floating Toolbar */}
      <div className="relative z-10 w-full max-w-3xl glass-panel rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xl">
        <div className="flex items-center gap-2">
          {/* Interact vs Inspect Toggle */}
          <div className="flex items-center p-0.5 rounded-xl bg-black/40 border border-white/[0.06]">
            <button
              onClick={() => onModeChange('interact')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                interactionMode === 'interact'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Interact
            </button>
            <button
              onClick={() => {
                onModeChange('inspect');
                if (!uiData && isOnline) onDumpUi();
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                interactionMode === 'inspect'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Inspect UI
            </button>
          </div>

          <button
            onClick={() => {
              if (!showOverlay && !uiData && isOnline) onDumpUi();
              onToggleOverlay();
            }}
            disabled={!isOnline}
            title="Show UI Automator element boxes over screen"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 ${
              showOverlay
                ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
            }`}
          >
            {showOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            UI Boxes
          </button>

          <button
            onClick={onDumpUi}
            disabled={!isOnline || loadingUi}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
          >
            <ScanSearch className={`w-3.5 h-3.5 ${loadingUi ? 'animate-pulse text-cyan-300' : ''}`} />
            {loadingUi ? 'Scanning...' : 'Dump UI'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Record Flow Toggle */}
          <button
            onClick={onToggleRecord}
            disabled={!isOnline}
            title="Record taps, scrolls, and app launches into a workflow"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer disabled:opacity-40 ${
              recording
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200 animate-pulse'
                : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
            }`}
          >
            <CircleDot className={`w-3.5 h-3.5 ${recording ? 'text-rose-400' : ''}`} />
            {recording ? 'Recording...' : 'Record'}
          </button>

          {/* FPS Selector */}
          <div className="flex items-center gap-1.5 bg-black/40 border border-white/[0.06] rounded-xl px-2 py-1">
            <span className="text-[11px] text-slate-400">Live</span>
            <select
              value={fps}
              onChange={(e) => onFpsChange(Number(e.target.value))}
              className="bg-transparent text-xs text-slate-100 font-medium focus:outline-none cursor-pointer"
            >
              <option value={0} className="bg-[#0d111a]">
                Manual
              </option>
              <option value={2} className="bg-[#0d111a]">
                2 FPS
              </option>
              <option value={5} className="bg-[#0d111a]">
                5 FPS
              </option>
              <option value={10} className="bg-[#0d111a]">
                10 FPS
              </option>
              <option value={15} className="bg-[#0d111a]">
                15 FPS
              </option>
              <option value={24} className="bg-[#0d111a]">
                24 FPS
              </option>
              <option value={30} className="bg-[#0d111a]">
                30 FPS (Max)
              </option>
            </select>
            {liveFps > 0 && fps > 0 && (
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-400/20 px-1.5 py-0.5 rounded-md">
                {liveFps} fps
              </span>
            )}
          </div>

          <button
            onClick={onRefreshFrame}
            disabled={!isOnline}
            title="Capture screenshot now"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center Smartphone Bezel / Empty State */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center py-3">
        {!isOnline ? (
          <div className="max-w-md w-full glass-panel rounded-3xl p-7 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-400/25 flex items-center justify-center mb-4">
              <PlugZap className="w-7 h-7 text-indigo-300" />
            </div>
            <h2 className="text-lg font-semibold text-white">
              {device ? `Device ${device.serial} is ${device.state}` : 'Ready for an Android Device'}
            </h2>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
              Connect any phone via USB/Wi-Fi ADB, or launch your MuMuPlayer instance to start interacting, inspecting buttons, and scaling workflows.
            </p>

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5 justify-center">
              {idleMuMu && (
                <button
                  disabled={launchingVm}
                  onClick={async () => {
                    setLaunchingVm(true);
                    try {
                      await onLaunchMuMu(idleMuMu.index);
                    } finally {
                      setLaunchingVm(false);
                    }
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 text-white text-sm font-medium shadow-lg shadow-indigo-500/25 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Play className="w-4 h-4" />
                  {launchingVm ? `Starting ${idleMuMu.name}...` : `Launch ${idleMuMu.name}`}
                </button>
              )}
              <button
                onClick={onOpenConnect}
                className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-slate-100 text-sm font-medium transition-colors cursor-pointer"
              >
                Connect TCP/IP or VMs
              </button>
            </div>
          </div>
        ) : (
          <div className="relative h-full max-h-[760px] flex items-center justify-center">
            {/* Phone outer shell */}
            <div
              className="relative h-full rounded-[34px] p-2.5 bg-gradient-to-b from-slate-700/70 via-slate-800/80 to-slate-900/90 border border-white/15 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] flex items-center justify-center"
              style={{
                aspectRatio: `${imgWidth} / ${imgHeight}`,
                maxWidth: '100%'
              }}
            >
              {/* Screen interactive stage */}
              <div
                ref={stageRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onMouseLeave={handleMouseLeave}
                className={`relative w-full h-full rounded-[24px] overflow-hidden bg-black select-none ${
                  interactionMode === 'inspect' ? 'cursor-crosshair' : 'cursor-pointer'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  className={`w-full h-full object-fill pointer-events-none ${
                    renderMode === 'canvas' ? 'block' : 'hidden'
                  }`}
                />
                <img
                  ref={imgRef}
                  src={frame?.dataUrl || undefined}
                  alt={device.displayName || device.serial}
                  draggable={false}
                  className={`w-full h-full object-fill pointer-events-none ${
                    renderMode === 'img' || (renderMode === 'none' && frame?.dataUrl) ? 'block' : 'hidden'
                  }`}
                />
                {renderMode === 'none' && !frame?.dataUrl && (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin text-indigo-400" />
                    Capturing device display...
                  </div>
                )}

                {/* UI Automator Bounding Box Overlay */}
                {(showOverlay || interactionMode === 'inspect') && uiData?.flatNodes && (
                  <svg
                    viewBox={`0 0 ${imgWidth} ${imgHeight}`}
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    {showOverlay &&
                      uiData.flatNodes
                        .filter((n) => n.rect.width > 0 && n.rect.height > 0 && (n.clickable || n.scrollable || n.editable))
                        .map((node) => {
                          const isSelected = selectedNode?.uid === node.uid;
                          const stroke = isSelected
                            ? '#22d3ee'
                            : node.editable
                            ? 'rgba(251, 191, 36, 0.7)'
                            : node.clickable
                            ? 'rgba(99, 102, 241, 0.55)'
                            : 'rgba(16, 185, 129, 0.45)';
                          return (
                            <rect
                              key={node.uid}
                              x={node.rect.x}
                              y={node.rect.y}
                              width={node.rect.width}
                              height={node.rect.height}
                              fill={isSelected ? 'rgba(34, 211, 238, 0.14)' : 'transparent'}
                              stroke={stroke}
                              strokeWidth={isSelected ? 5 : 2.5}
                            />
                          );
                        })}

                    {hoveredNode && (
                      <rect
                        x={hoveredNode.rect.x}
                        y={hoveredNode.rect.y}
                        width={hoveredNode.rect.width}
                        height={hoveredNode.rect.height}
                        fill="rgba(34, 211, 238, 0.18)"
                        stroke="#22d3ee"
                        strokeWidth={4}
                      />
                    )}

                    {selectedNode && (
                      <rect
                        x={selectedNode.rect.x}
                        y={selectedNode.rect.y}
                        width={selectedNode.rect.width}
                        height={selectedNode.rect.height}
                        fill="rgba(99, 102, 241, 0.22)"
                        stroke="#818cf8"
                        strokeWidth={5}
                      />
                    )}
                  </svg>
                )}

                {/* Drag Swipe Vector */}
                {dragTrail && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <line
                      x1={dragTrail.x1Pct}
                      y1={dragTrail.y1Pct}
                      x2={dragTrail.x2Pct}
                      y2={dragTrail.y2Pct}
                      stroke="#22d3ee"
                      strokeWidth="1.2"
                      strokeDasharray="2 1.5"
                    />
                    <circle cx={dragTrail.x2Pct} cy={dragTrail.y2Pct} r="1.8" fill="#22d3ee" />
                  </svg>
                )}

                {/* Animated Tap Ripples */}
                {ripples.map((r) => (
                  <span
                    key={r.id}
                    style={{ left: `${r.pctX}%`, top: `${r.pctY}%` }}
                    className={`pointer-events-none absolute w-10 h-10 rounded-full border-2 animate-tap-ripple ${
                      r.color === 'amber'
                        ? 'border-amber-400 bg-amber-400/20'
                        : r.color === 'indigo'
                        ? 'border-indigo-400 bg-indigo-400/20'
                        : 'border-cyan-400 bg-cyan-400/20'
                    }`}
                  />
                ))}

                {/* Hovered element mini pill */}
                {hoveredNode && (
                  <div className="pointer-events-none absolute bottom-2 left-2 right-2 px-2.5 py-1.5 rounded-xl bg-slate-950/90 border border-cyan-400/35 text-[11px] text-slate-100 shadow-lg backdrop-blur">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-300 truncate">
                        {hoveredNode.text || hoveredNode.contentDesc || hoveredNode.shortId || hoveredNode.shortClass}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {hoveredNode.center.x},{hoveredNode.center.y}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Quick Navigation Bar */}
      <div className="relative z-10 glass-panel rounded-2xl px-3 py-1.5 flex items-center gap-1.5 shadow-xl">
        <button
          onClick={() => onKeyevent('BACK')}
          disabled={!isOnline}
          title="Android Back"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
        <button
          onClick={() => onKeyevent('HOME')}
          disabled={!isOnline}
          title="Android Home"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40"
        >
          <Home className="w-3.5 h-3.5" />
          Home
        </button>
        <button
          onClick={() => onKeyevent('RECENTS')}
          disabled={!isOnline}
          title="Recent Apps"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40"
        >
          <Square className="w-3.5 h-3.5" />
          Recents
        </button>

        <div className="w-px h-5 bg-white/[0.1] mx-1" />

        <button
          onClick={() => onScrollDevice('up')}
          disabled={!isOnline}
          title="Scroll Up"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/20 transition-colors cursor-pointer disabled:opacity-40"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          Scroll ↑
        </button>
        <button
          onClick={() => onScrollDevice('down')}
          disabled={!isOnline}
          title="Scroll Down"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/20 transition-colors cursor-pointer disabled:opacity-40"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Scroll ↓
        </button>
      </div>
    </div>
  );
}
