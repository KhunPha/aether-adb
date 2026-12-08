import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  resolveFfmpegPath,
  probeVideoInfo,
  createTikTokShortCut
} from '../server/publisher/videoProcessor.js';

const execFileAsync = promisify(execFile);

test('bundled ffmpeg trims and converts landscape video into 9:16 TikTok short cut', async () => {
  const ffmpeg = await resolveFfmpegPath();
  assert.ok(ffmpeg, 'Bundled or system ffmpeg should resolve');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-ff-'));
  const fullMp4 = path.join(tmpDir, 'full.mp4');
  const shortMp4 = path.join(tmpDir, 'tiktok_short.mp4');

  try {
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=4:size=640x360:rate=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=4',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-c:a',
        'aac',
        fullMp4
      ],
      { timeout: 30000, windowsHide: true }
    );

    const cut = await createTikTokShortCut(fullMp4, shortMp4, {
      startSec: 1,
      durationSec: 2,
      vertical9x16: true
    });
    assert.equal(cut.durationSec, 2);
    assert.equal(cut.vertical9x16, true);

    const info = await probeVideoInfo(shortMp4);
    assert.equal(info.width, 1080);
    assert.equal(info.height, 1920);
    assert.ok(info.durationSec >= 1.8 && info.durationSec <= 2.3);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
