import http from 'node:http';
import { WebSocketServer } from 'ws';
import { readJsonStore, writeJsonStore } from './store/jsonStore.js';
import { getDefaultApps, getDefaultSettings, getDefaultWorkflows } from './automation/defaults.js';
import { resolveAdbPath, resolveMuMuManagerPath } from './adb/adbPath.js';
import { AdbClient } from './adb/adbClient.js';
import { MuMuClient } from './adb/mumuClient.js';
import { DeviceMonitor } from './adb/deviceMonitor.js';
import { WorkflowEngine } from './automation/workflowEngine.js';
import { AutoScroller } from './automation/autoScroller.js';
import { FlowRunner } from './storyboard/flowRunner.js';
import { SocialPublisher } from './publisher/socialPublisher.js';
import { StoryVideoRenderer } from './publisher/storyVideoRenderer.js';
import { GoogleAiManager } from './googleAi/googleAiManager.js';
import { createApp } from './appFactory.js';

const PORT = Number(process.env.PORT || 3456);

const store = {
  getApps: () => readJsonStore('apps', getDefaultApps),
  saveApps: (apps) => writeJsonStore('apps', apps),
  getWorkflows: () => readJsonStore('workflows', getDefaultWorkflows),
  saveWorkflows: (workflows) => writeJsonStore('workflows', workflows),
  getStoryboards: () => readJsonStore('storyboards', () => []),
  saveStoryboards: (storyboards) => writeJsonStore('storyboards', storyboards),
  getSettings: () => readJsonStore('settings', getDefaultSettings),
  saveSettings: (settings) => writeJsonStore('settings', settings)
};

async function main() {
  const settings = await store.getSettings();
  const adbPath = await resolveAdbPath(settings.adbPath);
  const mumuManagerPath = await resolveMuMuManagerPath(settings.mumuManagerPath);

  const adbClient = new AdbClient({ adbPath });
  const mumuClient = new MuMuClient({ managerPath: mumuManagerPath });
  const deviceMonitor = new DeviceMonitor({
    adbClient,
    mumuClient,
    getSettings: store.getSettings
  });
  const workflowEngine = new WorkflowEngine({ adbClient });
  const autoScroller = new AutoScroller({ adbClient });
  const flowRunner = new FlowRunner({ adbClient });
  const socialPublisher = new SocialPublisher({ adbClient });
  const storyVideoRenderer = new StoryVideoRenderer();
  const googleAiManager = new GoogleAiManager({ adbClient });

  const app = createApp({
    adbClient,
    mumuClient,
    deviceMonitor,
    workflowEngine,
    autoScroller,
    flowRunner,
    socialPublisher,
    storyVideoRenderer,
    googleAiManager,
    store
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcast(payload) {
    const msg = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(msg);
      }
    }
  }

  deviceMonitor.on('state', (state) => {
    broadcast({ type: 'devices', ...state });
  });

  adbClient.on('log', (entry) => {
    broadcast({ type: 'log', entry });
  });

  workflowEngine.on('update', (payload) => {
    broadcast({ type: 'workflow', ...payload });
  });

  autoScroller.on('update', (status) => {
    broadcast({ type: 'autoscroll', ...status });
  });

  flowRunner.on('update', (status) => {
    broadcast({ type: 'flow', ...status });
  });

  socialPublisher.on('update', (payload) => {
    broadcast({ type: 'publish', ...payload });
  });

  storyVideoRenderer.on('update', (status) => {
    broadcast({ type: 'video_gen', ...status });
  });

  googleAiManager.on('update', (status) => {
    broadcast({ type: 'google_ai', ...status });
  });

  wss.on('connection', async (ws) => {
    ws.send(
      JSON.stringify({
        type: 'init',
        devices: deviceMonitor.devices,
        mumuInstances: deviceMonitor.mumuInstances,
        logs: adbClient.logs.slice(-80),
        runs: workflowEngine.listRuns(),
        autoScroll: autoScroller.getStatus(),
        flowStatus: flowRunner.getStatus(),
        publishJobs: socialPublisher.listJobs(),
        videoJob: storyVideoRenderer.getStatus(),
        googleAi: await googleAiManager.getStatus().catch(() => null)
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'subscribe_screen') {
          deviceMonitor.unsubscribeClient(ws);
          if (msg.serial) {
            deviceMonitor.subscribeStream(ws, msg.serial, msg.fps ?? 2);
          }
        } else if (msg.type === 'unsubscribe_screen') {
          deviceMonitor.unsubscribeClient(ws, msg.serial || null);
        } else if (msg.type === 'capture_once' && msg.serial) {
          deviceMonitor.captureOnceForClients(msg.serial);
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      deviceMonitor.unsubscribeClient(ws);
    });
  });

  deviceMonitor.start();

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[AetherADB] Server listening on http://127.0.0.1:${PORT}`);
    console.log(`[AetherADB] Resolved ADB: ${adbPath}`);
    console.log(`[AetherADB] MuMuManager: ${mumuManagerPath || 'Not detected'}`);
  });

  const shutdown = () => {
    deviceMonitor.stop();
    workflowEngine.stopAllRuns();
    autoScroller.stop();
    flowRunner.stop();
    socialPublisher.stopAll();
    storyVideoRenderer.stop();
    googleAiManager.stop();
    wss.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[AetherADB] Fatal startup error:', err);
  process.exit(1);
});
