import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MEDIA_DIR = path.resolve(import.meta.dirname, '../../data/media');

async function exists(p) {
  try {
    const stat = await fs.stat(p);
    return stat.isFile();
  } catch {
    return false;
  }
}

export async function resolveFfmpegPath() {
  try {
    const mod = await import('@ffmpeg-installer/ffmpeg');
    const candidate = mod?.default?.path || mod?.path;
    if (candidate && (await exists(candidate))) return candidate;
  } catch {
    // Fallback to manual platform checks
  }

  const platformDirs = [
    ['win32-x64', 'ffmpeg.exe'],
    ['linux-x64', 'ffmpeg'],
    ['linux-arm64', 'ffmpeg'],
    ['darwin-x64', 'ffmpeg'],
    ['darwin-arm64', 'ffmpeg']
  ];
  for (const [dir, bin] of platformDirs) {
    const bundled = path.resolve(import.meta.dirname, `../../node_modules/@ffmpeg-installer/${dir}/${bin}`);
    if (await exists(bundled)) return bundled;
  }

  const tool = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(tool, [process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'], {
      timeout: 3000
    });
    const first = String(stdout)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (first && (await exists(first))) return first;
  } catch {
    // not on PATH
  }
  return null;
}

export async function probeVideoInfo(videoPath) {
  const ffmpeg = await resolveFfmpegPath();
  if (!ffmpeg) {
    return { durationSec: null, width: null, height: null, ffmpegAvailable: false };
  }
  try {
    await execFileAsync(ffmpeg, ['-i', videoPath], { timeout: 10000, windowsHide: true });
    return { durationSec: null, width: null, height: null, ffmpegAvailable: true };
  } catch (err) {
    const stderr = String(err.stderr || err.message || '');
    const durMatch = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    let durationSec = null;
    if (durMatch) {
      durationSec =
        Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
    }
    const resMatch = stderr.match(/Video:.*?,\s*(\d{2,5})x(\d{2,5})\b/);
    return {
      durationSec: durationSec !== null ? Number(durationSec.toFixed(1)) : null,
      width: resMatch ? Number(resMatch[1]) : null,
      height: resMatch ? Number(resMatch[2]) : null,
      ffmpegAvailable: true
    };
  }
}

export async function createTikTokShortCut(
  inputPath,
  outputPath,
  { startSec = 0, durationSec = 45, vertical9x16 = false } = {}
) {
  const ffmpeg = await resolveFfmpegPath();
  if (!ffmpeg) {
    throw new Error('FFmpeg binary is not available to trim the TikTok short video');
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const ss = Math.max(0, Number(startSec) || 0);
  const t = Math.max(2, Math.min(180, Number(durationSec) || 45));

  if (!vertical9x16) {
    try {
      await execFileAsync(
        ffmpeg,
        [
          '-y',
          '-ss',
          String(ss),
          '-i',
          inputPath,
          '-t',
          String(t),
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          outputPath
        ],
        { timeout: 120000, windowsHide: true }
      );
      return { outputPath, startSec: ss, durationSec: t, vertical9x16: false, mode: 'stream-copy' };
    } catch {
      // Fallback to clean re-encode below
    }
  }

  const vf = vertical9x16
    ? 'split[bg][fg];[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[b];[fg]scale=1080:-2:force_original_aspect_ratio=decrease[f];[b][f]overlay=(W-w)/2:(H-h)/2'
    : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  await execFileAsync(
    ffmpeg,
    [
      '-y',
      '-ss',
      String(ss),
      '-i',
      inputPath,
      '-t',
      String(t),
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '22',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outputPath
    ],
    { timeout: 180000, windowsHide: true }
  );

  return { outputPath, startSec: ss, durationSec: t, vertical9x16, mode: 'transcode' };
}

export async function mergeClipsToFullVideo(clipPaths, outputPath) {
  const ffmpeg = await resolveFfmpegPath();
  if (!ffmpeg) {
    throw new Error('FFmpeg binary is not available to merge video clips');
  }
  if (!Array.isArray(clipPaths) || clipPaths.length === 0) {
    throw new Error('At least one clip path is required');
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const listFile = `${outputPath}.concat.txt`;
  const listContent = clipPaths
    .map((p) => `file '${String(p).replace(/'/g, "'\\''")}'`)
    .join('\n');
  await fs.writeFile(listFile, listContent, 'utf8');

  try {
    try {
      await execFileAsync(
        ffmpeg,
        ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', outputPath],
        { timeout: 180000, windowsHide: true }
      );
      return { outputPath, clipCount: clipPaths.length, mode: 'concat-copy' };
    } catch {
      await execFileAsync(
        ffmpeg,
        [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listFile,
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '22',
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          outputPath
        ],
        { timeout: 240000, windowsHide: true }
      );
      return { outputPath, clipCount: clipPaths.length, mode: 'concat-transcode' };
    }
  } finally {
    await fs.rm(listFile, { force: true }).catch(() => {});
  }
}
