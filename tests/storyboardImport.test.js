import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/appFactory.js';
import { parseStoryboardOrStoryFile } from '../server/storyboard/storyboardFileParser.js';
import { FlowRunner } from '../server/storyboard/flowRunner.js';

test('parseStoryboardOrStoryFile parses structured TXT storyboard directly', async () => {
  const txt = `STORYBOARD: Lantern Boy
STYLE: Japanese Anime Feature Film
CHARACTERS: Kai with red scarf

=== PART 1/2 [00:00 - 00:08] (Opening · New Shot) ===
Continuity: Kai enters the glowing gate
Narration: Kai stepped into the lantern-lit alley as gentle snow drifted down.
Google Flow Prompt: Japanese Anime Feature Film, Kai walking past paper lanterns in snow, slow push-in.

=== PART 2/2 [00:08 - 00:16] (Conflict · Extend) ===
Continuity: Matches red scarf from Part 1
Narration: A clockwork owl perched above the rooftop and blinked gold eyes.
Google Flow Prompt: Japanese Anime Feature Film, clockwork owl watching Kai from snowy roof, medium shot.`;

  const sb = await parseStoryboardOrStoryFile({
    fileName: 'lantern_boy.txt',
    content: txt,
    clipDurationSec: 8,
    aspectRatio: '16:9'
  });

  assert.equal(sb.title, 'Lantern Boy');
  assert.equal(sb.totalParts, 2);
  assert.equal(sb.scenes[0].narration.includes('lantern-lit alley'), true);
  assert.equal(sb.scenes[1].googleFlowPrompt.includes('clockwork owl'), true);
});

test('parseStoryboardOrStoryFile converts plain storyline TXT/MD into full multi-part storyboard', async () => {
  const story = `# Cyber Harbor
Mia tuned her hover-skiff beside the neon seawall.
Deep beneath the harbor, ancient turbines hummed back to life for the first time in a century.
Together with her drone Pip, she dove under the illuminated pier to save the floating city.`;

  const sb = await parseStoryboardOrStoryFile({
    fileName: 'cyber_harbor.md',
    content: story,
    targetDurationSec: 40,
    clipDurationSec: 8,
    style: 'Cyberpunk 3D Neon Animation, volumetric rain reflections',
    aspectRatio: '9:16'
  });

  assert.equal(sb.title, 'Cyber Harbor');
  assert.equal(sb.aspectRatio, '9:16');
  assert.equal(sb.totalParts, 5);
  assert.ok(sb.scenes.every((s) => s.googleFlowPrompt.includes('Cyberpunk 3D Neon Animation')));
});

test('parseStoryboardOrStoryFile parses JSON, SRT, and CSV story files', async () => {
  const jsonSb = await parseStoryboardOrStoryFile({
    fileName: 'scenes.json',
    content: JSON.stringify({
      title: 'Solar Fox',
      scenes: [
        { partNumber: 1, narration: 'A sunlit fox leaps across floating stones.' },
        { partNumber: 2, narration: 'It reaches the crystal spire at twilight.' }
      ]
    }),
    clipDurationSec: 6
  });
  assert.equal(jsonSb.title, 'Solar Fox');
  assert.equal(jsonSb.totalParts, 2);
  assert.equal(jsonSb.clipDurationSec, 6);

  const srtSb = await parseStoryboardOrStoryFile({
    fileName: 'dialogue.srt',
    content: `1
00:00:00,000 --> 00:00:04,000
Long ago, the desert bloomed overnight.

2
00:00:04,500 --> 00:00:09,000
Nomads followed the azure river into the canyon.`,
    targetDurationSec: 32,
    clipDurationSec: 8
  });
  assert.equal(srtSb.totalParts, 4);
  assert.ok(srtSb.storyText.includes('azure river'));

  const csvSb = await parseStoryboardOrStoryFile({
    fileName: 'beats.csv',
    content: `part,act,narration,prompt
1,Intro,"Opening scene in cloudy mountains","3D Pixar-style Cinematic Animation, mountain dawn"
2,Finale,"The bell rings across the valley","3D Pixar-style Cinematic Animation, golden temple"`,
    clipDurationSec: 10
  });
  assert.equal(csvSb.totalParts, 2);
  assert.equal(csvSb.scenes[0].act, 'Intro');
  assert.ok(csvSb.scenes[1].googleFlowPrompt.includes('golden temple'));
});

test('FlowRunner falls back from failed clipboard paste to inputText and taps newly-enabled Generate', async () => {
  let editText = '';
  const tapped = [];

  const mockAdb = {
    async dumpUiHierarchy() {
      const canGenerate = editText.trim().length > 0;
      return {
        flatNodes: [
          {
            uid: '1',
            text: '',
            contentDesc: 'Video',
            className: 'android.widget.RadioButton',
            shortClass: 'RadioButton',
            clickable: true,
            checked: true,
            enabled: true,
            rect: { x: 122, y: 1226, width: 152, height: 72 },
            center: { x: 198, y: 1262 }
          },
          {
            uid: '2',
            text: editText,
            contentDesc: '',
            className: 'android.widget.EditText',
            shortClass: 'EditText',
            clickable: true,
            editable: true,
            enabled: true,
            rect: { x: 34, y: 1358, width: 832, height: 96 },
            center: { x: 450, y: 1406 }
          },
          {
            uid: '3',
            text: '',
            contentDesc: 'Generate',
            className: 'android.widget.Button',
            shortClass: 'Button',
            clickable: canGenerate,
            editable: false,
            enabled: canGenerate,
            rect: { x: 754, y: 1454, width: 96, height: 96 },
            center: { x: 802, y: 1502 }
          }
        ]
      };
    },
    async tap(_s, x, y) {
      tapped.push({ x, y });
      return { x, y };
    },
    async keyevent() {
      return {};
    },
    async runShell() {
      return { stdout: '', stderr: '' };
    },
    async pasteText() {
      // Simulate Whisk Flutter EditText ignoring KEYCODE_PASTE
      return { pasted: true };
    },
    async inputText(_s, txt) {
      editText = txt;
      return { length: txt.length };
    }
  };

  const runner = new FlowRunner({ adbClient: mockAdb });
  const res = await runner.writeScenePromptToDevice('dev-1', '[Part 1/2] Animated owl flying', {
    useClipboard: true,
    autoTapGenerate: true,
    ensureComposer: false,
    clearFirst: false
  });

  assert.equal(res.inputVerified, true);
  assert.equal(res.generateTapped, true);
  assert.equal(editText, '(Part 1/2) Animated owl flying');
  assert.ok(tapped.some((p) => p.x === 802 && p.y === 1502));
});

test('POST /api/publish/build-from-link uses newly fetched URL story instead of stale title or storyText', async () => {
  const storyHtml = `<!doctype html><html><head><title>Tom and Jerry</title></head><body><article><h1>Tom and Jerry</h1><p>Tom is a determined house cat and Jerry is a clever brown mouse who outsmarts every trap across classic cartoon episodes.</p><p>Their slapstick chases through cozy living rooms, kitchens, and sunny backyards became beloved animation history.</p></article></body></html>`;
  const fakeSite = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(storyHtml);
  });
  await new Promise((resolve) => fakeSite.listen(0, '127.0.0.1', resolve));
  const sitePort = fakeSite.address().port;

  let savedBoards = [];
  const app = createApp({
    adbClient: { logs: [], setAdbPath() {} },
    mumuClient: { isAvailable: () => false, setManagerPath() {} },
    deviceMonitor: { async refreshNow() { return { devices: [] }; } },
    workflowEngine: {},
    autoScroller: {},
    flowRunner: null,
    socialPublisher: null,
    storyVideoRenderer: {
      async startRender() {
        return { active: { jobId: 'test-render-1', status: 'running' } };
      },
      on() {},
      off() {}
    },
    store: {
      async getSettings() { return {}; },
      async getStoryboards() { return savedBoards; },
      async saveStoryboards(list) { savedBoards = list; }
    }
  });

  const apiSrv = http.createServer(app);
  await new Promise((resolve) => apiSrv.listen(0, '127.0.0.1', resolve));
  const apiPort = apiSrv.address().port;

  try {
    const resp = await fetch(`http://127.0.0.1:${apiPort}/api/publish/build-from-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: `http://127.0.0.1:${sitePort}/Tom_and_Jerry`,
        title: 'Pol Pot',
        storyText: 'Pol Pot old stale story text that must not override the new URL',
        renderMode: 'instant_render',
        targetDurationSec: 32,
        clipDurationSec: 8
      })
    });
    const data = await resp.json();
    assert.equal(resp.status, 200);
    assert.equal(data.storyboard.title, 'Tom and Jerry');
    assert.ok(!JSON.stringify(data.storyboard).includes('Pol Pot'));
    assert.ok(data.storyboard.scenes.some((s) => s.googleFlowPrompt.includes('Tom')));
  } finally {
    await new Promise((r) => apiSrv.close(r));
    await new Promise((r) => fakeSite.close(r));
  }
});
