import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_DIR, probeVideoInfo, resolveFfmpegPath } from './videoProcessor.js';

export const BEST_LOCKED_VOICE = 'en-US-AndrewMultilingualNeural';

export const VOICE_PRESETS = [
  { id: 'auto', label: 'Auto (Match Video / Text Language)' },
  { id: 'km-KH-SreymomNeural', label: 'Khmer — Sreymom (Female)' },
  { id: 'km-KH-PisethNeural', label: 'Khmer — Piseth (Male)' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'English — Andrew (Male)' },
  { id: 'en-US-AvaMultilingualNeural', label: 'English — Ava (Female)' },
  { id: 'th-TH-PremwadeeNeural', label: 'Thai — Premwadee (Female)' },
  { id: 'th-TH-NiwatNeural', label: 'Thai — Niwat (Male)' },
  { id: 'vi-VN-HoaiMyNeural', label: 'Vietnamese — HoaiMy (Female)' },
  { id: 'vi-VN-NamMinhNeural', label: 'Vietnamese — NamMinh (Male)' },
  { id: 'zh-CN-XiaoxiaoNeural', label: 'Chinese — Xiaoxiao (Female)' },
  { id: 'ja-JP-NanamiNeural', label: 'Japanese — Nanami (Female)' },
  { id: 'ko-KR-SunHiNeural', label: 'Korean — SunHi (Female)' },
  { id: 'fr-FR-DeniseNeural', label: 'French — Denise (Female)' },
  { id: 'es-ES-ElviraNeural', label: 'Spanish — Elvira (Female)' },
  { id: 'id-ID-GadisNeural', label: 'Indonesian — Gadis (Female)' },
  { id: 'hi-IN-SwaraNeural', label: 'Hindi — Swara (Female)' },
  { id: 'ar-SA-ZariyahNeural', label: 'Arabic — Zariyah (Female)' }
];

export function detectVoiceForText(text = '', preferredVoice = 'auto') {
  const pref = String(preferredVoice || 'auto').trim();
  if (pref && pref !== 'auto') {
    return pref;
  }
  const sample = String(text || '');
  if (/[\u1780-\u17FF]/.test(sample)) return 'km-KH-SreymomNeural';
  if (/[\u0E00-\u0E7F]/.test(sample)) return 'th-TH-PremwadeeNeural';
  if (/[\u3040-\u30FF]/.test(sample)) return 'ja-JP-NanamiNeural';
  if (/[\uAC00-\uD7AF]/.test(sample)) return 'ko-KR-SunHiNeural';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh-CN-XiaoxiaoNeural';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar-SA-ZariyahNeural';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi-IN-SwaraNeural';
  if (/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(sample)) {
    return 'vi-VN-HoaiMyNeural';
  }
  return BEST_LOCKED_VOICE;
}

export class StoryVideoRenderer extends EventEmitter {
  constructor() {
    super();
    this.activeJob = null;
  }

  getStatus() {
    if (!this.activeJob) return { active: null };
    return {
      active: {
        jobId: this.activeJob.jobId,
        title: this.activeJob.title,
        status: this.activeJob.status,
        progress: this.activeJob.progress,
        stage: this.activeJob.stage,
        fullVideoPath: this.activeJob.fullVideoPath,
        shortVideoPath: this.activeJob.shortVideoPath,
        fullInfo: this.activeJob.fullInfo,
        shortInfo: this.activeJob.shortInfo,
        error: this.activeJob.error
      }
    };
  }

  stop() {
    if (!this.activeJob) return false;
    this.activeJob.cancelled = true;
    try {
      this.activeJob.child?.kill();
    } catch {
      // ignore
    }
    return true;
  }

  async startRender({
    storyboard,
    clipPaths = [],
    shortDurationSec = 42,
    renderOptions = {}
  }) {
    if (!storyboard || !Array.isArray(storyboard.scenes) || storyboard.scenes.length === 0) {
      throw new Error('Storyboard with scenes is required to generate video');
    }

    const ffmpegPath = await resolveFfmpegPath();
    if (!ffmpegPath) {
      throw new Error('FFmpeg binary not found');
    }

    if (this.activeJob && this.activeJob.status === 'running') {
      this.stop();
    }

    const jobId = `vgen-${Date.now()}`;
    const safeSlug = String(storyboard.title || 'story')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32) || 'story';

    await fs.mkdir(MEDIA_DIR, { recursive: true });
    const workDir = path.join(MEDIA_DIR, `_work_${jobId}`);
    await fs.mkdir(workDir, { recursive: true });

    const fullOutPath = path.join(MEDIA_DIR, `${safeSlug}_Full_${jobId}.mp4`);
    const shortOutPath = path.join(MEDIA_DIR, `${safeSlug}_TikTokShort_${jobId}.mp4`);
    const jobJsonPath = path.join(workDir, 'job.json');

    const sampleText = [
      storyboard.title,
      storyboard.storyText,
      storyboard.scenes?.[0]?.narration
    ]
      .filter(Boolean)
      .join(' ');
    const resolvedVoice = detectVoiceForText(sampleText, renderOptions.voice || 'auto');

    await fs.writeFile(
      jobJsonPath,
      JSON.stringify(
        {
          ffmpegPath,
          workDir,
          fullOutPath,
          shortOutPath,
          voice: resolvedVoice,
          shortDurationSec,
          clipPaths,
          renderOptions: {
            enableSubtitles: renderOptions.enableSubtitles !== false,
            enableHud: renderOptions.enableHud !== false,
            motionMode: renderOptions.motionMode || 'cinematic',
            voice: resolvedVoice,
            aspectRatio: storyboard.aspectRatio || renderOptions.aspectRatio || '16:9',
            styleLabel: String(storyboard.style || '3D Animation').split(',')[0].trim()
          },
          storyboard
        },
        null,
        2
      ),
      'utf8'
    );

    const scriptPath = path.resolve(import.meta.dirname, '../../scripts/render_story_video.py');
    const venvPython = path.resolve(
      import.meta.dirname,
      process.platform === 'win32' ? '../../.venv/Scripts/python.exe' : '../../.venv/bin/python3'
    );
    let pythonCmd = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
    if (!process.env.PYTHON_BIN) {
      try {
        const st = await fs.stat(venvPython);
        if (st.isFile()) pythonCmd = venvPython;
      } catch {
        // use system python
      }
    }

    const state = {
      jobId,
      title: storyboard.title || 'Story Video',
      status: 'running',
      progress: 2,
      stage: 'Starting video synthesis...',
      fullVideoPath: '',
      shortVideoPath: '',
      fullInfo: null,
      shortInfo: null,
      error: null,
      cancelled: false,
      child: null
    };
    this.activeJob = state;
    this.emit('update', this.getStatus());

    const child = spawn(pythonCmd, [scriptPath, jobJsonPath], {
      windowsHide: true
    });
    state.child = child;

    let stdoutBuf = '';
    let stderrBuf = '';

    child.stdout.on('data', (chunk) => {
      stdoutBuf += String(chunk);
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const clean = line.trim();
        if (!clean) continue;
        try {
          const msg = JSON.parse(clean);
          if (msg.type === 'progress') {
            state.progress = msg.progress ?? state.progress;
            state.stage = msg.stage ?? state.stage;
            if (msg.fullVideoPath) state.fullVideoPath = msg.fullVideoPath;
            if (msg.shortVideoPath) state.shortVideoPath = msg.shortVideoPath;
            this.emit('update', this.getStatus());
          }
        } catch {
          // ignore non-JSON debug output
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf = (stderrBuf + String(chunk)).slice(-2000);
    });

    child.on('exit', async (code) => {
      try {
        if (state.cancelled) {
          state.status = 'stopped';
          state.stage = 'Video generation cancelled';
        } else if (code === 0) {
          state.fullVideoPath = fullOutPath;
          state.shortVideoPath = shortOutPath;
          state.fullInfo = await probeVideoInfo(fullOutPath).catch(() => null);
          state.shortInfo = await probeVideoInfo(shortOutPath).catch(() => null);
          state.progress = 100;
          state.status = 'completed';
          state.stage = `Generated Full Video (${state.fullInfo?.durationSec || '?'}s) + TikTok Short (${
            state.shortInfo?.durationSec || '?'
          }s)`;
        } else {
          state.status = 'failed';
          state.error = stderrBuf.trim() || `Video renderer exited with code ${code}`;
          state.stage = `Failed: ${state.error}`;
        }
      } finally {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
        this.emit('update', this.getStatus());
      }
    });

    return this.getStatus();
  }
}
