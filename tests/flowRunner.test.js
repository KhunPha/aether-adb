import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { FlowRunner } from '../server/storyboard/flowRunner.js';
import { generateCohesiveStoryboard } from '../server/storyboard/storyGenerator.js';
import { StoryVideoRenderer } from '../server/publisher/storyVideoRenderer.js';
import { resolveFfmpegPath } from '../server/publisher/videoProcessor.js';

const execFileAsync = promisify(execFile);

test('generateCohesiveStoryboard defaults to 3D Animation style', async () => {
  const sb = await generateCohesiveStoryboard({
    title: 'Sky Castle',
    storyText: 'Ariana flew her brass airship above the clouds to reach the floating island.',
    targetDurationSec: 32,
    clipDurationSec: 8
  });
  assert.ok(sb.style.includes('Animation'));
  assert.ok(sb.scenes[0].googleFlowPrompt.includes('Animation'));
});

test('FlowRunner navigates Google Flow Whisk UI (New -> Create -> Video -> EditText -> Generate)', async () => {
  let screenState = 'home';
  const tapped = [];
  const typed = [];

  const mockAdb = {
    async launchApp() {
      return { packageName: 'com.google.android.apps.labs.whisk', mode: 'am-start' };
    },
    async dumpUiHierarchy() {
      if (screenState === 'home') {
        return {
          flatNodes: [
            {
              uid: '1',
              text: '',
              contentDesc: 'New',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              editable: false,
              enabled: true,
              rect: { x: 678, y: 648, width: 190, height: 96 },
              center: { x: 773, y: 696 }
            }
          ]
        };
      }
      if (screenState === 'project') {
        return {
          flatNodes: [
            {
              uid: '2',
              text: '',
              contentDesc: 'Create',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              editable: false,
              enabled: true,
              rect: { x: 334, y: 1430, width: 232, height: 128 },
              center: { x: 450, y: 1494 }
            }
          ]
        };
      }
      return {
        flatNodes: [
          {
            uid: '3',
            text: '',
            contentDesc: 'Video',
            className: 'android.widget.RadioButton',
            shortClass: 'RadioButton',
            clickable: true,
            editable: false,
            enabled: true,
            rect: { x: 122, y: 1226, width: 152, height: 72 },
            center: { x: 198, y: 1262 }
          },
          {
            uid: '4',
            text: '',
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
            uid: '5',
            text: '',
            contentDesc: 'Generate',
            className: 'android.widget.Button',
            shortClass: 'Button',
            clickable: false,
            editable: false,
            enabled: true,
            rect: { x: 754, y: 1454, width: 96, height: 96 },
            center: { x: 802, y: 1502 }
          }
        ]
      };
    },
    async tap(_s, x, y) {
      tapped.push({ x, y });
      if (x === 773 && y === 696) screenState = 'project';
      else if (x === 450 && y === 1494) screenState = 'composer';
      return { x, y };
    },
    async keyevent() {
      return {};
    },
    async runShell() {
      return { stdout: '', stderr: '' };
    },
    async pasteText(_s, text) {
      typed.push(text);
      return { pasted: true };
    }
  };

  const runner = new FlowRunner({ adbClient: mockAdb });
  const res = await runner.writeScenePromptToDevice('dev-1', '3D Animation hero flying', {
    clearFirst: false,
    useClipboard: true,
    autoTapGenerate: true,
    ensureComposer: true
  });

  assert.equal(res.ok, true);
  assert.equal(res.usedUiSelector, true);
  assert.deepEqual(typed, ['3D Animation hero flying']);
  // Verify sequence: New -> Create -> Video -> EditText -> Generate
  assert.ok(tapped.some((p) => p.x === 773 && p.y === 696));
  assert.ok(tapped.some((p) => p.x === 450 && p.y === 1494));
  assert.ok(tapped.some((p) => p.x === 198 && p.y === 1262));
  assert.ok(tapped.some((p) => p.x === 450 && p.y === 1406));
  assert.ok(tapped.some((p) => p.x === 802 && p.y === 1502));
});

test('StoryVideoRenderer combines Google Flow clips with single consistent voice into Full + TikTok Short MP4', async () => {
  const ffmpeg = await resolveFfmpegPath();
  assert.ok(ffmpeg);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-flow-combine-'));
  const clip1 = path.join(tmpDir, 'flow_part1.mp4');
  await execFileAsync(
    ffmpeg,
    ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=3:size=640x360:rate=24', '-c:v', 'libx264', '-preset', 'ultrafast', clip1],
    { timeout: 30000, windowsHide: true }
  );

  try {
    const sb = await generateCohesiveStoryboard({
      title: 'Flow Combined Test',
      storyText: 'An animated hero stepped through the glowing doorway.',
      targetDurationSec: 16,
      clipDurationSec: 8
    });

    const renderer = new StoryVideoRenderer();
    const done = new Promise((resolve) => {
      renderer.on('update', (st) => {
        if (st.active && ['completed', 'failed', 'stopped'].includes(st.active.status)) {
          resolve(st.active);
        }
      });
    });

    await renderer.startRender({
      storyboard: sb,
      clipPaths: [clip1],
      shortDurationSec: 10
    });

    const job = await done;
    assert.equal(job.status, 'completed', job.error || job.stage);
    assert.equal(job.fullInfo.width, 1280);
    assert.equal(job.fullInfo.height, 720);
    assert.equal(job.shortInfo.width, 1080);
    assert.equal(job.shortInfo.height, 1920);

    await fs.rm(job.fullVideoPath, { force: true });
    await fs.rm(job.shortVideoPath, { force: true });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('FlowRunner auto-jumps into next part via Extend (>>) and downloads clip via More options', async () => {
  let screen = 'composer';
  let editText = '';
  const taps = [];
  const promptsWritten = [];

  const mockAdb = {
    async launchApp() {
      return { packageName: 'com.google.android.apps.labs.whisk', mode: 'am-start' };
    },
    async dumpUiHierarchy() {
      if (screen === 'composer' || screen === 'extend_composer') {
        const canGen = editText.trim().length > 0;
        return {
          flatNodes: [
            ...(screen === 'composer'
              ? [
                  {
                    uid: 'v',
                    contentDesc: 'Video',
                    className: 'android.widget.RadioButton',
                    shortClass: 'RadioButton',
                    clickable: true,
                    checked: true,
                    enabled: true,
                    rect: { x: 122, y: 1226, width: 152, height: 72 },
                    center: { x: 198, y: 1262 }
                  }
                ]
              : []),
            {
              uid: 'e',
              text: editText,
              contentDesc: '',
              className: 'android.widget.EditText',
              shortClass: 'EditText',
              clickable: true,
              focused: true,
              enabled: true,
              rect: { x: 34, y: 1358, width: 832, height: 96 },
              center: { x: 450, y: 1406 }
            },
            {
              uid: 'g',
              contentDesc: 'Generate',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: canGen,
              enabled: canGen,
              rect: { x: 754, y: 1454, width: 96, height: 96 },
              center: { x: 802, y: 1502 }
            }
          ]
        };
      }
      if (screen === 'project_with_clip') {
        return {
          flatNodes: [
            {
              uid: 't1',
              contentDesc: 'Lantern hero clip 1, 1 item',
              className: 'android.view.View',
              shortClass: 'View',
              clickable: true,
              enabled: true,
              bounds: [0, 192, 448, 988],
              rect: { x: 0, y: 192, width: 448, height: 796 },
              center: { x: 224, y: 590 }
            },
            {
              uid: 'c1',
              contentDesc: 'Create',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              enabled: true,
              rect: { x: 334, y: 1430, width: 232, height: 128 },
              center: { x: 450, y: 1494 }
            }
          ]
        };
      }
      if (screen === 'clip_detail') {
        return {
          flatNodes: [
            {
              uid: 'more',
              contentDesc: 'More options',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              enabled: true,
              rect: { x: 756, y: 72, width: 96, height: 96 },
              center: { x: 804, y: 120 }
            },
            {
              uid: 'ext',
              contentDesc: 'Extend',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              enabled: true,
              rect: { x: 458, y: 1464, width: 410, height: 112 },
              center: { x: 660, y: 1510 }
            }
          ]
        };
      }
      if (screen === 'more_menu') {
        return {
          flatNodes: [
            {
              uid: 'dl',
              contentDesc: 'Download',
              text: '',
              className: 'android.widget.Button',
              shortClass: 'Button',
              clickable: true,
              enabled: true,
              rect: { x: 451, y: 520, width: 353, height: 80 },
              center: { x: 627, y: 560 }
            }
          ]
        };
      }
      return { flatNodes: [] };
    },
    async tap(_s, x, y) {
      taps.push({ screen, x, y });
      if ((screen === 'composer' || screen === 'extend_composer') && x === 802 && y === 1502) {
        promptsWritten.push(editText);
        editText = '';
        screen = 'project_with_clip';
      } else if (screen === 'project_with_clip' && x === 224) {
        screen = 'clip_detail';
      } else if (screen === 'clip_detail' && x === 804 && y === 120) {
        screen = 'more_menu';
      } else if (screen === 'more_menu' && x === 627 && y === 560) {
        screen = 'clip_detail';
      } else if (screen === 'clip_detail' && x === 660 && y === 1510) {
        screen = 'extend_composer';
      }
      return { x, y };
    },
    async keyevent() {
      return {};
    },
    async runShell() {
      return { stdout: '', stderr: '' };
    },
    async inputText(_s, text) {
      editText = text;
      return { length: text.length };
    }
  };

  const runner = new FlowRunner({ adbClient: mockAdb });
  const done = new Promise((resolve) => {
    runner.on('update', (st) => {
      if (st.active && ['completed', 'failed', 'stopped'].includes(st.active.status)) {
        resolve(st.active);
      }
    });
  });

  runner.startStoryboardRun({
    serial: 'dev-1',
    storyboard: {
      id: 'sb-ext',
      totalParts: 2,
      scenes: [
        { id: 's1', partNumber: 1, timecode: '00:00 - 00:08', googleFlowPrompt: 'Part 1 opening prompt' },
        { id: 's2', partNumber: 2, timecode: '00:08 - 00:16', googleFlowPrompt: 'Part 2 extend prompt' }
      ]
    },
    openFlowFirst: true,
    autoTapGenerate: true,
    autoDownloadClips: true,
    autoJumpNext: true,
    autoExtendNext: true,
    waitPerPartSec: 4
  });

  const result = await done;
  assert.equal(result.status, 'completed');
  assert.deepEqual(promptsWritten, ['Part 1 opening prompt', 'Part 2 extend prompt']);
  // Verify clip detail Download + Extend were tapped between Part 1 and Part 2
  assert.ok(taps.some((t) => t.screen === 'more_menu' && t.x === 627 && t.y === 560));
  assert.ok(taps.some((t) => t.screen === 'clip_detail' && t.x === 660 && t.y === 1510));
});
