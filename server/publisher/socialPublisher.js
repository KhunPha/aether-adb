import { EventEmitter } from 'node:events';
import path from 'node:path';
import { findMatchingNodes } from '../adb/uiParser.js';

function sleep(ms, signal) {
  const dur = Math.max(0, Number(ms) || 0);
  if (dur === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Publish pipeline stopped'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, dur);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error('Publish pipeline stopped'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const PLATFORM_CONFIGS = {
  youtube: {
    name: 'YouTube (Full)',
    packageCandidates: ['com.google.android.youtube'],
    videoRole: 'full',
    createSelectors: [
      { descContains: 'Create', clickableOnly: true },
      { textContains: 'Upload a video', clickableOnly: true }
    ],
    advanceButtons: ['Next', 'NEXT'],
    titleSelectors: [
      { anyLabelContains: 'Create a title' },
      { anyLabelContains: 'Add a title' },
      { anyLabelContains: 'Title' }
    ],
    descSelectors: [
      { anyLabelContains: 'Add description' },
      { anyLabelContains: 'Description' }
    ],
    publishButtons: ['Upload video', 'Upload', 'Next']
  },
  facebook: {
    name: 'Facebook (Full)',
    packageCandidates: ['com.facebook.katana', 'com.facebook.lite'],
    videoRole: 'full',
    createSelectors: [
      { descContains: 'Create', clickableOnly: true },
      { textContains: "What's on your mind", clickableOnly: true }
    ],
    advanceButtons: ['Next', 'NEXT', 'Continue', 'Feed'],
    titleSelectors: [
      { anyLabelContains: 'Video title' },
      { anyLabelContains: 'Title' }
    ],
    descSelectors: [
      { anyLabelContains: 'Say something' },
      { anyLabelContains: 'Write something' },
      { anyLabelContains: 'Describe your' },
      { anyLabelContains: "What's on your mind" }
    ],
    publishButtons: ['Post', 'POST', 'Share now', 'Publish']
  },
  tiktok: {
    name: 'TikTok (Short Teaser)',
    packageCandidates: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'],
    videoRole: 'short',
    createSelectors: [
      { descContains: 'Create', clickableOnly: true },
      { descContains: 'Post', clickableOnly: true }
    ],
    advanceButtons: ['Next', 'NEXT', 'Continue'],
    titleSelectors: [],
    descSelectors: [
      { anyLabelContains: 'Describe your post' },
      { anyLabelContains: 'Add description' },
      { anyLabelContains: 'Create more informative' },
      { anyLabelContains: 'Caption' }
    ],
    publishButtons: ['Post', 'POST']
  }
};

export class SocialPublisher extends EventEmitter {
  constructor({ adbClient }) {
    super();
    this.adbClient = adbClient;
    this.activeJobs = new Map();
    this.history = [];
  }

  listJobs() {
    return {
      active: Array.from(this.activeJobs.values()).map((j) => j.snapshot()),
      history: this.history.slice(0, 20)
    };
  }

  stopJob(jobId) {
    const job = this.activeJobs.get(jobId);
    if (!job) return false;
    job.abortController.abort();
    return true;
  }

  stopAll() {
    let count = 0;
    for (const job of this.activeJobs.values()) {
      job.abortController.abort();
      count++;
    }
    return count;
  }

  async resolveOrInstallPackage(serial, candidates, { onStage, signal } = {}) {
    if (!candidates || candidates.length === 0) return null;
    try {
      const installed = new Set(await this.adbClient.listPackages(serial));
      const match = candidates.find((c) => installed.has(c));
      if (match) return match;
    } catch {
      // Fallback to direct check
      for (const c of candidates) {
        if (this.adbClient.isPackageInstalled && (await this.adbClient.isPackageInstalled(serial, c))) {
          return c;
        }
      }
    }

    const targetPkg = candidates[0];
    if (this.adbClient.installFromPlayStore) {
      onStage?.(`App missing — installing ${targetPkg} from Google Play Store...`);
      await this.adbClient.installFromPlayStore(serial, targetPkg, {
        signal,
        onProgress: onStage
      });
    }
    return targetPkg;
  }

  async pushAndIndexMedia(serial, localPath, remoteFileName, signal) {
    const remoteDir = '/sdcard/Movies/AetherStudio';
    const remotePath = `${remoteDir}/${remoteFileName}`;
    await this.adbClient.runShell(serial, `mkdir -p '${remoteDir}'`);
    await this.adbClient.pushFile(serial, localPath, remotePath, { asRoot: false });

    // Trigger Android media scan
    await this.adbClient
      .runShell(
        serial,
        `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file://${remotePath}"`
      )
      .catch(() => {});

    let contentUri = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (signal?.aborted) throw new Error('Publish pipeline stopped');
      try {
        const safeName = remoteFileName.replace(/'/g, '');
        const res = await this.adbClient.runShell(
          serial,
          `content query --uri content://media/external/video/media --projection _id:_data --where "_display_name='${safeName}'"`
        );
        const match = String(res.stdout || '').match(/_id=(\d+)/);
        if (match) {
          contentUri = `content://media/external/video/media/${match[1]}`;
          break;
        }
      } catch {
        // Retry briefly while MediaStore indexes the file
      }
      await sleep(800, signal);
    }

    return { remotePath, contentUri };
  }

  async launchShareIntent(serial, packageName, mediaInfo) {
    if (mediaInfo.contentUri) {
      await this.adbClient.runShell(
        serial,
        `am start -a android.intent.action.SEND -t "video/*" --eu android.intent.extra.STREAM "${mediaInfo.contentUri}" -p ${packageName}`
      );
      return { mode: 'action-send-content-uri', uri: mediaInfo.contentUri };
    }
    await this.adbClient.launchApp(serial, packageName);
    return { mode: 'launch-app-fallback' };
  }

  async _tryDump(serial) {
    try {
      return await this.adbClient.dumpUiHierarchy(serial);
    } catch {
      try {
        return await this.adbClient.dumpUiHierarchy(serial, { compressed: true });
      } catch {
        return { flatNodes: [] };
      }
    }
  }

  async _tapFirstMatching(serial, flatNodes, selectors) {
    for (const sel of selectors) {
      const hits = findMatchingNodes(flatNodes, sel);
      if (hits.length > 0) {
        await this.adbClient.tap(serial, hits[0].center.x, hits[0].center.y);
        return hits[0];
      }
    }
    return null;
  }

  async _writeTextField(serial, flatNodes, preferredSelectors, text, { useClipboard = true } = {}) {
    if (!text) return false;
    let targetNode = null;
    for (const sel of preferredSelectors) {
      const hits = findMatchingNodes(flatNodes, sel);
      if (hits.length > 0) {
        targetNode = hits[0];
        break;
      }
    }

    if (!targetNode) {
      // Fallback: look for any EditText matching label hints
      const editables = flatNodes.filter((n) => n.editable && n.enabled);
      if (editables.length > 0) {
        targetNode = editables[0];
      }
    }

    if (!targetNode) return false;

    await this.adbClient.tap(serial, targetNode.center.x, targetNode.center.y);
    await new Promise((r) => setTimeout(r, 350));

    if (useClipboard) {
      try {
        await this.adbClient.pasteText(serial, text);
        return true;
      } catch {
        // Fallback to chunked inputText
      }
    }
    await this.adbClient.inputText(serial, text, { pressEnter: false });
    return true;
  }

  async publishSinglePlatform({
    serial,
    platform,
    mediaInfo,
    meta,
    autoPublish = false,
    useClipboard = true,
    onStage,
    signal
  }) {
    const cfg = PLATFORM_CONFIGS[platform];
    if (!cfg) throw new Error(`Unsupported platform: ${platform}`);

    const pkg = await this.resolveOrInstallPackage(serial, cfg.packageCandidates, {
      onStage,
      signal
    });
    onStage(`Opening ${cfg.name} (${pkg})...`);
    await this.launchShareIntent(serial, pkg, mediaInfo);
    await sleep(3200, signal);

    // Advance past any intermediate trimmer / chooser screens
    for (let step = 0; step < 3; step++) {
      if (signal?.aborted) throw new Error('Publish pipeline stopped');
      const ui = await this._tryDump(serial);

      const hasDescInput =
        findMatchingNodes(ui.flatNodes, { className: 'EditText' }).length > 0 ||
        cfg.descSelectors.some((s) => findMatchingNodes(ui.flatNodes, s).length > 0);
      if (hasDescInput) break;

      const advHit = await this._tapFirstMatching(
        serial,
        ui.flatNodes,
        cfg.advanceButtons.map((label) => ({ text: label, clickableOnly: true }))
      );
      if (!advHit) {
        const descAdv = await this._tapFirstMatching(
          serial,
          ui.flatNodes,
          cfg.advanceButtons.map((label) => ({ contentDesc: label, clickableOnly: true }))
        );
        if (!descAdv) break;
      }
      onStage(`Advancing ${cfg.name} editor screen...`);
      await sleep(2200, signal);
    }

    // Fill Title (YouTube / Facebook when available) & Description / Tags
    const editorUi = await this._tryDump(serial);
    let wroteTitle = false;
    let wroteDesc = false;

    if (cfg.titleSelectors.length > 0 && meta.title) {
      onStage(`Writing ${cfg.name} title...`);
      wroteTitle = await this._writeTextField(serial, editorUi.flatNodes, cfg.titleSelectors, meta.title, {
        useClipboard
      });
      await sleep(600, signal);
    }

    const fullDescription =
      platform === 'youtube' && meta.tagsCsv
        ? `${meta.description}`
        : meta.description;

    if (fullDescription) {
      onStage(`Writing ${cfg.name} full description & hashtags...`);
      const refreshedUi = wroteTitle ? await this._tryDump(serial) : editorUi;
      wroteDesc = await this._writeTextField(
        serial,
        refreshedUi.flatNodes,
        cfg.descSelectors,
        fullDescription,
        { useClipboard }
      );
      await sleep(600, signal);
    }

    // Attempt to fill YouTube tags field if visible on screen
    if (platform === 'youtube' && meta.tagsCsv) {
      const afterDescUi = await this._tryDump(serial);
      const tagField = findMatchingNodes(afterDescUi.flatNodes, { anyLabelContains: 'Add tags' });
      if (tagField.length > 0) {
        onStage('Writing YouTube SEO tags...');
        await this._writeTextField(
          serial,
          afterDescUi.flatNodes,
          [{ anyLabelContains: 'Add tags' }],
          meta.tagsCsv,
          { useClipboard }
        );
        await sleep(500, signal);
      }
    }

    // Keep ready-to-paste copy in device clipboard as convenience
    await this.adbClient.setClipboard(serial, `${meta.title}\n\n${meta.description}`).catch(() => {});

    let published = false;
    if (autoPublish) {
      onStage(`Tapping ${cfg.name} Publish button...`);
      const finalUi = await this._tryDump(serial);
      const pubHit = await this._tapFirstMatching(
        serial,
        finalUi.flatNodes,
        cfg.publishButtons.flatMap((label) => [
          { text: label, clickableOnly: true },
          { contentDesc: label, clickableOnly: true }
        ])
      );
      if (pubHit) {
        published = true;
        await sleep(2500, signal);

        // YouTube sometimes shows a second "Upload video" confirmation after "Next" (audience step)
        if (platform === 'youtube') {
          const kidsUi = await this._tryDump(serial);
          const notKids = findMatchingNodes(kidsUi.flatNodes, { textContains: 'not made for kids' });
          if (notKids.length > 0) {
            await this.adbClient.tap(serial, notKids[0].center.x, notKids[0].center.y);
            await sleep(500, signal);
          }
          const finalUpload = await this._tapFirstMatching(serial, kidsUi.flatNodes, [
            { text: 'Upload video', clickableOnly: true },
            { contentDesc: 'Upload video', clickableOnly: true }
          ]);
          if (finalUpload) await sleep(2000, signal);
        }
      }
    }

    return {
      platform,
      packageName: pkg,
      wroteTitle,
      wroteDesc,
      published,
      statusText: published ? 'Submitted' : 'Prepared in Composer (Ready to Review & Post)'
    };
  }

  startDistributionJob({
    serials,
    platforms = ['youtube', 'facebook', 'tiktok'],
    fullVideoPath = '',
    shortVideoPath = '',
    remoteFullPath = '',
    remoteShortPath = '',
    metadata,
    autoPublish = false,
    useClipboard = true
  }) {
    const targets = Array.from(new Set((serials || []).filter(Boolean)));
    if (targets.length === 0) throw new Error('Select at least one online ADB device');
    if (!platforms || platforms.length === 0) throw new Error('Select at least one platform');

    const jobId = `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const abortController = new AbortController();

    const deviceMap = new Map(
      targets.map((serial) => [
        serial,
        {
          serial,
          status: 'running',
          stage: 'Queued',
          platforms: platforms.map((p) => ({ platform: p, status: 'pending', message: 'Pending' }))
        }
      ])
    );

    const job = {
      jobId,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: 'running',
      platforms,
      abortController,
      snapshot() {
        return {
          jobId: this.jobId,
          startedAt: this.startedAt,
          finishedAt: this.finishedAt,
          status: this.status,
          platforms: this.platforms,
          devices: Array.from(deviceMap.values())
        };
      }
    };

    this.activeJobs.set(jobId, job);
    this.emit('update', { event: 'started', job: job.snapshot() });

    const runOnDevice = async (serial) => {
      const devState = deviceMap.get(serial);
      const notify = () => this.emit('update', { event: 'progress', job: job.snapshot() });

      try {
        let fullMedia = remoteFullPath ? { remotePath: remoteFullPath, contentUri: null } : null;
        let shortMedia = remoteShortPath ? { remotePath: remoteShortPath, contentUri: null } : null;

        if (!fullMedia && fullVideoPath && (platforms.includes('youtube') || platforms.includes('facebook'))) {
          devState.stage = 'Pushing Full 3-Min Video to device...';
          notify();
          fullMedia = await this.pushAndIndexMedia(
            serial,
            fullVideoPath,
            `AetherFull_${Date.now()}${path.extname(fullVideoPath) || '.mp4'}`,
            abortController.signal
          );
        }

        if (!shortMedia && shortVideoPath && platforms.includes('tiktok')) {
          devState.stage = 'Pushing Short TikTok Teaser to device...';
          notify();
          shortMedia = await this.pushAndIndexMedia(
            serial,
            shortVideoPath,
            `AetherTikTokShort_${Date.now()}${path.extname(shortVideoPath) || '.mp4'}`,
            abortController.signal
          );
        }

        for (const pState of devState.platforms) {
          if (abortController.signal.aborted) throw new Error('Publish pipeline stopped');
          const p = pState.platform;
          const cfg = PLATFORM_CONFIGS[p];
          const mediaInfo = cfg.videoRole === 'short' ? shortMedia || fullMedia : fullMedia || shortMedia;
          if (!mediaInfo) {
            pState.status = 'failed';
            pState.message = `Missing ${cfg.videoRole} video file`;
            notify();
            continue;
          }

          pState.status = 'running';
          pState.message = `Starting ${cfg.name}...`;
          notify();

          try {
            const res = await this.publishSinglePlatform({
              serial,
              platform: p,
              mediaInfo,
              meta: metadata[p] || {},
              autoPublish,
              useClipboard,
              signal: abortController.signal,
              onStage: (msg) => {
                pState.message = msg;
                devState.stage = msg;
                notify();
              }
            });
            pState.status = 'completed';
            pState.message = res.statusText;
            notify();
          } catch (err) {
            if (abortController.signal.aborted) throw err;
            pState.status = 'failed';
            pState.message = err.message;
            notify();
          }
        }

        devState.status = devState.platforms.some((x) => x.status === 'failed') ? 'partial' : 'completed';
        devState.stage = 'Distribution finished';
        notify();
      } catch (err) {
        devState.status = abortController.signal.aborted ? 'stopped' : 'failed';
        devState.stage = err.message;
        notify();
      }
    };

    Promise.all(targets.map(runOnDevice)).then(() => {
      job.finishedAt = new Date().toISOString();
      const states = Array.from(deviceMap.values());
      job.status = abortController.signal.aborted
        ? 'stopped'
        : states.every((s) => s.status === 'completed')
        ? 'completed'
        : 'partial';
      const snap = job.snapshot();
      this.activeJobs.delete(jobId);
      this.history.unshift(snap);
      if (this.history.length > 20) this.history.length = 20;
      this.emit('update', { event: 'finished', job: snap });
    });

    return job.snapshot();
  }
}
