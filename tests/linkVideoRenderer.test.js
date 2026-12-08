import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { StoryVideoRenderer, detectVoiceForText } from '../server/publisher/storyVideoRenderer.js';
import { generateCohesiveStoryboard } from '../server/storyboard/storyGenerator.js';

test('StoryVideoRenderer generates narrated Full MP4 and 9:16 TikTok Short MP4 from storyboard without video upload', async () => {
  const sb = await generateCohesiveStoryboard({
    title: 'Test Documentary Story',
    storyText:
      'In the early morning mist, explorers set out across the mountain pass. By sunset they discovered an ancient library glowing beneath the ice.',
    targetDurationSec: 30,
    clipDurationSec: 15
  });

  const renderer = new StoryVideoRenderer();
  const finished = new Promise((resolve) => {
    renderer.on('update', (status) => {
      if (status.active && ['completed', 'failed', 'stopped'].includes(status.active.status)) {
        resolve(status.active);
      }
    });
  });

  await renderer.startRender({
    storyboard: sb,
    voice: 'en-US-AndrewMultilingualNeural',
    shortDurationSec: 12
  });

  const finalJob = await finished;
  assert.equal(finalJob.status, 'completed', finalJob.error || finalJob.stage);
  assert.ok(finalJob.fullVideoPath);
  assert.ok(finalJob.shortVideoPath);

  const fullStat = await fs.stat(finalJob.fullVideoPath);
  const shortStat = await fs.stat(finalJob.shortVideoPath);
  assert.ok(fullStat.size > 10000);
  assert.ok(shortStat.size > 10000);
  assert.equal(finalJob.fullInfo.width, 1280);
  assert.equal(finalJob.fullInfo.height, 720);
  assert.equal(finalJob.shortInfo.width, 1080);
  assert.equal(finalJob.shortInfo.height, 1920);

  // Clean up test outputs in data/media
  await fs.rm(finalJob.fullVideoPath, { force: true });
  await fs.rm(finalJob.shortVideoPath, { force: true });
});

test('detectVoiceForText auto-detects Khmer and other languages or respects explicit voice', () => {
  assert.equal(detectVoiceForText('រឿងព្រេងខ្មែរ អំពីប្រាសាទបុរាណ', 'auto'), 'km-KH-SreymomNeural');
  assert.equal(detectVoiceForText('เรื่องราวของนักผจญภัย', 'auto'), 'th-TH-PremwadeeNeural');
  assert.equal(detectVoiceForText('Câu chuyện kỳ diệu về thành phố', 'auto'), 'vi-VN-HoaiMyNeural');
  assert.equal(detectVoiceForText('神秘的古代城堡故事', 'auto'), 'zh-CN-XiaoxiaoNeural');
  assert.equal(detectVoiceForText('Ancient castle in the clouds', 'auto'), 'en-US-AndrewMultilingualNeural');
  assert.equal(detectVoiceForText('Ancient castle in the clouds', 'km-KH-PisethNeural'), 'km-KH-PisethNeural');
});
