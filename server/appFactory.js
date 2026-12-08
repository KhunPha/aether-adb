import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  fetchStoryFromUrl,
  generateCohesiveStoryboard,
  generateStoryboardFromIdea
} from './storyboard/storyGenerator.js';
import { parseStoryboardOrStoryFile } from './storyboard/storyboardFileParser.js';
import {
  MEDIA_DIR,
  createTikTokShortCut,
  mergeClipsToFullVideo,
  probeVideoInfo,
  resolveFfmpegPath
} from './publisher/videoProcessor.js';
import { generateSocialMetadata } from './publisher/metadataGenerator.js';

export function createApp({
  adbClient,
  mumuClient,
  deviceMonitor,
  workflowEngine,
  autoScroller,
  flowRunner,
  socialPublisher,
  storyVideoRenderer,
  googleAiManager = null,
  store,
  distDir = path.resolve(import.meta.dirname, '../dist')
}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '64mb' }));

  const asyncRoute = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

  app.get(
    '/api/health',
    asyncRoute(async (_req, res) => {
      let adbVersion = null;
      let adbOk = false;
      try {
        adbVersion = await adbClient.getVersion();
        adbOk = true;
      } catch (err) {
        adbVersion = err.message;
      }
      res.json({
        ok: true,
        adbOk,
        adbPath: adbClient.adbPath,
        adbVersion,
        mumuAvailable: mumuClient.isAvailable(),
        mumuManagerPath: mumuClient.managerPath
      });
    })
  );

  // Devices & Connections
  app.get(
    '/api/devices',
    asyncRoute(async (_req, res) => {
      const state = await deviceMonitor.refreshNow();
      res.json(state);
    })
  );

  app.post(
    '/api/devices/refresh',
    asyncRoute(async (_req, res) => {
      const state = await deviceMonitor.refreshNow({ forceScan: false });
      res.json(state);
    })
  );

  app.post(
    '/api/devices/scan',
    asyncRoute(async (_req, res) => {
      const scan = await deviceMonitor.scanAndConnectAll({ force: true });
      const state = await deviceMonitor.refreshNow({ forceScan: false });
      res.json({ ok: true, scan, ...state });
    })
  );

  app.post(
    '/api/devices/restart-adb',
    asyncRoute(async (_req, res) => {
      const output = await adbClient.restartServer();
      deviceMonitor.autoConnectedSerials.clear();
      const scan = await deviceMonitor.scanAndConnectAll({ force: true });
      const state = await deviceMonitor.refreshNow({ forceScan: false });
      res.json({ ok: true, output, scan, ...state });
    })
  );

  app.post(
    '/api/devices/connect',
    asyncRoute(async (req, res) => {
      const output = await adbClient.connect(req.body?.hostPort);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, output, ...state });
    })
  );

  app.post(
    '/api/devices/disconnect',
    asyncRoute(async (req, res) => {
      const output = await adbClient.disconnect(req.body?.hostPort);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, output, ...state });
    })
  );

  app.post(
    '/api/devices/pair',
    asyncRoute(async (req, res) => {
      const output = await adbClient.pair(req.body?.hostPort, req.body?.pairingCode);
      res.json({ ok: true, output });
    })
  );

  // Device Interaction
  app.get(
    '/api/devices/:serial/screenshot',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const png = await adbClient.captureScreenshot(serial);
      if (req.query.format === 'json') {
        const width = png.length >= 24 ? png.readUInt32BE(16) : 1080;
        const height = png.length >= 24 ? png.readUInt32BE(20) : 1920;
        return res.json({
          serial,
          width,
          height,
          capturedAt: new Date().toISOString(),
          dataUrl: `data:image/png;base64,${png.toString('base64')}`
        });
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.send(png);
    })
  );

  app.get(
    '/api/devices/:serial/ui',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const compressed = req.query.compressed === 'true';
      const ui = await adbClient.dumpUiHierarchy(serial, { compressed });
      res.json(ui);
    })
  );

  app.post(
    '/api/devices/:serial/tap',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.tap(serial, req.body?.x, req.body?.y);
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/long-press',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.longPress(serial, req.body?.x, req.body?.y, req.body?.durationMs);
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/swipe',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { x1, y1, x2, y2, durationMs } = req.body || {};
      const result = await adbClient.swipe(serial, x1, y1, x2, y2, durationMs);
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/scroll',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { direction, distancePct, durationMs } = req.body || {};
      const result = await adbClient.scroll(serial, direction, { distancePct, durationMs });
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/text',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { text, pressEnter } = req.body || {};
      const result = await adbClient.inputText(serial, text, { pressEnter });
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/keyevent',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.keyevent(serial, req.body?.key);
      deviceMonitor.triggerImmediateCapture?.(serial);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/notifications',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.expandNotifications(serial);
      res.json({ ok: true, result });
    })
  );

  app.get(
    '/api/devices/:serial/packages',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const thirdPartyOnly = req.query.thirdParty === 'true';
      const packages = await adbClient.listPackages(serial, { thirdPartyOnly });
      res.json({ packages });
    })
  );

  app.post(
    '/api/devices/:serial/launch-app',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { packageName, fallbackPackages, fallbackUrl, autoInstallPlayStore, allowBrowserFallback } =
        req.body || {};
      const settings = await store.getSettings();
      const result = await adbClient.launchApp(serial, packageName, {
        fallbackPackages,
        fallbackUrl,
        autoInstallPlayStore: autoInstallPlayStore ?? settings?.autoInstallPlayStore ?? true,
        allowBrowserFallback: allowBrowserFallback ?? settings?.allowBrowserFallback ?? false
      });
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/playstore-install',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { packageName, timeoutMs } = req.body || {};
      const result = await adbClient.installFromPlayStore(serial, packageName, { timeoutMs });
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/open-url',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.openUrl(serial, req.body?.url);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/force-stop',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.forceStopApp(serial, req.body?.packageName);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/clear-data',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.clearAppData(serial, req.body?.packageName);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/shell',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.runShell(serial, req.body?.command || '', {
        asRoot: Boolean(req.body?.asRoot)
      });
      res.json({ ok: true, ...result });
    })
  );

  // Full Root & Privileged ADB Control
  app.get(
    '/api/devices/:serial/root',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const status = await adbClient.getRootStatus(serial);
      res.json(status);
    })
  );

  app.post(
    '/api/devices/:serial/root/enable',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.enableAdbRoot(serial);
      await deviceMonitor.refreshNow().catch(() => {});
      res.json({ ok: true, ...result });
    })
  );

  app.get(
    '/api/devices/:serial/files',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const dirPath = String(req.query.path || '/sdcard');
      const asRoot = req.query.asRoot === 'true';
      const result = await adbClient.listFiles(serial, dirPath, { asRoot });
      res.json(result);
    })
  );

  app.get(
    '/api/devices/:serial/files/download',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const remotePath = String(req.query.path || '');
      const asRoot = req.query.asRoot === 'true';
      if (!remotePath) return res.status(400).json({ error: 'Remote path is required' });
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-pull-'));
      const fileName = path.basename(remotePath) || 'download.bin';
      const localPath = path.join(tmpDir, fileName);
      await adbClient.pullFile(serial, remotePath, localPath, { asRoot });
      res.download(localPath, fileName, () => {
        fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      });
    })
  );

  app.post(
    '/api/devices/:serial/files/push',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { fileName, base64, remoteDir = '/sdcard/Download', asRoot = false } = req.body || {};
      if (!fileName || !base64) {
        return res.status(400).json({ error: 'fileName and base64 payload are required' });
      }
      const cleanName = path.basename(fileName);
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-push-'));
      const localPath = path.join(tmpDir, cleanName);
      try {
        const rawB64 = String(base64).includes(',') ? String(base64).split(',').pop() : String(base64);
        await fs.writeFile(localPath, Buffer.from(rawB64, 'base64'));
        const targetDir = String(remoteDir || '/sdcard/Download').replace(/\/+$/, '');
        const remotePath = `${targetDir}/${cleanName}`;
        const result = await adbClient.pushFile(serial, localPath, remotePath, { asRoot: Boolean(asRoot) });
        res.json({ ok: true, result });
      } finally {
        fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    })
  );

  app.post(
    '/api/devices/:serial/files/delete',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { remotePath, asRoot = false } = req.body || {};
      if (!remotePath || remotePath === '/' || remotePath === '/sdcard') {
        return res.status(400).json({ error: 'Refusing to delete protected root directory' });
      }
      const result = await adbClient.deleteRemotePath(serial, remotePath, { asRoot: Boolean(asRoot) });
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/install-apk',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { fileName = 'app.apk', base64, grantPermissions = true } = req.body || {};
      if (!base64) return res.status(400).json({ error: 'APK base64 payload is required' });
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-apk-'));
      const localApk = path.join(tmpDir, path.basename(fileName));
      try {
        const rawB64 = String(base64).includes(',') ? String(base64).split(',').pop() : String(base64);
        await fs.writeFile(localApk, Buffer.from(rawB64, 'base64'));
        const result = await adbClient.installApk(serial, localApk, { grantPermissions: Boolean(grantPermissions) });
        res.json({ ok: true, result });
      } finally {
        fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    })
  );

  app.post(
    '/api/devices/:serial/clipboard',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { text = '', paste = false } = req.body || {};
      const result = paste
        ? await adbClient.pasteText(serial, text)
        : await adbClient.setClipboard(serial, text);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/system',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { control, value } = req.body || {};
      const result = await adbClient.setSystemControl(serial, control, value);
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/devices/:serial/package-state',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const { packageName, enabled = true, asRoot = true } = req.body || {};
      const result = await adbClient.setPackageEnabled(serial, packageName, Boolean(enabled), {
        asRoot: Boolean(asRoot)
      });
      res.json({ ok: true, result });
    })
  );

  app.get(
    '/api/devices/:serial/screenrecord',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      res.json(adbClient.getScreenRecordStatus(serial));
    })
  );

  app.post(
    '/api/devices/:serial/screenrecord/start',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.startScreenRecord(serial, req.body || {});
      res.json({ ok: true, ...result });
    })
  );

  app.post(
    '/api/devices/:serial/screenrecord/stop',
    asyncRoute(async (req, res) => {
      const serial = decodeURIComponent(req.params.serial);
      const result = await adbClient.stopScreenRecord(serial);
      res.json({ ok: true, ...result });
    })
  );

  // Scalable Multi-Device Broadcast
  app.post(
    '/api/batch/action',
    asyncRoute(async (req, res) => {
      const { serials = [], action, payload = {} } = req.body || {};
      const targets = Array.from(new Set(serials.filter(Boolean)));
      if (targets.length === 0) {
        return res.status(400).json({ error: 'No target device serials provided' });
      }

      const results = await Promise.all(
        targets.map(async (serial) => {
          try {
            let result;
            switch (action) {
              case 'tap_pct': {
                const resSize = await adbClient.getResolution(serial);
                const x = Math.round((Number(payload.xPct ?? 50) / 100) * resSize.width);
                const y = Math.round((Number(payload.yPct ?? 50) / 100) * resSize.height);
                result = await adbClient.tap(serial, x, y);
                break;
              }
              case 'swipe_pct': {
                const resSize = await adbClient.getResolution(serial);
                result = await adbClient.swipe(
                  serial,
                  Math.round((Number(payload.x1Pct) / 100) * resSize.width),
                  Math.round((Number(payload.y1Pct) / 100) * resSize.height),
                  Math.round((Number(payload.x2Pct) / 100) * resSize.width),
                  Math.round((Number(payload.y2Pct) / 100) * resSize.height),
                  payload.durationMs
                );
                break;
              }
              case 'scroll':
                result = await adbClient.scroll(serial, payload.direction, {
                  distancePct: payload.distancePct,
                  durationMs: payload.durationMs
                });
                break;
              case 'launch_app': {
                const settings = await store.getSettings();
                result = await adbClient.launchApp(serial, payload.packageName, {
                  fallbackPackages: payload.fallbackPackages,
                  fallbackUrl: payload.fallbackUrl,
                  autoInstallPlayStore:
                    payload.autoInstallPlayStore ?? settings?.autoInstallPlayStore ?? true,
                  allowBrowserFallback:
                    payload.allowBrowserFallback ?? settings?.allowBrowserFallback ?? false
                });
                break;
              }
              case 'playstore_install':
                result = await adbClient.installFromPlayStore(serial, payload.packageName, {
                  timeoutMs: payload.timeoutMs
                });
                break;
              case 'open_url':
                result = await adbClient.openUrl(serial, payload.url);
                break;
              case 'text':
                result = await adbClient.inputText(serial, payload.text, {
                  pressEnter: payload.pressEnter
                });
                break;
              case 'keyevent':
                result = await adbClient.keyevent(serial, payload.key);
                break;
              case 'shell':
                result = await adbClient.runShell(serial, payload.command);
                break;
              default:
                throw new Error(`Unknown batch action: ${action}`);
            }
            return { serial, ok: true, result };
          } catch (err) {
            return { serial, ok: false, error: err.message };
          }
        })
      );

      res.json({ ok: true, results });
    })
  );

  // MuMuPlayer VM controls
  app.post(
    '/api/mumu/:vmIndex/launch',
    asyncRoute(async (req, res) => {
      const result = await mumuClient.launch(req.params.vmIndex);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, result, ...state });
    })
  );

  app.post(
    '/api/mumu/:vmIndex/shutdown',
    asyncRoute(async (req, res) => {
      const result = await mumuClient.shutdown(req.params.vmIndex);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, result, ...state });
    })
  );

  app.post(
    '/api/mumu/:vmIndex/restart',
    asyncRoute(async (req, res) => {
      const result = await mumuClient.restart(req.params.vmIndex);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, result, ...state });
    })
  );

  app.post(
    '/api/mumu/:vmIndex/connect',
    asyncRoute(async (req, res) => {
      const result = await mumuClient.connectAdb(req.params.vmIndex);
      const state = await deviceMonitor.refreshNow();
      res.json({ ok: true, result, ...state });
    })
  );

  // App Presets
  app.get(
    '/api/apps',
    asyncRoute(async (_req, res) => {
      const apps = await store.getApps();
      res.json({ apps });
    })
  );

  app.post(
    '/api/apps',
    asyncRoute(async (req, res) => {
      const payload = req.body || {};
      const apps = await store.getApps();
      const id =
        payload.id ||
        String(payload.name || payload.packageName || 'app')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        `app-${Date.now()}`;

      const entry = {
        id,
        name: payload.name || payload.packageName || 'Custom App',
        packageCandidates: Array.isArray(payload.packageCandidates)
          ? payload.packageCandidates.filter(Boolean)
          : [payload.packageName].filter(Boolean),
        urlFallback: payload.urlFallback || '',
        category: payload.category || 'Custom',
        accent: payload.accent || '#6366F1',
        shortLabel: (payload.shortLabel || payload.name || 'APP').slice(0, 4).toUpperCase(),
        pinned: payload.pinned ?? true
      };

      const existingIdx = apps.findIndex((a) => a.id === id);
      const next = [...apps];
      if (existingIdx >= 0) {
        next[existingIdx] = entry;
      } else {
        next.push(entry);
      }
      await store.saveApps(next);
      res.json({ ok: true, app: entry, apps: next });
    })
  );

  app.delete(
    '/api/apps/:id',
    asyncRoute(async (req, res) => {
      const apps = await store.getApps();
      const next = apps.filter((a) => a.id !== req.params.id);
      await store.saveApps(next);
      res.json({ ok: true, apps: next });
    })
  );

  // Workflows & Scalable Runs
  app.get(
    '/api/workflows',
    asyncRoute(async (_req, res) => {
      const workflows = await store.getWorkflows();
      res.json({ workflows });
    })
  );

  app.post(
    '/api/workflows',
    asyncRoute(async (req, res) => {
      const payload = req.body || {};
      const workflows = await store.getWorkflows();
      const id = payload.id || `wf-${Date.now()}`;
      const entry = {
        id,
        name: payload.name || 'Untitled Workflow',
        description: payload.description || '',
        repeatCount: Math.max(1, Number(payload.repeatCount ?? 1)),
        staggerMs: Math.max(0, Number(payload.staggerMs ?? 300)),
        steps: Array.isArray(payload.steps) ? payload.steps : [],
        updatedAt: new Date().toISOString()
      };
      const idx = workflows.findIndex((w) => w.id === id);
      const next = [...workflows];
      if (idx >= 0) next[idx] = entry;
      else next.unshift(entry);
      await store.saveWorkflows(next);
      res.json({ ok: true, workflow: entry, workflows: next });
    })
  );

  app.delete(
    '/api/workflows/:id',
    asyncRoute(async (req, res) => {
      const workflows = await store.getWorkflows();
      const next = workflows.filter((w) => w.id !== req.params.id);
      await store.saveWorkflows(next);
      res.json({ ok: true, workflows: next });
    })
  );

  app.get('/api/runs', (_req, res) => {
    res.json(workflowEngine.listRuns());
  });

  app.post(
    '/api/workflows/run',
    asyncRoute(async (req, res) => {
      const { workflow, workflowId, deviceSerials } = req.body || {};
      let targetWorkflow = workflow;
      if (!targetWorkflow && workflowId) {
        const workflows = await store.getWorkflows();
        targetWorkflow = workflows.find((w) => w.id === workflowId);
      }
      if (!targetWorkflow) {
        return res.status(404).json({ error: 'Workflow not found' });
      }
      const run = workflowEngine.startWorkflow(targetWorkflow, deviceSerials);
      res.json({ ok: true, run });
    })
  );

  app.post('/api/runs/:runId/stop', (req, res) => {
    const stopped = workflowEngine.stopRun(req.params.runId);
    res.json({ ok: stopped });
  });

  app.post('/api/runs/stop-all', (_req, res) => {
    const count = workflowEngine.stopAllRuns();
    res.json({ ok: true, count });
  });

  // Continuous Multi-Device Auto-Scroll
  app.get('/api/autoscroll', (_req, res) => {
    res.json(autoScroller ? autoScroller.getStatus() : { active: [], runningCount: 0 });
  });

  app.post(
    '/api/autoscroll/start',
    asyncRoute(async (req, res) => {
      if (!autoScroller) throw new Error('AutoScroller not initialized');
      const { serials = [], ...config } = req.body || {};
      const status = autoScroller.start(serials, config);
      res.json({ ok: true, ...status });
    })
  );

  app.post('/api/autoscroll/stop', (req, res) => {
    if (!autoScroller) return res.json({ ok: true, stopped: 0, active: [], runningCount: 0 });
    const stopped = autoScroller.stop(req.body?.serials || null);
    res.json({ ok: true, stopped, ...autoScroller.getStatus() });
  });

  // Story Link Extractor, 3-Minute Storyboard Planner & Google Flow Runner
  app.post(
    '/api/story/fetch-link',
    asyncRoute(async (req, res) => {
      const story = await fetchStoryFromUrl(req.body?.url);
      res.json({ ok: true, story });
    })
  );

  app.get(
    '/api/storyboards',
    asyncRoute(async (_req, res) => {
      const storyboards = store.getStoryboards ? await store.getStoryboards() : [];
      res.json({ storyboards });
    })
  );

  app.post(
    '/api/storyboards/from-idea',
    asyncRoute(async (req, res) => {
      const settings = await store.getSettings();
      const storyboard = await generateStoryboardFromIdea({
        ...(req.body || {}),
        geminiApiKey: req.body?.geminiApiKey || settings?.geminiApiKey || ''
      });
      if (store.getStoryboards && store.saveStoryboards) {
        const list = await store.getStoryboards();
        const next = [storyboard, ...list.filter((s) => s.id !== storyboard.id)].slice(0, 20);
        await store.saveStoryboards(next);
      }
      res.json({ ok: true, storyboard });
    })
  );

  app.post(
    '/api/storyboards/generate',
    asyncRoute(async (req, res) => {
      const settings = await store.getSettings();
      const storyboard = await generateCohesiveStoryboard({
        ...(req.body || {}),
        geminiApiKey: req.body?.geminiApiKey || settings?.geminiApiKey || ''
      });
      if (store.getStoryboards && store.saveStoryboards) {
        const list = await store.getStoryboards();
        const next = [storyboard, ...list.filter((s) => s.id !== storyboard.id)].slice(0, 20);
        await store.saveStoryboards(next);
      }
      res.json({ ok: true, storyboard });
    })
  );

  app.post(
    '/api/storyboards/import-file',
    asyncRoute(async (req, res) => {
      const settings = await store.getSettings();
      const { fileName, content, ...options } = req.body || {};
      if (!content || !String(content).trim()) {
        return res.status(400).json({ error: 'Uploaded storyboard/storyline file content is required' });
      }
      const storyboard = await parseStoryboardOrStoryFile({
        fileName: fileName || 'storyboard.txt',
        content,
        ...options,
        geminiApiKey: options?.geminiApiKey || settings?.geminiApiKey || ''
      });
      if (store.getStoryboards && store.saveStoryboards) {
        const list = await store.getStoryboards();
        const next = [storyboard, ...list.filter((s) => s.id !== storyboard.id)].slice(0, 20);
        await store.saveStoryboards(next);
      }
      res.json({ ok: true, storyboard });
    })
  );

  app.post(
    '/api/storyboards',
    asyncRoute(async (req, res) => {
      const payload = req.body || {};
      const list = store.getStoryboards ? await store.getStoryboards() : [];
      const id = payload.id || `sb-${Date.now()}`;
      const entry = { ...payload, id, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((s) => s.id === id);
      const next = [...list];
      if (idx >= 0) next[idx] = entry;
      else next.unshift(entry);
      if (store.saveStoryboards) await store.saveStoryboards(next);
      res.json({ ok: true, storyboard: entry, storyboards: next });
    })
  );

  app.delete(
    '/api/storyboards/:id',
    asyncRoute(async (req, res) => {
      const list = store.getStoryboards ? await store.getStoryboards() : [];
      const next = list.filter((s) => s.id !== req.params.id);
      if (store.saveStoryboards) await store.saveStoryboards(next);
      res.json({ ok: true, storyboards: next });
    })
  );

  app.post(
    '/api/flow/open',
    asyncRoute(async (req, res) => {
      const {
        serial,
        mode = 'app',
        packageName = 'com.google.android.apps.labs.whisk',
        url = 'https://flow.google'
      } = req.body || {};
      if (!serial) return res.status(400).json({ error: 'Device serial is required' });
      const result = flowRunner
        ? await flowRunner.openGoogleFlow(serial, { mode, packageName, url })
        : await adbClient.launchApp(serial, packageName, { autoInstallPlayStore: true });
      res.json({ ok: true, result });
    })
  );

  app.post(
    '/api/flow/write-scene',
    asyncRoute(async (req, res) => {
      const { serial, promptText, ...options } = req.body || {};
      if (!serial || !promptText) {
        return res.status(400).json({ error: 'serial and promptText are required' });
      }
      const result = await flowRunner.writeScenePromptToDevice(serial, promptText, options);
      res.json({ ok: true, result });
    })
  );

  app.get('/api/flow/status', (_req, res) => {
    res.json(flowRunner ? flowRunner.getStatus() : { active: null });
  });

  app.post(
    '/api/flow/run',
    asyncRoute(async (req, res) => {
      if (!flowRunner) throw new Error('FlowRunner not initialized');
      const status = flowRunner.startStoryboardRun({
        ...(req.body || {}),
        onSceneUpdated: async (sbId, sceneId, nextStatus) => {
          if (!store.getStoryboards || !store.saveStoryboards) return;
          const list = await store.getStoryboards();
          const sb = list.find((s) => s.id === sbId);
          if (!sb) return;
          sb.scenes = sb.scenes.map((sc) => (sc.id === sceneId ? { ...sc, status: nextStatus } : sc));
          await store.saveStoryboards(list);
        }
      });
      res.json({ ok: true, ...status });
    })
  );

  app.post('/api/flow/stop', (_req, res) => {
    const stopped = flowRunner ? flowRunner.stop() : false;
    res.json({ ok: stopped, ...(flowRunner ? flowRunner.getStatus() : { active: null }) });
  });

  // Media Preparation (Full Video + TikTok Short Cut) & Cross-Platform Auto-Poster
  app.get(
    '/api/media/status',
    asyncRoute(async (_req, res) => {
      const ffmpegPath = await resolveFfmpegPath();
      await fs.mkdir(MEDIA_DIR, { recursive: true });
      const entries = await fs.readdir(MEDIA_DIR).catch(() => []);
      const detailed = [];
      for (const name of entries) {
        if (name.startsWith('_work_') || name.startsWith('flow_clips_')) continue;
        const fullPath = path.join(MEDIA_DIR, name);
        const stat = await fs.stat(fullPath).catch(() => null);
        if (!stat || !stat.isFile()) continue;
        detailed.push({
          name,
          path: fullPath,
          sizeBytes: stat.size,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
          modifiedAt: stat.mtime.toISOString(),
          isShort: /TikTokShort/i.test(name),
          isFull: /_Full_/i.test(name)
        });
      }
      detailed.sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1));
      res.json({
        ffmpegAvailable: Boolean(ffmpegPath),
        ffmpegPath,
        mediaDir: MEDIA_DIR,
        files: detailed
      });
    })
  );

  app.get(
    '/api/media/download',
    asyncRoute(async (req, res) => {
      const requested = String(req.query.path || '');
      if (!requested) return res.status(400).json({ error: 'path query is required' });
      const resolved = path.resolve(requested);
      const allowedBase = path.resolve(MEDIA_DIR);
      if (!resolved.startsWith(allowedBase)) {
        return res.status(403).json({ error: 'Access restricted to generated media directory' });
      }
      await fs.access(resolved);
      res.download(resolved, path.basename(resolved));
    })
  );

  app.post(
    '/api/media/render-storyboard',
    asyncRoute(async (req, res) => {
      if (!storyVideoRenderer) throw new Error('StoryVideoRenderer not initialized');
      const {
        storyboardId,
        storyboard: inlineStoryboard,
        shortDurationSec = 42,
        clipPaths = [],
        renderOptions = {}
      } = req.body || {};
      let storyboard = inlineStoryboard;
      if (!storyboard && storyboardId && store.getStoryboards) {
        const list = await store.getStoryboards();
        storyboard = list.find((s) => s.id === storyboardId);
      }
      if (!storyboard) {
        return res.status(404).json({ error: 'Storyboard not found' });
      }
      const videoJob = await storyVideoRenderer.startRender({
        storyboard,
        clipPaths,
        shortDurationSec,
        renderOptions
      });
      res.json({ ok: true, videoJob });
    })
  );

  app.post(
    '/api/media/upload',
    express.raw({ type: 'application/octet-stream', limit: '512mb' }),
    asyncRoute(async (req, res) => {
      const rawName = String(req.query.name || `video_${Date.now()}.mp4`);
      const safeName = `${Date.now()}_${path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      await fs.mkdir(MEDIA_DIR, { recursive: true });
      const destPath = path.join(MEDIA_DIR, safeName);
      await fs.writeFile(destPath, req.body);
      const info = await probeVideoInfo(destPath);
      res.json({ ok: true, fileName: safeName, filePath: destPath, info });
    })
  );

  app.post(
    '/api/media/probe',
    asyncRoute(async (req, res) => {
      const filePath = String(req.body?.filePath || '').trim();
      if (!filePath) return res.status(400).json({ error: 'filePath is required' });
      await fs.access(filePath);
      const info = await probeVideoInfo(filePath);
      res.json({ ok: true, filePath, info });
    })
  );

  app.post(
    '/api/media/merge',
    asyncRoute(async (req, res) => {
      const { clipPaths = [], outputName = `FullStory_${Date.now()}.mp4` } = req.body || {};
      const outPath = path.join(MEDIA_DIR, path.basename(outputName));
      const result = await mergeClipsToFullVideo(clipPaths, outPath);
      const info = await probeVideoInfo(outPath);
      res.json({ ok: true, ...result, info });
    })
  );

  app.post(
    '/api/media/make-short',
    asyncRoute(async (req, res) => {
      const {
        fullVideoPath,
        startSec = 0,
        durationSec = 45,
        vertical9x16 = true
      } = req.body || {};
      if (!fullVideoPath) {
        return res.status(400).json({ error: 'fullVideoPath is required' });
      }
      await fs.access(fullVideoPath);
      const outName = `TikTokShort_${Date.now()}.mp4`;
      const outputPath = path.join(MEDIA_DIR, outName);
      const result = await createTikTokShortCut(fullVideoPath, outputPath, {
        startSec,
        durationSec,
        vertical9x16
      });
      const info = await probeVideoInfo(outputPath);
      res.json({ ok: true, ...result, info });
    })
  );

  app.post(
    '/api/publish/generate-metadata',
    asyncRoute(async (req, res) => {
      const settings = await store.getSettings();
      const { storyboardId, ...rest } = req.body || {};
      let storyboard = rest.storyboard || null;
      if (!storyboard && storyboardId && store.getStoryboards) {
        const list = await store.getStoryboards();
        storyboard = list.find((s) => s.id === storyboardId) || null;
      }
      const metadata = await generateSocialMetadata({
        ...rest,
        storyboard,
        geminiApiKey: rest.geminiApiKey || settings?.geminiApiKey || ''
      });
      res.json({ ok: true, metadata });
    })
  );

  app.get('/api/publish/jobs', (_req, res) => {
    res.json(socialPublisher ? socialPublisher.listJobs() : { active: [], history: [] });
  });

  app.post(
    '/api/publish/run',
    asyncRoute(async (req, res) => {
      if (!socialPublisher) throw new Error('SocialPublisher not initialized');
      const job = socialPublisher.startDistributionJob(req.body || {});
      res.json({ ok: true, job });
    })
  );

  app.post('/api/publish/:jobId/stop', (req, res) => {
    const ok = socialPublisher ? socialPublisher.stopJob(req.params.jobId) : false;
    res.json({ ok });
  });

  app.post('/api/publish/stop-all', (_req, res) => {
    const count = socialPublisher ? socialPublisher.stopAll() : 0;
    res.json({ ok: true, count });
  });

  app.get('/api/media/video-job', (_req, res) => {
    res.json(storyVideoRenderer ? storyVideoRenderer.getStatus() : { active: null });
  });

  app.post('/api/media/video-job/stop', (_req, res) => {
    const stopped = storyVideoRenderer ? storyVideoRenderer.stop() : false;
    res.json({ ok: stopped, ...(storyVideoRenderer ? storyVideoRenderer.getStatus() : { active: null }) });
  });

  app.get(
    '/api/media/stream',
    asyncRoute(async (req, res) => {
      const requested = String(req.query.path || '');
      if (!requested) return res.status(400).json({ error: 'path query is required' });
      const resolved = path.resolve(requested);
      const allowedBase = path.resolve(MEDIA_DIR);
      if (!resolved.startsWith(allowedBase)) {
        return res.status(403).json({ error: 'Access restricted to generated media directory' });
      }
      await fs.access(resolved);
      res.sendFile(resolved);
    })
  );

  app.get(
    '/api/flow/device-clips',
    asyncRoute(async (req, res) => {
      const serial = String(req.query.serial || '').trim();
      if (!serial) return res.status(400).json({ error: 'serial is required' });
      const clips = flowRunner ? await flowRunner.listDeviceMp4Clips(serial) : [];
      res.json({ clips });
    })
  );

  app.post(
    '/api/flow/combine-clips',
    asyncRoute(async (req, res) => {
      if (!flowRunner || !storyVideoRenderer) {
        throw new Error('FlowRunner or StoryVideoRenderer not initialized');
      }
      const {
        serial,
        storyboardId,
        storyboard: inlineStoryboard,
        remotePaths = [],
        shortDurationSec = 42,
        renderOptions = {}
      } = req.body || {};
      if (!serial) return res.status(400).json({ error: 'Device serial is required' });

      let storyboard = inlineStoryboard;
      if (!storyboard && storyboardId && store.getStoryboards) {
        const list = await store.getStoryboards();
        storyboard = list.find((s) => s.id === storyboardId);
      }
      if (!storyboard) {
        return res.status(404).json({ error: 'Storyboard not found' });
      }

      const clipPaths = await flowRunner.pullClipsFromDevice(serial, remotePaths);
      const videoJob = await storyVideoRenderer.startRender({
        storyboard,
        clipPaths,
        shortDurationSec,
        renderOptions
      });
      res.json({ ok: true, pulledCount: clipPaths.length, clipPaths, videoJob });
    })
  );

  app.post(
    '/api/publish/build-from-link',
    asyncRoute(async (req, res) => {
      if (!storyVideoRenderer) throw new Error('StoryVideoRenderer not initialized');
      const {
        url = '',
        idea = '',
        genre = 'adventure',
        protagonist = '',
        storyText = '',
        title = '',
        fileName = '',
        fileContent = '',
        targetDurationSec = 180,
        clipDurationSec = 8,
        shortDurationSec = 42,
        renderMode = 'google_flow',
        waitPerPartSec = 55,
        autoTapGenerate = true,
        autoJumpNext = true,
        autoExtendNext = true,
        autoRenderFallback = true,
        style = '3D Stylized Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
        aspectRatio = '16:9',
        characterAnchor = '',
        worldAnchor = '',
        enableSubtitles = true,
        enableHud = true,
        motionMode = 'cinematic',
        voice = 'auto',
        youtubeLink = '',
        facebookLink = '',
        autoPostAfter = false,
        serials = [],
        platforms = ['youtube', 'facebook', 'tiktok'],
        autoPublish = false,
        useClipboard = false
      } = req.body || {};

      const settings = await store.getSettings();
      const renderOptions = { enableSubtitles, enableHud, motionMode, voice, aspectRatio };

      let fetchedStory = null;
      let storyboard = null;

      if (fileContent && String(fileContent).trim()) {
        storyboard = await parseStoryboardOrStoryFile({
          fileName: fileName || 'story.txt',
          content: fileContent,
          title,
          targetDurationSec,
          clipDurationSec,
          style,
          aspectRatio,
          characterAnchor,
          worldAnchor,
          geminiApiKey: settings?.geminiApiKey || ''
        });
      } else if (url && url.trim()) {
        fetchedStory = await fetchStoryFromUrl(url.trim());
        const finalTitle = fetchedStory?.title || title.trim() || 'Animated Story';
        const finalText = fetchedStory?.text || storyText.trim() || '';
        if (!finalText) {
          return res
            .status(400)
            .json({ error: 'Could not extract readable story text from this link' });
        }

        storyboard = await generateCohesiveStoryboard({
          title: finalTitle,
          storyText: finalText,
          sourceUrl: url.trim() || fetchedStory?.sourceUrl || '',
          sections: fetchedStory?.sections || null,
          imageUrls: fetchedStory?.imageUrls || [],
          targetDurationSec,
          clipDurationSec,
          style,
          aspectRatio,
          characterAnchor,
          worldAnchor,
          geminiApiKey: settings?.geminiApiKey || ''
        });
      } else if (idea && String(idea).trim()) {
        storyboard = await generateStoryboardFromIdea({
          idea: String(idea).trim(),
          title,
          genre,
          protagonist,
          targetDurationSec,
          clipDurationSec,
          style,
          aspectRatio,
          characterAnchor,
          worldAnchor,
          geminiApiKey: settings?.geminiApiKey || ''
        });
      } else {
        const finalTitle = title.trim() || 'Animated Story';
        const finalText = storyText.trim();
        if (!finalText) {
          return res.status(400).json({
            error: 'Provide a movie idea, a story/Wikipedia link, an uploaded storyboard file, or story text'
          });
        }

        storyboard = await generateCohesiveStoryboard({
          title: finalTitle,
          storyText: finalText,
          sourceUrl: '',
          sections: null,
          imageUrls: [],
          targetDurationSec,
          clipDurationSec,
          style,
          aspectRatio,
          characterAnchor,
          worldAnchor,
          geminiApiKey: settings?.geminiApiKey || ''
        });
      }

      const finalTitle = storyboard.title || title.trim() || 'Animated Story';
      const finalText = storyboard.storyText || storyText.trim() || '';

      if (store.getStoryboards && store.saveStoryboards) {
        const list = await store.getStoryboards();
        const next = [storyboard, ...list.filter((s) => s.id !== storyboard.id)].slice(0, 20);
        await store.saveStoryboards(next);
      }

      const metadata = await generateSocialMetadata({
        title: finalTitle,
        storyText: finalText,
        storyboard,
        youtubeLink,
        facebookLink,
        shortDurationSec,
        geminiApiKey: settings?.geminiApiKey || ''
      });

      const wireAutoPost = (targetJobId) => {
        if (!autoPostAfter || serials.length === 0 || !socialPublisher) return;
        const onUpdate = (status) => {
          const act = status?.active;
          if (!act || act.jobId !== targetJobId) return;
          if (act.status === 'completed') {
            storyVideoRenderer.off('update', onUpdate);
            socialPublisher.startDistributionJob({
              serials,
              platforms,
              fullVideoPath: act.fullVideoPath,
              shortVideoPath: act.shortVideoPath,
              metadata,
              autoPublish,
              useClipboard
            });
          } else if (act.status === 'failed' || act.status === 'stopped') {
            storyVideoRenderer.off('update', onUpdate);
          }
        };
        storyVideoRenderer.on('update', onUpdate);
      };

      if (renderMode === 'google_flow' && flowRunner) {
        const targetSerial = serials[0];
        if (!targetSerial) {
          return res
            .status(400)
            .json({ error: 'Connect an online ADB device so Google Flow app can generate the animation' });
        }

        const flowStatus = flowRunner.startStoryboardRun({
          serial: targetSerial,
          storyboard,
          openFlowFirst: true,
          autoTapGenerate,
          autoDownloadClips: true,
          autoJumpNext,
          autoExtendNext,
          useClipboard,
          waitPerPartSec,
          onSceneUpdated: async (sbId, sceneId, nextStatus) => {
            if (!store.getStoryboards || !store.saveStoryboards) return;
            const list = await store.getStoryboards();
            const sb = list.find((s) => s.id === sbId);
            if (!sb) return;
            sb.scenes = sb.scenes.map((sc) => (sc.id === sceneId ? { ...sc, status: nextStatus } : sc));
            await store.saveStoryboards(list);
          },
          onCompleted: async (run) => {
            if (run.pulledClips && run.pulledClips.length > 0) {
              const localClips = await flowRunner.pullClipsFromDevice(targetSerial, run.pulledClips);
              const vJob = await storyVideoRenderer.startRender({
                storyboard,
                clipPaths: localClips,
                shortDurationSec,
                renderOptions
              });
              wireAutoPost(vJob?.active?.jobId);
            } else if (autoRenderFallback !== false) {
              const vJob = await storyVideoRenderer.startRender({
                storyboard,
                clipPaths: [],
                shortDurationSec,
                renderOptions
              });
              wireAutoPost(vJob?.active?.jobId);
            }
          }
        });

        return res.json({
          ok: true,
          mode: 'google_flow',
          story: fetchedStory,
          storyboard,
          metadata,
          flowStatus
        });
      }

      const videoJob = await storyVideoRenderer.startRender({
        storyboard,
        shortDurationSec,
        renderOptions
      });
      wireAutoPost(videoJob?.active?.jobId);

      res.json({
        ok: true,
        mode: 'instant_render',
        story: fetchedStory,
        storyboard,
        metadata,
        videoJob
      });
    })
  );

  // Google AI Toolkit (google-ai-main)
  app.get(
    '/api/google-ai/status',
    asyncRoute(async (_req, res) => {
      if (!googleAiManager) return res.json({ available: false, venvReady: false, output: [] });
      res.json(await googleAiManager.getStatus());
    })
  );

  app.post(
    '/api/google-ai/setup',
    asyncRoute(async (_req, res) => {
      if (!googleAiManager) return res.status(400).json({ error: 'Google AI manager not initialized' });
      res.json(await googleAiManager.setupEnv());
    })
  );

  app.post(
    '/api/google-ai/run',
    asyncRoute(async (req, res) => {
      if (!googleAiManager) return res.status(400).json({ error: 'Google AI manager not initialized' });
      const { action = 'check', serial = '' } = req.body || {};
      res.json(await googleAiManager.runAction({ action, serial }));
    })
  );

  app.post('/api/google-ai/stop', (_req, res) => {
    const stopped = googleAiManager ? googleAiManager.stop() : false;
    res.json({ ok: true, stopped });
  });

  // Logs & Settings
  app.get('/api/logs', (_req, res) => {
    res.json({ logs: adbClient.logs });
  });

  app.get(
    '/api/settings',
    asyncRoute(async (_req, res) => {
      const settings = await store.getSettings();
      res.json({ settings });
    })
  );

  app.put(
    '/api/settings',
    asyncRoute(async (req, res) => {
      const current = await store.getSettings();
      const next = { ...current, ...(req.body || {}) };
      await store.saveSettings(next);
      if (next.adbPath) adbClient.setAdbPath(next.adbPath);
      if (next.mumuManagerPath !== undefined) {
        mumuClient.setManagerPath(next.mumuManagerPath || null);
      }
      res.json({ ok: true, settings: next });
    })
  );

  // Serve production frontend if built
  app.use(async (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    try {
      const stat = await fs.stat(distDir);
      if (stat.isDirectory()) {
        return express.static(distDir)(req, res, async () => {
          try {
            const indexHtml = path.join(distDir, 'index.html');
            await fs.access(indexHtml);
            res.sendFile(indexHtml);
          } catch {
            next();
          }
        });
      }
    } catch {
      // dist not built yet
    }
    next();
  });

  // Error handler
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Internal server error'
    });
  });

  return app;
}
