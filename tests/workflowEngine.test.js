import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowEngine } from '../server/automation/workflowEngine.js';

function createMockAdb() {
  const calls = [];
  let dumpCount = 0;

  return {
    calls,
    async launchApp(serial, packageName) {
      calls.push({ serial, op: 'launchApp', packageName });
      return { packageName };
    },
    async getResolution(serial) {
      return serial === 'dev-720' ? { width: 720, height: 1280 } : { width: 1080, height: 1920 };
    },
    async tap(serial, x, y) {
      calls.push({ serial, op: 'tap', x, y });
      return { x, y };
    },
    async scroll(serial, direction, opts) {
      calls.push({ serial, op: 'scroll', direction, opts });
      return { direction };
    },
    async inputText(serial, text, opts) {
      calls.push({ serial, op: 'inputText', text, opts });
      return { length: text.length };
    },
    async dumpUiHierarchy(serial) {
      dumpCount++;
      return {
        flatNodes: [
          {
            uid: '0',
            text: 'Search',
            contentDesc: 'Search',
            resourceId: 'com.app:id/search',
            shortId: 'search',
            className: 'android.widget.Button',
            shortClass: 'Button',
            clickable: true,
            enabled: true,
            center: { x: 420, y: 150 }
          }
        ]
      };
    },
    getDumpCount: () => dumpCount
  };
}

test('WorkflowEngine scales execution across multiple devices and resolves percentage taps', async () => {
  const mockAdb = createMockAdb();
  const engine = new WorkflowEngine({ adbClient: mockAdb });

  const workflow = {
    id: 'wf-test',
    name: 'Multi Device Test',
    repeatCount: 1,
    staggerMs: 0,
    steps: [
      { id: '1', type: 'open_app', packageName: 'com.google.android.youtube' },
      { id: '2', type: 'tap_coords', mode: 'percent', xPct: 50, yPct: 50 },
      { id: '3', type: 'tap_element', selector: { text: 'Search' }, timeoutMs: 1000 },
      { id: '4', type: 'tap_element', selector: { text: 'NonExistent' }, timeoutMs: 100, optional: true },
      { id: '5', type: 'scroll', direction: 'down', repeat: 2, delayBetweenMs: 0 },
      { id: '6', type: 'input_text', text: 'music', pressEnter: true }
    ]
  };

  const finishedPromise = new Promise((resolve) => {
    engine.on('update', (evt) => {
      if (evt.event === 'finished') resolve(evt.run);
    });
  });

  engine.startWorkflow(workflow, ['dev-1080', 'dev-720']);
  const finalRun = await finishedPromise;

  assert.equal(finalRun.status, 'completed');
  assert.equal(finalRun.devices.length, 2);
  assert.ok(finalRun.devices.every((d) => d.status === 'completed'));

  // Verify resolution-scaled taps: 50% of 1080x1920 = (540,960), 50% of 720x1280 = (360,640)
  const tap1080 = mockAdb.calls.find((c) => c.serial === 'dev-1080' && c.op === 'tap' && c.x === 540);
  const tap720 = mockAdb.calls.find((c) => c.serial === 'dev-720' && c.op === 'tap' && c.x === 360);
  assert.ok(tap1080);
  assert.equal(tap1080.y, 960);
  assert.ok(tap720);
  assert.equal(tap720.y, 640);
});

test('WorkflowEngine cancels running workflow cleanly on stopRun', async () => {
  const mockAdb = createMockAdb();
  const engine = new WorkflowEngine({ adbClient: mockAdb });

  const workflow = {
    id: 'wf-cancel',
    name: 'Long Wait',
    repeatCount: 1,
    steps: [{ id: 'w1', type: 'wait', minMs: 5000, maxMs: 5000 }]
  };

  const finishedPromise = new Promise((resolve) => {
    engine.on('update', (evt) => {
      if (evt.event === 'finished') resolve(evt.run);
    });
  });

  const started = engine.startWorkflow(workflow, ['dev-1']);
  setTimeout(() => engine.stopRun(started.runId), 40);

  const finalRun = await finishedPromise;
  assert.equal(finalRun.status, 'stopped');
  assert.equal(finalRun.devices[0].status, 'stopped');
});
