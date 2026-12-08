import React, { useEffect, useState } from 'react';
import {
  Share2,
  Upload,
  Scissors,
  Sparkles,
  Play,
  Square,
  Film,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  Link2,
  Volume2,
  Clapperboard,
  FileText,
  Download,
  FolderOpen,
  RefreshCw
} from 'lucide-react';
import { api } from '../lib/api.js';

const ANIMATION_STYLE_OPTIONS = [
  '3D Stylized Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
  'Japanese Anime Feature Film, Makoto Shinkai atmospheric lighting, fluid 2D animation',
  'Stylized 3D Documentary Animation, dramatic chiaroscuro lighting, rich animated textures',
  'Cyberpunk 3D Neon Animation, volumetric rain reflections, stylized futurism, smooth fluid motion',
  'Storybook 3D Fantasy Illustration, hand-painted textures, warm glowing magic lighting',
  'Classic Stop-Motion Clay Animation, tactile miniature sets, warm cinematic lighting',
  'Cinematic Photorealistic Film, 35mm anamorphic lens, natural motion'
];

export default function SocialPublisherView({
  devices,
  selectedSerials,
  onToggleScaleSerial,
  storyboards,
  activeStoryboard,
  onStoryboardCreated,
  publishJobs,
  flowStatus,
  videoJob,
  onRefreshFlowStatus,
  onRefreshVideoJob,
  onRefreshPublishJobs,
  onToast
}) {
  const [sourceMode, setSourceMode] = useState('idea'); // 'idea' | 'link' | 'file'
  const [movieIdea, setMovieIdea] = useState('');
  const [ideaGenre, setIdeaGenre] = useState('adventure');
  const [storyLink, setStoryLink] = useState('');
  const [uploadedFile, setUploadedFile] = useState(null); // { name, content }
  const [useManualStory, setUseManualStory] = useState(false);
  const [renderMode, setRenderMode] = useState('google_flow');
  const [stylePreset, setStylePreset] = useState(ANIMATION_STYLE_OPTIONS[0]);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [clipDurationSec, setClipDurationSec] = useState(8);
  const [motionMode, setMotionMode] = useState('cinematic');
  const [voice, setVoice] = useState('auto');
  const [enableSubtitles, setEnableSubtitles] = useState(true);
  const [enableHud, setEnableHud] = useState(true);
  const [autoJumpNext, setAutoJumpNext] = useState(true);
  const [autoExtendNext, setAutoExtendNext] = useState(true);
  const [autoRenderFallback, setAutoRenderFallback] = useState(true);
  const [waitPerPartSec, setWaitPerPartSec] = useState(55);
  const [targetDurationSec, setTargetDurationSec] = useState(180);
  const [autoPostAfter, setAutoPostAfter] = useState(false);
  const [buildingFromLink, setBuildingFromLink] = useState(false);
  const [combiningClips, setCombiningClips] = useState(false);
  const [mediaLibrary, setMediaLibrary] = useState({ mediaDir: '', files: [] });

  const [fullVideoPath, setFullVideoPath] = useState('');
  const [fullVideoInfo, setFullVideoInfo] = useState(null);
  const [shortVideoPath, setShortVideoPath] = useState('');
  const [shortVideoInfo, setShortVideoInfo] = useState(null);

  const [uploadingFull, setUploadingFull] = useState(false);
  const [uploadingShort, setUploadingShort] = useState(false);
  const [cuttingShort, setCuttingShort] = useState(false);

  const [shortStartSec, setShortStartSec] = useState(0);
  const [shortDurationSec, setShortDurationSec] = useState(42);
  const [vertical9x16, setVertical9x16] = useState(true);

  const [selectedStoryboardId, setSelectedStoryboardId] = useState(activeStoryboard?.id || '');
  const [storyTitle, setStoryTitle] = useState('');
  const [storyText, setStoryText] = useState('');
  const [youtubeLink, setYoutubeLink] = useState('');
  const [facebookLink, setFacebookLink] = useState('');

  const [metadata, setMetadata] = useState(null);
  const [generatingMeta, setGeneratingMeta] = useState(false);

  const [platforms, setPlatforms] = useState({ youtube: true, facebook: true, tiktok: true });
  const [autoPublish, setAutoPublish] = useState(false);
  const [useClipboard, setUseClipboard] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const onlineDevices = devices.filter((d) => d.state === 'device');
  const targetSerials =
    selectedSerials.length > 0
      ? selectedSerials
      : onlineDevices.length > 0
      ? [onlineDevices[0].serial]
      : [];

  const activeFlowRun = flowStatus?.active || null;
  const isRunningFlow = activeFlowRun?.status === 'running';
  const activeVideoJob = videoJob?.active || null;
  const isRenderingVideo = activeVideoJob?.status === 'running';

  async function refreshMediaLibrary(autoSelectLatest = false) {
    try {
      const res = await api.getMediaStatus();
      const files = res?.files || [];
      setMediaLibrary({ mediaDir: res?.mediaDir || '', files });
      if (autoSelectLatest && files.length > 0) {
        const latestFull = files.find((f) => f.isFull) || files.find((f) => !f.isShort);
        const latestShort = files.find((f) => f.isShort);
        if (latestFull && !fullVideoPath) setFullVideoPath(latestFull.path);
        if (latestShort && !shortVideoPath) setShortVideoPath(latestShort.path);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshMediaLibrary(true);
  }, []);

  useEffect(() => {
    if (activeVideoJob?.status === 'completed') {
      refreshMediaLibrary(false);
      if (activeVideoJob.fullVideoPath) {
        setFullVideoPath(activeVideoJob.fullVideoPath);
        setFullVideoInfo(activeVideoJob.fullInfo || null);
      }
      if (activeVideoJob.shortVideoPath) {
        setShortVideoPath(activeVideoJob.shortVideoPath);
        setShortVideoInfo(activeVideoJob.shortInfo || null);
      }
    }
  }, [
    activeVideoJob?.status,
    activeVideoJob?.fullVideoPath,
    activeVideoJob?.shortVideoPath,
    activeVideoJob?.fullInfo,
    activeVideoJob?.shortInfo
  ]);

  useEffect(() => {
    if (activeFlowRun?.status === 'completed') {
      refreshMediaLibrary(false);
    }
  }, [activeFlowRun?.status]);

  useEffect(() => {
    if (activeStoryboard && !useManualStory) {
      setSelectedStoryboardId(activeStoryboard.id);
    }
  }, [activeStoryboard, useManualStory]);

  async function handleStoryFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setUploadedFile({ name: file.name, content });
      setSourceMode('file');
      setUseManualStory(false);
      setStoryLink('');
      const res = await api.importStoryboardFile({
        fileName: file.name,
        content,
        targetDurationSec,
        clipDurationSec,
        style: stylePreset,
        aspectRatio
      });
      if (res?.storyboard) {
        setSelectedStoryboardId(res.storyboard.id);
        setStoryTitle('');
        setStoryText('');
        onStoryboardCreated?.(res.storyboard);
        onToast(`Loaded ${res.storyboard.totalParts}-part storyboard from ${file.name}`);
      }
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function handleBuildEverythingFromLink(e) {
    e.preventDefault();
    const hasUpload = sourceMode === 'file' && Boolean(uploadedFile?.content?.trim());
    const hasLink = sourceMode === 'link' && Boolean(storyLink.trim());
    const hasIdea = sourceMode === 'idea' && Boolean(movieIdea.trim());
    const hasManual = useManualStory && Boolean(storyText.trim());
    if (!hasIdea && !hasUpload && !hasLink && !hasManual) {
      onToast('Give a movie idea, paste a link, upload a storyboard file, or write story text first', 'error');
      return;
    }
    if (renderMode === 'google_flow' && targetSerials.length === 0) {
      onToast('Connect your Android/MuMu device so Google Flow app can run', 'error');
      return;
    }

    const enabledPlatforms = Object.entries(platforms)
      .filter(([, v]) => v)
      .map(([k]) => k);

    setBuildingFromLink(true);
    setMetadata(null);
    try {
      const res = await api.buildVideoFromLink({
        url: hasLink && !hasManual ? storyLink.trim() : '',
        idea: hasIdea && !hasManual ? movieIdea.trim() : '',
        genre: ideaGenre,
        fileName: hasUpload ? uploadedFile.name : '',
        fileContent: hasUpload ? uploadedFile.content : '',
        storyText: hasManual ? storyText.trim() : '',
        title: hasManual ? storyTitle.trim() : '',
        targetDurationSec,
        clipDurationSec,
        shortDurationSec,
        renderMode,
        waitPerPartSec,
        autoTapGenerate: true,
        autoJumpNext,
        autoExtendNext,
        autoRenderFallback,
        style: stylePreset,
        aspectRatio,
        enableSubtitles,
        enableHud,
        motionMode,
        voice,
        youtubeLink,
        facebookLink,
        autoPostAfter,
        serials: targetSerials,
        platforms: enabledPlatforms,
        autoPublish,
        useClipboard
      });

      if (res.storyboard) {
        setSelectedStoryboardId(res.storyboard.id);
        setStoryTitle('');
        setStoryText('');
        setUseManualStory(false);
        onStoryboardCreated?.(res.storyboard);
      }
      if (res.metadata) setMetadata(res.metadata);
      if (res.flowStatus) onRefreshFlowStatus?.();
      if (res.videoJob) onRefreshVideoJob?.();
      onToast(
        renderMode === 'google_flow'
          ? `Opened Google Flow app — generating ${res.storyboard?.totalParts}-part 3D Animation!`
          : `Generating ${res.storyboard?.totalParts}-part Animated Story + TikTok Short!`
      );
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBuildingFromLink(false);
    }
  }

  async function handlePullAndCombineFlowClips() {
    if (targetSerials.length === 0) {
      onToast('Select an online device to pull Google Flow clips from', 'error');
      return;
    }
    setCombiningClips(true);
    try {
      const res = await api.combineFlowClips({
        serial: targetSerials[0],
        storyboardId: selectedStoryboardId || activeStoryboard?.id,
        shortDurationSec,
        renderOptions: { enableSubtitles, enableHud, motionMode, voice, aspectRatio }
      });
      onRefreshVideoJob?.();
      onToast(`Pulled ${res.pulledCount} Google Flow clip(s) — combining with Andrew voiceover!`);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setCombiningClips(false);
    }
  }

  async function handleGenerateMetadata() {
    setGeneratingMeta(true);
    try {
      const selectedSb = storyboards.find((s) => s.id === selectedStoryboardId) || activeStoryboard;
      const res = await api.generateSocialMetadata({
        storyboardId: selectedStoryboardId || undefined,
        title: selectedSb?.title || storyTitle || 'Full 3-Minute Animated Story',
        storyText: selectedSb?.storyText || storyText,
        youtubeLink,
        facebookLink,
        shortDurationSec
      });
      setMetadata(res.metadata);
      onToast('Generated full Title, Description, Tags & TikTok CTA!');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setGeneratingMeta(false);
    }
  }

  async function handleFullUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFull(true);
    try {
      const res = await api.uploadMediaFile(file);
      setFullVideoPath(res.filePath);
      setFullVideoInfo(res.info);
      onToast(`Loaded Full Video: ${file.name}`);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setUploadingFull(false);
      e.target.value = '';
    }
  }

  async function handleShortUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingShort(true);
    try {
      const res = await api.uploadMediaFile(file);
      setShortVideoPath(res.filePath);
      setShortVideoInfo(res.info);
      onToast(`Loaded Short TikTok Video: ${file.name}`);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setUploadingShort(false);
      e.target.value = '';
    }
  }

  async function handleCutShort() {
    if (!fullVideoPath.trim()) {
      onToast('Generate or load a Full Video first', 'error');
      return;
    }
    setCuttingShort(true);
    try {
      const res = await api.makeTikTokShortCut({
        fullVideoPath: fullVideoPath.trim(),
        startSec: shortStartSec,
        durationSec: shortDurationSec,
        vertical9x16
      });
      setShortVideoPath(res.outputPath);
      setShortVideoInfo(res.info);
      onToast(`Created ${shortDurationSec}s TikTok teaser cut!`);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setCuttingShort(false);
    }
  }

  async function handleStartAutoPost() {
    const enabledPlatforms = Object.entries(platforms)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (enabledPlatforms.length === 0) {
      onToast('Select at least one platform (YouTube, Facebook, or TikTok)', 'error');
      return;
    }
    if (targetSerials.length === 0) {
      onToast('Connect/select at least one online ADB device', 'error');
      return;
    }

    let metaToUse = metadata;
    if (!metaToUse) {
      const selectedSb = storyboards.find((s) => s.id === selectedStoryboardId) || activeStoryboard;
      const gen = await api.generateSocialMetadata({
        storyboardId: selectedStoryboardId || undefined,
        title: selectedSb?.title || storyTitle || 'Full 3-Minute Animated Story',
        storyText: selectedSb?.storyText || storyText,
        youtubeLink,
        facebookLink,
        shortDurationSec
      });
      metaToUse = gen.metadata;
      setMetadata(metaToUse);
    }

    try {
      await api.runPublishJob({
        serials: targetSerials,
        platforms: enabledPlatforms,
        fullVideoPath: fullVideoPath.trim(),
        shortVideoPath: shortVideoPath.trim() || fullVideoPath.trim(),
        metadata: metaToUse,
        autoPublish,
        useClipboard
      });
      onRefreshPublishJobs();
      onToast(`Started auto-posting across ${enabledPlatforms.join(', ')}`);
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  function updatePlatformMeta(platform, patch) {
    setMetadata((prev) => ({
      ...prev,
      [platform]: {
        ...(prev?.[platform] || {}),
        ...patch
      }
    }));
  }

  const activeJob = publishJobs?.active?.[0] || null;
  const recentJobs = [...(publishJobs?.active || []), ...(publishJobs?.history || [])].slice(0, 5);

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Share2 className="w-5 h-5 text-cyan-400" />
            Google Flow 3D Animation → Full Story & Social Auto-Poster
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Reads your link, drives <strong className="text-violet-300">Google Flow App</strong> to generate 3D Animation parts, combines them with our{' '}
            <strong className="text-cyan-300">single consistent narrator voice (Andrew)</strong>, and posts Full Video (YouTube & Facebook) + Short Teaser (TikTok).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeJob ? (
            <button
              onClick={() => api.stopAllPublishJobs().then(onRefreshPublishJobs)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Publishing
            </button>
          ) : (
            <button
              disabled={targetSerials.length === 0 || (!fullVideoPath.trim() && !shortVideoPath.trim())}
              onClick={handleStartAutoPost}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 hover:brightness-110 text-white text-xs font-bold shadow-lg shadow-indigo-500/20 cursor-pointer disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Auto-Post on {targetSerials.length} Device(s)
            </button>
          )}
        </div>
      </div>

      {/* HERO: Link -> Google Flow Animation App -> Combine + Consistent Single Voice */}
      <form
        onSubmit={handleBuildEverythingFromLink}
        className="rounded-2xl p-5 bg-gradient-to-br from-violet-500/15 via-slate-900/90 to-cyan-500/10 border border-violet-400/30 space-y-4 shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            1. Movie Idea, Link, or File → Animation via Google Flow App
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center rounded-xl bg-black/45 p-0.5 border border-white/[0.1] text-[11px]">
              <button
                type="button"
                onClick={() => { setSourceMode('idea'); setUseManualStory(false); }}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-all ${
                  sourceMode === 'idea' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Movie Idea (Auto-Story)
              </button>
              <button
                type="button"
                onClick={() => { setSourceMode('link'); setUseManualStory(false); }}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-all ${
                  sourceMode === 'link' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Story / Wiki Link
              </button>
              <button
                type="button"
                onClick={() => { setSourceMode('file'); setUseManualStory(false); }}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-all ${
                  sourceMode === 'file' ? 'bg-violet-500 text-white font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Upload File
              </button>
            </div>
            <span className="text-[11px] text-emerald-200 bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
              <Volume2 className="w-3 h-3" />
              Locked Single Voice: Andrew Neural
            </span>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          {sourceMode === 'idea' && (
            <>
              <input
                type="text"
                value={movieIdea}
                onChange={(e) => {
                  setMovieIdea(e.target.value);
                  if (useManualStory) setUseManualStory(false);
                }}
                placeholder="Type your movie idea (e.g. A stray robot finds a glowing seed in a flooded neon city and climbs toward sunlight...)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/50 border border-cyan-400/35 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <select
                value={ideaGenre}
                onChange={(e) => setIdeaGenre(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-black/50 border border-white/[0.12] text-xs text-cyan-200 shrink-0"
              >
                <option value="adventure">Genre: Adventure</option>
                <option value="comedy">Genre: Cartoon / Comedy</option>
                <option value="sci-fi">Genre: Sci-Fi</option>
                <option value="fantasy">Genre: Fantasy</option>
                <option value="mystery">Genre: Mystery</option>
                <option value="drama">Genre: Emotional Drama</option>
              </select>
            </>
          )}

          {sourceMode === 'link' && (
            <input
              type="url"
              value={storyLink}
              onChange={(e) => {
                setStoryLink(e.target.value);
                if (uploadedFile) setUploadedFile(null);
                if (useManualStory) setUseManualStory(false);
              }}
              placeholder="https://en.wikipedia.org/wiki/Tom_and_Jerry or any story/article link..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/[0.12] text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          )}

          {sourceMode === 'file' && (
            <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/45 border border-violet-400/35 text-xs text-slate-200">
              <FileText className="w-4 h-4 text-violet-300 shrink-0" />
              <span className="truncate flex-1">
                {uploadedFile ? `Selected file: ${uploadedFile.name}` : 'Upload a .txt, .md, .json, .srt, or .csv storyboard/storyline file →'}
              </span>
              {uploadedFile && (
                <button
                  type="button"
                  onClick={() => setUploadedFile(null)}
                  className="text-rose-300 hover:text-rose-200 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          <label className="px-4 py-2.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/35 text-violet-100 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shrink-0">
            <FileText className="w-4 h-4 text-violet-300" />
            Upload .TXT / .JSON Story
            <input
              type="file"
              accept=".txt,.md,.json,.srt,.vtt,.csv,text/plain,application/json"
              onChange={handleStoryFileUpload}
              className="hidden"
            />
          </label>

          {isRunningFlow ? (
            <button
              type="button"
              onClick={() => api.stopFlowRun().then(onRefreshFlowStatus)}
              className="px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Flow ({activeFlowRun.currentPart}/{activeFlowRun.totalParts})
            </button>
          ) : isRenderingVideo ? (
            <button
              type="button"
              onClick={() => api.stopVideoJob().then(onRefreshVideoJob)}
              className="px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Cancel Combine ({activeVideoJob.progress}%)
            </button>
          ) : (
            <button
              type="submit"
              disabled={buildingFromLink}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-400 via-indigo-500 to-cyan-400 hover:brightness-110 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0 shadow-lg shadow-violet-500/20"
            >
              <Clapperboard className="w-4 h-4" />
              {buildingFromLink
                ? 'Reading Link...'
                : renderMode === 'google_flow'
                ? 'Generate Animation in Google Flow'
                : 'Fast Render Local Animation'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Video Generator</span>
            <select
              value={renderMode}
              onChange={(e) => setRenderMode(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
            >
              <option value="google_flow">Google Flow App (AI Animation)</option>
              <option value="instant_render">Fast Local Animation Engine</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Animation Style</span>
            <select
              value={stylePreset}
              onChange={(e) => setStylePreset(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
            >
              {ANIMATION_STYLE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.split(',')[0]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Story Length & Clip Size</span>
            <div className="flex gap-1.5">
              <select
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                className="flex-1 px-2 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
              >
                <option value={60}>1 min</option>
                <option value={120}>2 min</option>
                <option value={180}>3 min</option>
                <option value={240}>4 min</option>
                <option value={300}>5 min</option>
              </select>
              <select
                value={clipDurationSec}
                onChange={(e) => setClipDurationSec(Number(e.target.value))}
                className="w-20 px-2 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
              >
                <option value={5}>5s</option>
                <option value={6}>6s</option>
                <option value={8}>8s</option>
                <option value={10}>10s</option>
                <option value={12}>12s</option>
              </select>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Aspect & Camera Motion</span>
            <div className="flex gap-1.5">
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="flex-1 px-2 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
              >
                <option value="16:9">16:9 Wide</option>
                <option value="9:16">9:16 Vert</option>
                <option value="1:1">1:1 Sq</option>
              </select>
              <select
                value={motionMode}
                onChange={(e) => setMotionMode(e.target.value)}
                className="flex-1 px-2 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
              >
                <option value="cinematic">Full Cinematic</option>
                <option value="dynamic">Dynamic</option>
                <option value="slow">Slow Zoom</option>
                <option value="static">Steady</option>
              </select>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="flex-1 px-2 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
              >
                <option value="auto">Auto Voice</option>
                <option value="km-KH-SreymomNeural">Khmer (F)</option>
                <option value="km-KH-PisethNeural">Khmer (M)</option>
                <option value="en-US-AndrewMultilingualNeural">English (M)</option>
                <option value="en-US-AvaMultilingualNeural">English (F)</option>
                <option value="th-TH-PremwadeeNeural">Thai (F)</option>
                <option value="vi-VN-HoaiMyNeural">Vietnamese (F)</option>
                <option value="zh-CN-XiaoxiaoNeural">Chinese (F)</option>
                <option value="ja-JP-NanamiNeural">Japanese (F)</option>
                <option value="ko-KR-SunHiNeural">Korean (F)</option>
                <option value="fr-FR-DeniseNeural">French (F)</option>
                <option value="es-ES-ElviraNeural">Spanish (F)</option>
                <option value="id-ID-GadisNeural">Indonesian (F)</option>
                <option value="hi-IN-SwaraNeural">Hindi (F)</option>
                <option value="ar-SA-ZariyahNeural">Arabic (F)</option>
              </select>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-center">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Google Flow Wait / Part (sec)</span>
            <input
              type="number"
              min={5}
              max={180}
              value={waitPerPartSec}
              onChange={(e) => setWaitPerPartSec(Math.max(5, Number(e.target.value)))}
              className="w-full px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.1] font-mono text-white"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">YouTube / Facebook CTA Link</span>
            <input
              type="text"
              value={youtubeLink}
              onChange={(e) => setYoutubeLink(e.target.value)}
              placeholder="YouTube URL (optional)"
              className="w-full px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-white"
            />
          </label>

          <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-4 text-[11px] text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSubtitles}
                onChange={(e) => setEnableSubtitles(e.target.checked)}
                className="rounded accent-violet-500"
              />
              Burn Subtitles
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableHud}
                onChange={(e) => setEnableHud(e.target.checked)}
                className="rounded accent-cyan-400"
              />
              Part HUD Badge
            </label>
            <label
              className="flex items-center gap-1.5 cursor-pointer text-cyan-200"
              title="Automatically detects when Google Flow finishes each clip and taps Extend (>>) to jump into the next part"
            >
              <input
                type="checkbox"
                checked={autoJumpNext && autoExtendNext}
                onChange={(e) => {
                  const v = e.target.checked;
                  setAutoJumpNext(v);
                  setAutoExtendNext(v);
                }}
                className="rounded accent-cyan-400"
              />
              Auto-Jump & Extend (&gt;&gt;) Next Part
            </label>
            <label
              className="flex items-center gap-1.5 cursor-pointer text-emerald-200"
              title="Automatically renders a playable Full MP4 + TikTok Short if Google Flow keeps clips in-app cloud instead of saving .mp4 to /sdcard"
            >
              <input
                type="checkbox"
                checked={autoRenderFallback}
                onChange={(e) => setAutoRenderFallback(e.target.checked)}
                className="rounded accent-emerald-400"
              />
              Auto-Render Full MP4 if Flow saves 0 device clips
            </label>
          </div>
        </div>

        <details className="rounded-xl bg-black/30 border border-white/[0.06] px-3 py-2 text-xs">
          <summary className="text-[11px] text-slate-300 cursor-pointer select-none">
            Optional: Paste or edit storyline text directly (instead of link/file)
          </summary>
          <div className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-2">
            <input
              type="text"
              value={storyTitle}
              onChange={(e) => {
                setStoryTitle(e.target.value);
                setUseManualStory(true);
              }}
              placeholder="Custom Story Title"
              className="px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/[0.1] text-xs text-white"
            />
            <textarea
              rows={2}
              value={storyText}
              onChange={(e) => {
                setStoryText(e.target.value);
                setUseManualStory(true);
              }}
              placeholder="Paste custom storyline or scene notes here..."
              className="md:col-span-2 px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/[0.1] text-xs text-slate-100"
            />
          </div>
        </details>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-cyan-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPostAfter}
                onChange={(e) => setAutoPostAfter(e.target.checked)}
                className="rounded accent-cyan-400"
              />
              Auto-Post to YT, FB & TikTok immediately when ready
            </label>
          </div>

          <button
            type="button"
            disabled={targetSerials.length === 0 || combiningClips || isRenderingVideo}
            onClick={handlePullAndCombineFlowClips}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/35 text-emerald-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            {combiningClips
              ? 'Pulling Flow Clips...'
              : 'Pull Saved Google Flow Clips & Combine + Voice'}
          </button>
        </div>

        {/* Live Google Flow App Progress */}
        {activeFlowRun && (
          <div className="rounded-xl bg-violet-950/50 border border-violet-400/30 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-violet-100 font-medium flex items-center gap-2">
                {activeFlowRun.status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-300" />
                ) : activeFlowRun.status === 'completed' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                )}
                {activeFlowRun.stage}
              </span>
              <span className="font-mono text-violet-300">
                Part {activeFlowRun.currentPart}/{activeFlowRun.totalParts}
              </span>
            </div>
          </div>
        )}

        {/* Live Video Combine / Render Progress */}
        {activeVideoJob && (
          <div className="rounded-xl bg-black/45 border border-white/[0.1] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-100 font-medium flex items-center gap-2">
                {activeVideoJob.status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                ) : activeVideoJob.status === 'completed' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                )}
                {activeVideoJob.stage}
              </span>
              <span className="font-mono text-cyan-300">{activeVideoJob.progress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                style={{ width: `${activeVideoJob.progress || 0}%` }}
              />
            </div>
          </div>
        )}
      </form>

      {/* Generated / Ready Video Preview Cards */}
      {(fullVideoPath || shortVideoPath) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {fullVideoPath && (
            <div className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white flex items-center gap-2">
                  <Film className="w-4 h-4 text-indigo-400" />
                  Full Animated Video (YouTube & Facebook)
                </span>
                {fullVideoInfo?.durationSec && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-mono text-[10px]">
                    {fullVideoInfo.durationSec}s · {fullVideoInfo.width}×{fullVideoInfo.height}
                  </span>
                )}
              </div>
              {fullVideoPath.includes('data') && (
                <video
                  controls
                  src={api.mediaStreamUrl(fullVideoPath)}
                  className="w-full max-h-60 rounded-xl bg-black border border-white/[0.08]"
                />
              )}
              <div className="text-[10px] font-mono text-slate-400 truncate">{fullVideoPath}</div>
            </div>
          )}

          {shortVideoPath && (
            <div className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-pink-400" />
                  TikTok 9:16 Short Teaser Only
                </span>
                {shortVideoInfo?.durationSec && (
                  <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-200 font-mono text-[10px]">
                    {shortVideoInfo.durationSec}s · {shortVideoInfo.width}×{shortVideoInfo.height}
                  </span>
                )}
              </div>
              {shortVideoPath.includes('data') && (
                <video
                  controls
                  src={api.mediaStreamUrl(shortVideoPath)}
                  className="w-full max-h-60 rounded-xl bg-black border border-white/[0.08]"
                />
              )}
              <div className="text-[10px] font-mono text-pink-200/80 truncate">{shortVideoPath}</div>
            </div>
          )}
        </div>
      )}

      {/* Generated Videos Library (All Saved MP4 Files on Disk) */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-cyan-400" />
              Saved Generated Videos ({mediaLibrary.files.length} files)
            </div>
            {mediaLibrary.mediaDir && (
              <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                Folder: {mediaLibrary.mediaDir}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => refreshMediaLibrary(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Videos
          </button>
        </div>

        {mediaLibrary.files.length === 0 ? (
          <div className="text-xs text-slate-400 py-1">
            No `.mp4` files saved yet in <code className="text-cyan-300">data/media</code>. Run <strong className="text-violet-300">Generate Animation</strong> or click <strong className="text-emerald-300">Pull Saved Google Flow Clips</strong> after downloading clips in Google Flow.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {mediaLibrary.files.map((f) => (
              <div
                key={f.path}
                className="rounded-xl bg-black/35 border border-white/[0.08] p-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                        f.isShort
                          ? 'bg-pink-500/20 text-pink-200'
                          : 'bg-indigo-500/20 text-indigo-200'
                      }`}
                    >
                      {f.isShort ? 'TikTok Short' : 'Full Video'}
                    </span>
                    <span className="font-medium text-white truncate">{f.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                    {f.sizeMB} MB · {new Date(f.modifiedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (f.isShort) setShortVideoPath(f.path);
                      else setFullVideoPath(f.path);
                      onToast(`Loaded ${f.name}`);
                    }}
                    className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 text-[11px] cursor-pointer"
                  >
                    Select
                  </button>
                  <a
                    href={api.mediaDownloadUrl(f.path)}
                    download={f.name}
                    className="px-2 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-100 text-[11px] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    MP4
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optional Manual Upload / Trim Override */}
      <details className="glass-card rounded-2xl p-4">
        <summary className="text-xs font-medium text-slate-300 cursor-pointer select-none">
          Optional: Use your own local MP4 file or custom short trim instead
        </summary>
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-white">Custom Full Video</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={fullVideoPath}
                onChange={(e) => setFullVideoPath(e.target.value)}
                placeholder="Paste local video path or upload →"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-xs font-mono text-white"
              />
              <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploadingFull ? 'Uploading...' : 'Upload MP4'}
                <input type="file" accept="video/*" onChange={handleFullUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-white">Custom TikTok Short Trim</div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1 text-slate-300">
                Start (s)
                <input
                  type="number"
                  min={0}
                  value={shortStartSec}
                  onChange={(e) => setShortStartSec(Math.max(0, Number(e.target.value)))}
                  className="w-14 px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] font-mono text-white"
                />
              </label>
              <label className="flex items-center gap-1 text-slate-300">
                Length (s)
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={shortDurationSec}
                  onChange={(e) => setShortDurationSec(Math.max(5, Number(e.target.value)))}
                  className="w-14 px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] font-mono text-white"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vertical9x16}
                  onChange={(e) => setVertical9x16(e.target.checked)}
                  className="rounded accent-pink-500"
                />
                9:16
              </label>
              <button
                type="button"
                disabled={!fullVideoPath.trim() || cuttingShort}
                onClick={handleCutShort}
                className="ml-auto px-3 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {cuttingShort ? 'Cutting...' : 'Cut Short'}
              </button>
              <label className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-xs text-slate-200 cursor-pointer">
                {uploadingShort ? '...' : 'Upload Short'}
                <input type="file" accept="video/*" onChange={handleShortUpload} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      </details>

      {/* Auto-Generated Metadata Editor */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            2. Auto-Generated Titles, Descriptions & Tags
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={facebookLink}
              onChange={(e) => setFacebookLink(e.target.value)}
              placeholder="Facebook Page Link (for TikTok CTA)"
              className="px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white"
            />
            <select
              value={selectedStoryboardId}
              onChange={(e) => {
                setSelectedStoryboardId(e.target.value);
                setUseManualStory(false);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-white"
            >
              <option value="">Select Saved Storyboard...</option>
              {storyboards.map((sb) => (
                <option key={sb.id} value={sb.id}>
                  {sb.title} ({sb.totalDurationFormatted})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleGenerateMetadata}
              disabled={generatingMeta}
              className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-cyan-200 text-xs font-semibold cursor-pointer"
            >
              {generatingMeta ? 'Refreshing...' : 'Regenerate Metadata'}
            </button>
          </div>
        </div>

        {metadata ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              { id: 'youtube', label: 'YouTube (Full Video)', accent: 'border-rose-500/35' },
              { id: 'facebook', label: 'Facebook (Full Video)', accent: 'border-blue-500/35' },
              { id: 'tiktok', label: 'TikTok (Short Teaser + Full CTA)', accent: 'border-pink-500/35' }
            ].map((p) => {
              const m = metadata[p.id] || {};
              return (
                <div key={p.id} className={`glass-card rounded-2xl p-3.5 space-y-2 border ${p.accent}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(platforms[p.id])}
                        onChange={(e) => setPlatforms((prev) => ({ ...prev, [p.id]: e.target.checked }))}
                        className="rounded accent-cyan-500"
                      />
                      {p.label}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          `${m.title || ''}\n\n${m.description || ''}\n\n${m.tagsCsv || ''}`
                        );
                        setCopiedKey(p.id);
                        setTimeout(() => setCopiedKey(''), 1200);
                      }}
                      className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === p.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>

                  {p.id !== 'tiktok' && (
                    <input
                      type="text"
                      value={m.title || ''}
                      onChange={(e) => updatePlatformMeta(p.id, { title: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
                    />
                  )}

                  <textarea
                    rows={5}
                    value={m.description || ''}
                    onChange={(e) => updatePlatformMeta(p.id, { description: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-slate-100"
                  />

                  <input
                    type="text"
                    value={m.tagsCsv || ''}
                    onChange={(e) => updatePlatformMeta(p.id, { tagsCsv: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] font-mono text-[11px] text-cyan-200"
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-slate-400 py-2">
            Click <strong className="text-violet-300">Generate Animation in Google Flow</strong> above to launch the Google Flow app (`com.google.android.apps.labs.whisk`), generate all 3D Animation parts, combine them with our consistent single voice, and prepare YouTube, Facebook & TikTok metadata automatically.
          </div>
        )}
      </div>

      {/* Target Devices & Live Auto-Post Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-white">3. Target Devices & Posting Mode</div>
          <div className="flex flex-wrap gap-2">
            {onlineDevices.length === 0 ? (
              <span className="text-xs text-amber-300">No online ADB devices available</span>
            ) : (
              onlineDevices.map((dev) => {
                const checked = targetSerials.includes(dev.serial);
                return (
                  <button
                    type="button"
                    key={dev.serial}
                    onClick={() => onToggleScaleSerial(dev.serial)}
                    className={`px-3 py-1.5 rounded-xl text-xs border cursor-pointer ${
                      checked
                        ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {dev.displayName || dev.serial}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="rounded accent-indigo-500"
              />
              Auto-tap final Upload / Post button
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useClipboard}
                onChange={(e) => setUseClipboard(e.target.checked)}
                className="rounded accent-cyan-500"
              />
              Clipboard Paste for descriptions
            </label>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-semibold text-white">Live Distribution Progress</div>
          {recentJobs.length === 0 ? (
            <div className="text-xs text-slate-500 py-2">
              Once your Google Flow animation is combined, click <strong className="text-cyan-300">Auto-Post</strong> to push and post on YouTube, Facebook, and TikTok.
            </div>
          ) : (
            recentJobs.map((job) => (
              <div key={job.jobId} className="rounded-xl bg-black/35 border border-white/[0.07] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-slate-300">{new Date(job.startedAt).toLocaleTimeString()}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-indigo-500/20 text-indigo-200">
                    {job.status}
                  </span>
                </div>
                {job.devices.map((d) => (
                  <div key={d.serial} className="space-y-1">
                    <div className="text-[11px] font-mono text-cyan-300">{d.serial} · {d.stage}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {d.platforms.map((ps) => (
                        <span
                          key={ps.platform}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] text-[10px] text-slate-200"
                        >
                          {ps.status === 'running' ? (
                            <Loader2 className="w-3 h-3 animate-spin text-cyan-300" />
                          ) : ps.status === 'completed' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          ) : ps.status === 'failed' ? (
                            <XCircle className="w-3 h-3 text-rose-400" />
                          ) : null}
                          {ps.platform}: {ps.message}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
