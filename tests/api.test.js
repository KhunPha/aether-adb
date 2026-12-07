import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/appFactory.js';

function createTestServer() {
  let apps = [{ id: 'yt', name: 'YouTube', packageCandidates: ['com.google.android.youtube'], pinned: true }];
  let workflows = [];
  let storyboards = [];
  let settings = { adbPath: 'adb', defaultFps: 2 };

  const adbClient = {
    adbPath: 'mock-adb',
    logs: [],
    async getVersion() {
      return 'Android Debug Bridge version 1.0.41';
    },
    async getResolution() {
      return { width: 1080, height: 1920 };
    },
    async scroll(serial, direction) {
      return { serial, direction };
    },
    async launchApp(serial, packageName) {
      return { serial, packageName };
    },
    async tap(serial, x, y) {
      return { serial, x, y };
    },
    async getRootStatus() {
      return { uid: '0', adbRoot: true, suAvailable: true, isRooted: true };
    },
    async listFiles(_serial, dirPath) {
      return { path: dirPath, entries: [{ name: 'Movies', path: `${dirPath}/Movies`, type: 'dir' }] };
    }
  };

  const mumuClient = {
    isAvailable: () => false,
    managerPath: null
  };

  const deviceMonitor = {
    async refreshNow() {
      return {
        devices: [{ serial: '127.0.0.1:16384', state: 'device', resolution: { width: 1080, height: 1920 } }],
        mumuInstances: []
      };
    }
  };

  const workflowEngine = {
    listRuns: () => ({ active: [], history: [] }),
    stopRun: () => false,
    stopAllRuns: () => 0,
    startWorkflow: (wf, serials) => ({ runId: 'r1', workflowName: wf.name, serials })
  };

  const autoScroller = {
    active: false,
    getStatus() {
      return { active: this.active ? [{ serial: '127.0.0.1:16384', status: 'running', count: 1 }] : [], runningCount: this.active ? 1 : 0 };
    },
    start() {
      this.active = true;
      return this.getStatus();
    },
    stop() {
      this.active = false;
      return 1;
    }
  };

  const flowRunner = {
    getStatus: () => ({ active: null }),
    stop: () => false
  };

  const store = {
    getApps: async () => apps,
    saveApps: async (next) => {
      apps = next;
      return apps;
    },
    getWorkflows: async () => workflows,
    saveWorkflows: async (next) => {
      workflows = next;
      return workflows;
    },
    getStoryboards: async () => storyboards,
    saveStoryboards: async (next) => {
      storyboards = next;
      return storyboards;
    },
    getSettings: async () => settings,
    saveSettings: async (next) => {
      settings = next;
      return settings;
    }
  };

  const app = createApp({
    adbClient,
    mumuClient,
    deviceMonitor,
    workflowEngine,
    autoScroller,
    flowRunner,
    store
  });
  const server = http.createServer(app);
  return { server };
}

test('Express API endpoints respond cleanly for health, devices, batch actions, and presets', async () => {
  const { server } = createTestServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.adbOk, true);

    const batchRes = await fetch(`${baseUrl}/api/batch/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serials: ['127.0.0.1:16384', 'emulator-5554'],
        action: 'scroll',
        payload: { direction: 'down' }
      })
    });
    assert.equal(batchRes.status, 200);
    const batch = await batchRes.json();
    assert.equal(batch.results.length, 2);
    assert.ok(batch.results.every((r) => r.ok));

    const saveAppRes = await fetch(`${baseUrl}/api/apps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Facebook', packageName: 'com.facebook.katana' })
    });
    assert.equal(saveAppRes.status, 200);
    const savedApp = await saveAppRes.json();
    assert.equal(savedApp.apps.length, 2);

    const rootRes = await fetch(`${baseUrl}/api/devices/127.0.0.1:16384/root`);
    assert.equal(rootRes.status, 200);
    const rootJson = await rootRes.json();
    assert.equal(rootJson.isRooted, true);

    const autoStartRes = await fetch(`${baseUrl}/api/autoscroll/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serials: ['127.0.0.1:16384'], direction: 'down' })
    });
    assert.equal(autoStartRes.status, 200);
    const autoStarted = await autoStartRes.json();
    assert.equal(autoStarted.runningCount, 1);

    const sbRes = await fetch(`${baseUrl}/api/storyboards/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Journey Home',
        storyText: 'Maya crossed the river at sunrise. She reached the ancient gate by noon. Dusk fell as she lit the beacon.',
        targetDurationSec: 180,
        clipDurationSec: 8
      })
    });
    assert.equal(sbRes.status, 200);
    const sbData = await sbRes.json();
    assert.equal(sbData.storyboard.totalParts, 23);
    assert.equal(sbData.storyboard.totalDurationFormatted, '03:04');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
