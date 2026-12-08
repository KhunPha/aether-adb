import React, { useEffect, useState } from 'react';
import {
  Clapperboard,
  Link2,
  Sparkles,
  ExternalLink,
  Play,
  Square,
  Copy,
  Check,
  Send,
  Crosshair,
  Download,
  Trash2,
  ArrowRight,
  Clock,
  Upload,
  FileText,
  Film,
  Volume2,
  FolderOpen,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { api } from '../lib/api.js';

const STYLE_PRESETS = [
  '3D Stylized Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
  'Japanese Anime Feature Film, Makoto Shinkai atmospheric lighting, fluid 2D animation',
  'Stylized 3D Documentary Animation, dramatic chiaroscuro lighting, rich animated textures',
  'Cyberpunk 3D Neon Animation, volumetric rain reflections, stylized futurism, smooth fluid motion',
  'Storybook 3D Fantasy Illustration, hand-painted textures, warm glowing magic lighting',
  'Classic Stop-Motion Clay Animation, tactile miniature sets, warm cinematic lighting',
  'Cinematic Photorealistic Film, 35mm anamorphic lens, natural motion'
];

export default function FlowStoryView({
  activeDevice,
  storyboards,
  activeStoryboard,
  onSelectStoryboard,
  onFetchStoryLink,
  onGenerateStoryboard,
  onGenerateFromIdea,
  onImportStoryboardFile,
  onRenderStoryboardVideo,
  onCombineFlowClips,
  onSaveStoryboard,
  onDeleteStoryboard,
  onOpenGoogleFlow,
  onWriteScenePrompt,
  onRunFlowStoryboard,
  onStopFlowRun,
  flowStatus,
  videoJob,
  onStopVideoJob,
  flowUrl,
  calibration,
  onStartCalibrate
}) {
  const [movieIdea, setMovieIdea] = useState('');
  const [ideaGenre, setIdeaGenre] = useState('adventure');
  const [buildingIdea, setBuildingIdea] = useState(false);
  const [storyUrl, setStoryUrl] = useState('');
  const [title, setTitle] = useState('');
  const [storyText, setStoryText] = useState('');
  const [fetchingLink, setFetchingLink] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [targetDurationSec, setTargetDurationSec] = useState(180);
  const [clipDurationSec, setClipDurationSec] = useState(8);
  const [style, setStyle] = useState(STYLE_PRESETS[0]);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [motionMode, setMotionMode] = useState('cinematic');
  const [voice, setVoice] = useState('auto');
  const [enableSubtitles, setEnableSubtitles] = useState(true);
  const [enableHud, setEnableHud] = useState(true);
  const [characterAnchor, setCharacterAnchor] = useState('');
  const [worldAnchor, setWorldAnchor] = useState('');

  const [selectedFlowTarget, setSelectedFlowTarget] = useState('app');
  const [autoTapGenerate, setAutoTapGenerate] = useState(true);
  const [autoJumpNext, setAutoJumpNext] = useState(true);
  const [autoExtendNext, setAutoExtendNext] = useState(true);
  const [useClipboard, setUseClipboard] = useState(false);
  const [waitPerPartSec, setWaitPerPartSec] = useState(85);
  const [startPart, setStartPart] = useState(1);

  const [importingFile, setImportingFile] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [mediaInfo, setMediaInfo] = useState({ mediaDir: '', files: [] });
  const [previewMediaPath, setPreviewMediaPath] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isOnline = activeDevice?.state === 'device';
  const activeRun = flowStatus?.active;
  const isRunning = activeRun?.status === 'running';
  const activeVideoJob = videoJob?.active;
  const isRenderingVideo = activeVideoJob?.status === 'running';

  async function refreshMediaLibrary() {
    try {
      const st = await api.getMediaStatus();
      setMediaInfo({ mediaDir: st.mediaDir || '', files: st.files || [] });
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshMediaLibrary();
  }, []);

  useEffect(() => {
    if (activeVideoJob?.status === 'completed') {
      refreshMediaLibrary();
      if (activeVideoJob.fullVideoPath) {
        setPreviewMediaPath(activeVideoJob.fullVideoPath);
      }
    }
  }, [activeVideoJob?.status, activeVideoJob?.fullVideoPath]);

  useEffect(() => {
    if (!activeStoryboard && storyboards.length > 0) {
      onSelectStoryboard(storyboards[0]);
    }
  }, [storyboards, activeStoryboard, onSelectStoryboard]);

  async function handleGenerateFromIdea(e) {
    e.preventDefault();
    if (!movieIdea.trim()) {
      setErrorMsg('Type a quick movie idea first (even 1 sentence is enough!).');
      return;
    }
    setBuildingIdea(true);
    setErrorMsg('');
    try {
      const sb = await onGenerateFromIdea?.({
        idea: movieIdea.trim(),
        title: title.trim(),
        genre: ideaGenre,
        targetDurationSec,
        clipDurationSec,
        style,
        aspectRatio,
        characterAnchor,
        worldAnchor
      });
      if (sb) {
        setTitle(sb.title || '');
        setStoryText(sb.storyText || '');
        onSelectStoryboard(sb);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBuildingIdea(false);
    }
  }

  async function handleFetchUrl(e) {
    e.preventDefault();
    if (!storyUrl.trim()) return;
    setFetchingLink(true);
    setErrorMsg('');
    try {
      const res = await onFetchStoryLink(storyUrl.trim());
      if (res?.story) {
        const fetchedTitle = res.story.title || '';
        const fetchedText = res.story.text || '';
        setTitle(fetchedTitle);
        setStoryText(fetchedText);
        if (res.story.isSocialReference && fetchedText) {
          setMovieIdea(fetchedText.slice(0, 400));
        }
        if (fetchedText.trim()) {
          const sb = await onGenerateStoryboard({
            title: fetchedTitle || 'Untitled 3-Min Story',
            storyText: fetchedText.trim(),
            sourceUrl: storyUrl.trim(),
            targetDurationSec,
            clipDurationSec,
            style,
            aspectRatio,
            characterAnchor,
            worldAnchor
          });
          if (sb) onSelectStoryboard(sb);
        }
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setFetchingLink(false);
    }
  }

  async function handleGenerate(e) {
    e.preventDefault();
    if (!storyText.trim()) {
      setErrorMsg('Fetch a story link or paste your story text first.');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    try {
      const sb = await onGenerateStoryboard({
        title: title.trim() || 'Untitled 3-Min Story',
        storyText: storyText.trim(),
        sourceUrl: storyUrl.trim(),
        targetDurationSec,
        clipDurationSec,
        style,
        aspectRatio,
        characterAnchor,
        worldAnchor
      });
      onSelectStoryboard(sb);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGenerating(false);
    }
  }

  async function handleStoryboardFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingFile(true);
    setErrorMsg('');
    try {
      const content = await file.text();
      setUploadedFileName(file.name);
      const sb = await onImportStoryboardFile({
        fileName: file.name,
        content,
        title: title.trim() || '',
        targetDurationSec,
        clipDurationSec,
        style,
        aspectRatio,
        characterAnchor,
        worldAnchor
      });
      if (sb) {
        setTitle(sb.title || '');
        setStoryText(sb.storyText || content.slice(0, 10000));
        onSelectStoryboard(sb);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setImportingFile(false);
      e.target.value = '';
    }
  }

  function handleUpdateScenePrompt(sceneId, patch) {
    if (!activeStoryboard) return;
    const updated = {
      ...activeStoryboard,
      scenes: activeStoryboard.scenes.map((sc) => (sc.id === sceneId ? { ...sc, ...patch } : sc))
    };
    onSelectStoryboard(updated);
  }

  function handleExportTxt() {
    if (!activeStoryboard) return;
    const lines = [
      `STORYBOARD: ${activeStoryboard.title}`,
      `TOTAL DURATION: ${activeStoryboard.totalDurationFormatted} (${activeStoryboard.totalParts} parts x ${activeStoryboard.clipDurationSec}s)`,
      `STYLE: ${activeStoryboard.style} | ASPECT: ${activeStoryboard.aspectRatio}`,
      `CHARACTERS: ${activeStoryboard.characterAnchor}`,
      `WORLD: ${activeStoryboard.worldAnchor}`,
      '',
      ...activeStoryboard.scenes.flatMap((s) => [
        `=== PART ${s.partNumber}/${activeStoryboard.totalParts} [${s.timecode}] (${s.act} · ${s.flowAction}) ===`,
        `Continuity: ${s.continuityBridge}`,
        `Narration: ${s.narration}`,
        `Google Flow Prompt:\n${s.googleFlowPrompt}`,
        ''
      ])
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeStoryboard.title || 'storyboard').replace(/[^a-z0-9]+/gi, '_')}_3min.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex-1 min-w-0 h-full flex overflow-hidden">
      {/* Left Column: Story Link Importer & Saved Storyboards */}
      <div className="w-[380px] shrink-0 border-r border-white/[0.08] bg-[#0a0f1a]/85 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-white/[0.07]">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Clapperboard className="w-4 h-4 text-violet-400" />
            Google Flow 3-Min Story Studio
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Import a story link, generate connected part-by-part prompts (3+ min), open Google Flow, and write scenes straight to your device.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="rounded-xl p-2.5 bg-rose-500/12 border border-rose-500/30 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Quick Movie Idea -> Auto Full Storyline & Cohesive Scenes */}
          <form onSubmit={handleGenerateFromIdea} className="glass-card rounded-xl p-3 space-y-2 border border-cyan-400/25 bg-gradient-to-br from-cyan-500/10 to-indigo-500/10">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                1. Movie Idea → Auto Storyline
              </div>
              <select
                value={ideaGenre}
                onChange={(e) => setIdeaGenre(e.target.value)}
                className="px-2 py-0.5 rounded-md bg-black/50 border border-white/[0.12] text-[10px] text-cyan-200"
              >
                <option value="adventure">Adventure</option>
                <option value="comedy">Cartoon / Comedy</option>
                <option value="sci-fi">Sci-Fi / Cyber</option>
                <option value="fantasy">Fantasy / Magic</option>
                <option value="mystery">Mystery</option>
                <option value="drama">Emotional Drama</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={movieIdea}
              onChange={(e) => setMovieIdea(e.target.value)}
              placeholder="e.g. A stray robot finds a glowing seed in a flooded neon city and climbs toward sunlight..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 resize-y"
            />
            <button
              type="submit"
              disabled={buildingIdea || !movieIdea.trim()}
              className="w-full py-1.5 px-3 rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 hover:brightness-110 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              {buildingIdea ? 'Writing Full Story...' : 'Auto-Write Story & Connected Scenes'}
            </button>
          </form>

          {/* Fetch Story Link */}
          <form onSubmit={handleFetchUrl} className="glass-card rounded-xl p-3 space-y-2">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-cyan-400" />
              1A. Refer From YouTube / TikTok / Social / Link
            </div>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={storyUrl}
                onChange={(e) => setStoryUrl(e.target.value)}
                placeholder="YouTube, TikTok, Instagram, Reddit, or Wikipedia URL..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={fetchingLink || !storyUrl.trim()}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {fetchingLink ? 'Getting...' : 'Get Story'}
              </button>
            </div>
          </form>

          {/* Upload Storyboard / Storyline File */}
          <div className="glass-card rounded-xl p-3 space-y-2 border border-violet-400/20">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-violet-400" />
                1B. Upload Storyboard / Storyline File
              </div>
              <span className="text-[10px] font-mono text-slate-400">.txt .md .json .srt .csv</span>
            </div>
            <label className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-lg border border-dashed border-violet-400/40 bg-violet-500/10 hover:bg-violet-500/20 text-xs text-violet-100 font-medium cursor-pointer transition-all">
              <Upload className="w-3.5 h-3.5 text-violet-300" />
              {importingFile
                ? 'Parsing Storyboard File...'
                : uploadedFileName
                ? `Loaded: ${uploadedFileName} (Click to replace)`
                : 'Choose .TXT / .MD / .JSON / .SRT / .CSV File'}
              <input
                type="file"
                accept=".txt,.md,.json,.srt,.vtt,.csv,text/plain,application/json"
                onChange={handleStoryboardFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Story Script & 3-Min Generator */}
          <form onSubmit={handleGenerate} className="glass-card rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                2. Animation Story & Options
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/25 flex items-center gap-1">
                <Volume2 className="w-2.5 h-2.5" />
                Andrew Voice
              </span>
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Story Title"
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
            />

            <textarea
              rows={5}
              value={storyText}
              onChange={(e) => setStoryText(e.target.value)}
              placeholder="Fetched story appears here — or paste/write your own story text..."
              className="w-full px-2.5 py-2 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-400 resize-y"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Target Length</span>
                <select
                  value={targetDurationSec}
                  onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value={60}>1 Minute (60s)</option>
                  <option value={120}>2 Minutes (120s)</option>
                  <option value={180}>3 Minutes (180s)</option>
                  <option value={240}>4 Minutes (240s)</option>
                  <option value={300}>5 Minutes (300s)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Clip Length</span>
                <select
                  value={clipDurationSec}
                  onChange={(e) => setClipDurationSec(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value={5}>5s / part (~36 parts)</option>
                  <option value={6}>6s / part (~30 parts)</option>
                  <option value={8}>8s / part (~23 parts)</option>
                  <option value={10}>10s / part (~18 parts)</option>
                  <option value={12}>12s / part (~15 parts)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="text-[11px] text-slate-400">Animation Style</span>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  {STYLE_PRESETS.map((s) => (
                    <option key={s} value={s}>
                      {s.split(',')[0]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Aspect</span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value="16:9">16:9 Wide</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300 items-center">
              <label className="space-y-1">
                <span className="text-slate-400 block">Camera Motion</span>
                <select
                  value={motionMode}
                  onChange={(e) => setMotionMode(e.target.value)}
                  className="w-full px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value="cinematic">Full Cinematic (Pan/Tilt/Zoom)</option>
                  <option value="dynamic">Dynamic Motion</option>
                  <option value="slow">Slow Zoom</option>
                  <option value="static">Steady Frame</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Voice / Language</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value="auto">Auto (Match Video/Text)</option>
                  <option value="km-KH-SreymomNeural">Khmer — Sreymom (Female)</option>
                  <option value="km-KH-PisethNeural">Khmer — Piseth (Male)</option>
                  <option value="en-US-AndrewMultilingualNeural">English — Andrew (Male)</option>
                  <option value="en-US-AvaMultilingualNeural">English — Ava (Female)</option>
                  <option value="th-TH-PremwadeeNeural">Thai — Premwadee (Female)</option>
                  <option value="th-TH-NiwatNeural">Thai — Niwat (Male)</option>
                  <option value="vi-VN-HoaiMyNeural">Vietnamese — HoaiMy (Female)</option>
                  <option value="vi-VN-NamMinhNeural">Vietnamese — NamMinh (Male)</option>
                  <option value="zh-CN-XiaoxiaoNeural">Chinese — Xiaoxiao (Female)</option>
                  <option value="ja-JP-NanamiNeural">Japanese — Nanami (Female)</option>
                  <option value="ko-KR-SunHiNeural">Korean — SunHi (Female)</option>
                  <option value="fr-FR-DeniseNeural">French — Denise (Female)</option>
                  <option value="es-ES-ElviraNeural">Spanish — Elvira (Female)</option>
                  <option value="id-ID-GadisNeural">Indonesian — Gadis (Female)</option>
                  <option value="hi-IN-SwaraNeural">Hindi — Swara (Female)</option>
                  <option value="ar-SA-ZariyahNeural">Arabic — Zariyah (Female)</option>
                </select>
              </label>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSubtitles}
                  onChange={(e) => setEnableSubtitles(e.target.checked)}
                  className="rounded accent-violet-500"
                />
                Subtitles
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableHud}
                  onChange={(e) => setEnableHud(e.target.checked)}
                  className="rounded accent-cyan-400"
                />
                Part Badge
              </label>
            </div>

            <input
              type="text"
              value={characterAnchor}
              onChange={(e) => setCharacterAnchor(e.target.value)}
              placeholder="Character look anchor (optional, keeps faces/outfits consistent)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500"
            />

            <input
              type="text"
              value={worldAnchor}
              onChange={(e) => setWorldAnchor(e.target.value)}
              placeholder="World/setting anchor (optional)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder-slate-500"
            />

            <button
              type="submit"
              disabled={generating || !storyText.trim()}
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-500 hover:brightness-110 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20 cursor-pointer disabled:opacity-40"
            >
              {generating ? 'Building Storyboard...' : 'Generate 3-Min Cohesive Storyboard'}
            </button>
          </form>

          {/* Saved Storyboards */}
          {storyboards.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Saved Storyboards ({storyboards.length})
              </div>
              {storyboards.map((sb) => (
                <div
                  key={sb.id}
                  onClick={() => onSelectStoryboard(sb)}
                  className={`group rounded-xl p-2.5 border cursor-pointer transition-all ${
                    activeStoryboard?.id === sb.id
                      ? 'bg-violet-500/15 border-violet-400/35'
                      : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white truncate">{sb.title}</div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteStoryboard(sb.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2 font-mono">
                    <span>{sb.totalDurationFormatted}</span>
                    <span>·</span>
                    <span>{sb.totalParts} parts</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Workspace: Google Flow Device Launcher + Part-to-Part Timeline */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Google Flow Control Bar */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#0a0f1a]/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                {activeStoryboard ? activeStoryboard.title : 'Storyboard Timeline'}
                {activeStoryboard && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-violet-500/20 text-violet-200 border border-violet-400/30 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {activeStoryboard.totalDurationFormatted} · {activeStoryboard.totalParts} parts
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {activeStoryboard
                  ? `${activeStoryboard.characterAnchor}`
                  : 'Generate a storyboard on the left to create connected scenes for Google Flow.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedFlowTarget}
                onChange={(e) => setSelectedFlowTarget(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-slate-200"
              >
                <option value="app">Google Flow App (Native)</option>
                <option value="https://flow.google">Web: flow.google</option>
                <option value="https://labs.google/fx/tools/flow">Web: labs.google/fx/tools/flow</option>
              </select>

              <button
                disabled={!isOnline}
                onClick={() =>
                  selectedFlowTarget === 'app'
                    ? onOpenGoogleFlow({ mode: 'app', packageName: 'com.google.android.apps.labs.whisk' })
                    : onOpenGoogleFlow({ mode: 'web', url: selectedFlowTarget })
                }
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Google Flow on Device
              </button>

              {activeStoryboard && (
                <>
                  <button
                    onClick={() => onSaveStoryboard(activeStoryboard)}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs text-slate-200 cursor-pointer"
                  >
                    Save Edits
                  </button>
                  <button
                    onClick={handleExportTxt}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs text-slate-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Calibration & Auto-Write Runner Strip */}
          {activeStoryboard && (
            <div className="glass-card rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onStartCalibrate('prompt')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" />
                  Pick Prompt Box ({calibration?.promptBoxPct?.xPct ?? 50}%, {calibration?.promptBoxPct?.yPct ?? 78}%)
                </button>
                <button
                  onClick={() => onStartCalibrate('generate')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" />
                  Pick Generate Btn ({calibration?.generateBtnPct?.xPct ?? 88}%, {calibration?.generateBtnPct?.yPct ?? 85}%)
                </button>

                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer ml-1">
                  <input
                    type="checkbox"
                    checked={autoTapGenerate}
                    onChange={(e) => setAutoTapGenerate(e.target.checked)}
                    className="rounded accent-violet-500"
                  />
                  Auto-tap Generate
                </label>

                <label
                  className="flex items-center gap-1.5 text-[11px] text-cyan-200 cursor-pointer"
                  title="Detects when each Google Flow clip finishes or fails and immediately advances to the next part"
                >
                  <input
                    type="checkbox"
                    checked={autoJumpNext}
                    onChange={(e) => setAutoJumpNext(e.target.checked)}
                    className="rounded accent-cyan-400"
                  />
                  Auto-Jump Next
                </label>

                <label
                  className="flex items-center gap-1.5 text-[11px] text-violet-200 cursor-pointer"
                  title="Opens finished clip and taps Google Flow >> Extend ('What happens next?') for continuous scene-to-scene flow"
                >
                  <input
                    type="checkbox"
                    checked={autoExtendNext}
                    onChange={(e) => setAutoExtendNext(e.target.checked)}
                    className="rounded accent-violet-400"
                  />
                  Extend (Jump To)
                </label>

                <label
                  className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer"
                  title="Unchecked uses direct ADB typing (recommended for Google Flow Flutter box)"
                >
                  <input
                    type="checkbox"
                    checked={useClipboard}
                    onChange={(e) => setUseClipboard(e.target.checked)}
                    className="rounded accent-violet-500"
                  />
                  Legacy Paste
                </label>

                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                  Start #
                  <input
                    type="number"
                    min={1}
                    max={activeStoryboard.totalParts}
                    value={startPart}
                    onChange={(e) => setStartPart(Math.max(1, Number(e.target.value)))}
                    className="w-11 px-1.5 py-0.5 rounded bg-black/40 border border-white/[0.1] text-white font-mono text-center"
                  />
                </label>

                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                  Wait/part (s)
                  <input
                    type="number"
                    min={3}
                    max={240}
                    value={waitPerPartSec}
                    onChange={(e) => setWaitPerPartSec(Math.max(3, Number(e.target.value)))}
                    className="w-12 px-1.5 py-0.5 rounded bg-black/40 border border-white/[0.1] text-white font-mono text-center"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {isRenderingVideo ? (
                  <button
                    onClick={onStopVideoJob}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop Render ({activeVideoJob?.progress || 0}%)
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      onRenderStoryboardVideo?.({
                        storyboard: activeStoryboard,
                        renderOptions: { enableSubtitles, enableHud, motionMode, voice, aspectRatio }
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/35 text-emerald-200 font-semibold cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Render Playable Video + Voice
                  </button>
                )}

                {isOnline && (
                  <button
                    disabled={isRenderingVideo}
                    onClick={() =>
                      onCombineFlowClips?.({
                        serial: activeDevice.serial,
                        storyboard: activeStoryboard,
                        renderOptions: { enableSubtitles, enableHud, motionMode, voice, aspectRatio }
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Pull Device Clips
                  </button>
                )}

                {isRunning ? (
                  <button
                    onClick={onStopFlowRun}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop ({activeRun.currentPart}/{activeRun.totalParts})
                  </button>
                ) : (
                  <button
                    disabled={!isOnline}
                    onClick={() =>
                      onRunFlowStoryboard({
                        storyboard: activeStoryboard,
                        startPart,
                        flowUrl: selectedFlowTarget === 'app' ? flowUrl : selectedFlowTarget,
                        openFlowFirst: true,
                        promptBoxPct: calibration?.promptBoxPct || { xPct: 50, yPct: 78 },
                        generateBtnPct: calibration?.generateBtnPct || { xPct: 88, yPct: 85 },
                        autoTapGenerate,
                        autoJumpNext,
                        autoExtendNext,
                        useClipboard,
                        waitPerPartSec
                      })
                    }
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 text-slate-950 font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Auto-Write All Parts
                  </button>
                )}
              </div>
            </div>
          )}

          {activeRun && (
            <div className="rounded-xl px-3 py-2 bg-violet-500/12 border border-violet-400/30 text-xs text-violet-100 flex items-center justify-between gap-2">
              <span>{activeRun.stage}</span>
              <span className="font-mono text-[11px] text-violet-300 shrink-0">
                Part {activeRun.currentPart}/{activeRun.totalParts} · {activeRun.status}
              </span>
            </div>
          )}

          {activeVideoJob && (
            <div className="rounded-xl px-3 py-2 bg-emerald-500/10 border border-emerald-400/30 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-emerald-100">
                <span className="flex items-center gap-1.5">
                  {activeVideoJob.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
                  ) : activeVideoJob.status === 'completed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {activeVideoJob.stage}
                </span>
                <span className="font-mono text-emerald-300">{activeVideoJob.progress}%</span>
              </div>
              {activeVideoJob.fullVideoPath && (
                <div className="text-[11px] font-mono text-cyan-200 truncate">
                  Saved: {activeVideoJob.fullVideoPath}
                </div>
              )}
            </div>
          )}

          {/* Output Videos Library (data/media) */}
          <details className="glass-card rounded-xl p-2.5 text-xs">
            <summary className="flex items-center justify-between cursor-pointer select-none text-slate-200 font-medium">
              <span className="flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                Generated Videos Folder ({mediaInfo.files.length} MP4 files)
                {mediaInfo.mediaDir && (
                  <span className="text-[10px] font-mono text-slate-400 hidden xl:inline">
                    — {mediaInfo.mediaDir}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  refreshMediaLibrary();
                }}
                className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-2.5 h-2.5" />
                Refresh
              </button>
            </summary>
            <div className="mt-2.5 space-y-2 max-h-64 overflow-y-auto">
              {mediaInfo.files.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-1">
                  No MP4 files rendered yet. Click <strong className="text-emerald-300">Render Playable Video + Voice</strong> or <strong className="text-amber-300">Pull Device Clips</strong> after Google Flow generates clips.
                </div>
              ) : (
                mediaInfo.files.map((f) => (
                  <div
                    key={f.path}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-black/35 border border-white/[0.08]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">{f.name}</div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {f.sizeMB} MB · {f.path}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewMediaPath(previewMediaPath === f.path ? '' : f.path)}
                        className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 text-[11px] cursor-pointer"
                      >
                        {previewMediaPath === f.path ? 'Hide' : 'Play'}
                      </button>
                      <a
                        href={api.mediaDownloadUrl(f.path)}
                        download={f.name}
                        className="px-2 py-1 rounded bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-100 text-[11px] flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </a>
                    </div>
                  </div>
                ))
              )}
              {previewMediaPath && (
                <video
                  controls
                  autoPlay
                  src={api.mediaStreamUrl(previewMediaPath)}
                  className="w-full max-h-56 rounded-xl bg-black border border-white/[0.1]"
                />
              )}
            </div>
          </details>
        </div>

        {/* Scene-by-Scene Cohesive Timeline */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!activeStoryboard ? (
            <div className="max-w-lg mx-auto mt-10 glass-panel rounded-2xl p-6 text-center space-y-2">
              <Clapperboard className="w-8 h-8 text-violet-400 mx-auto" />
              <div className="text-sm font-semibold text-white">Create a 3-Minute Part-by-Part Video Story</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Paste any story link on the left, click <strong className="text-cyan-300">Get Story</strong>, and generate 23 connected 8-second Google Flow scenes (03:04 total) with matching characters, camera progression, and continuity bridges between every part.
              </p>
            </div>
          ) : (
            activeStoryboard.scenes.map((scene) => (
              <div
                key={scene.id}
                className={`rounded-2xl glass-panel p-4 space-y-2.5 border ${
                  scene.status === 'generated'
                    ? 'border-emerald-400/35'
                    : scene.status === 'written'
                    ? 'border-cyan-400/35'
                    : 'border-white/[0.08]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-lg bg-violet-500/20 text-violet-200 font-mono text-xs font-semibold">
                      Part {scene.partNumber}/{activeStoryboard.totalParts}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white/[0.06] text-cyan-300 font-mono text-[11px]">
                      {scene.timecode}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-200">
                      {scene.act}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-200">
                      {scene.flowAction}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(scene.googleFlowPrompt);
                        setCopiedId(scene.id);
                        setTimeout(() => setCopiedId(''), 1200);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 cursor-pointer"
                    >
                      {copiedId === scene.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy
                    </button>
                    <button
                      disabled={!isOnline}
                      onClick={() =>
                        onWriteScenePrompt(scene, {
                          promptBoxPct: calibration?.promptBoxPct || { xPct: 50, yPct: 78 },
                          generateBtnPct: calibration?.generateBtnPct || { xPct: 88, yPct: 85 },
                          autoTapGenerate,
                          useClipboard
                        })
                      }
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3 h-3" />
                      Write to Device
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ArrowRight className="w-3 h-3 text-indigo-400 shrink-0" />
                  <span>{scene.continuityBridge}</span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                      Narration / Story Beat
                    </span>
                    <textarea
                      rows={3}
                      value={scene.narration}
                      onChange={(e) => handleUpdateScenePrompt(scene.id, { narration: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/35 border border-white/[0.08] text-slate-200 focus:outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-cyan-400/80">
                      Google Flow Prompt ({scene.cameraShot.split(',')[0]})
                    </span>
                    <textarea
                      rows={3}
                      value={scene.googleFlowPrompt}
                      onChange={(e) =>
                        handleUpdateScenePrompt(scene.id, { googleFlowPrompt: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/45 border border-white/[0.09] text-cyan-100 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
