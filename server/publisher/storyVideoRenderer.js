import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_DIR, probeVideoInfo, resolveFfmpegPath } from './videoProcessor.js';

export const BEST_LOCKED_VOICE = 'en-US-AndrewMultilingualNeural';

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

    await fs.writeFile(
      jobJsonPath,
      JSON.stringify(
        {
          ffmpegPath,
          workDir,
          fullOutPath,
          shortOutPath,
          voice: BEST_LOCKED_VOICE,
          shortDurationSec,
          clipPaths,
          renderOptions: {
            enableSubtitles: renderOptions.enableSubtitles !== false,
            enableHud: renderOptions.enableHud !== false,
            motionMode: renderOptions.motionMode || 'slow',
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
    const pythonCmd = process.env.PYTHON_BIN || 'python';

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
