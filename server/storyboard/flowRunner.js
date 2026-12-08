import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { findMatchingNodes } from '../adb/uiParser.js';
import { MEDIA_DIR } from '../publisher/videoProcessor.js';
import { sanitizeGoogleFlowPrompt } from './storyGenerator.js';

function sleep(ms, signal) {
  const dur = Math.max(0, Number(ms) || 0);
  if (dur === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Flow run stopped'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, dur);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error('Flow run stopped'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class FlowRunner extends EventEmitter {
  constructor({ adbClient }) {
    super();
    this.adbClient = adbClient;
    this.activeRun = null;
  }

  getStatus() {
    if (!this.activeRun) return { active: null };
    return {
      active: {
        runId: this.activeRun.runId,
        storyboardId: this.activeRun.storyboardId,
        serial: this.activeRun.serial,
        status: this.activeRun.status,
        currentPart: this.activeRun.currentPart,
        totalParts: this.activeRun.totalParts,
        stage: this.activeRun.stage,
        pulledClips: this.activeRun.pulledClips || [],
        error: this.activeRun.error
      }
    };
  }

  stop() {
    if (!this.activeRun) return false;
    this.activeRun.abortController.abort();
    return true;
  }

  async openGoogleFlow(
    serial,
    { mode = 'app', packageName = 'com.google.android.apps.labs.whisk', url = 'https://flow.google' } = {}
  ) {
    if (mode === 'web') {
      return this.adbClient.openUrl(serial, url);
    }
    return this.adbClient.launchApp(serial, packageName, {
      fallbackPackages: ['com.google.android.apps.labs.whisk'],
      autoInstallPlayStore: true,
      allowBrowserFallback: false
    });
  }

  async _tryDump(serial) {
    try {
      return await this.adbClient.dumpUiHierarchy(serial);
    } catch {
      return { flatNodes: [] };
    }
  }

  /**
   * Navigates inside com.google.android.apps.labs.whisk (Home -> New -> Create -> Video mode)
   * so the prompt EditText and Generate button are ready.
   */
  async ensureVideoComposerReady(serial, { signal = null } = {}) {
    for (let attempt = 0; attempt < 8; attempt++) {
      if (signal?.aborted) throw new Error('Flow run stopped');
      const ui = await this._tryDump(serial);
      const nodes = ui.flatNodes || [];

      const editHits = findMatchingNodes(nodes, { className: 'EditText' });
      const genHits = findMatchingNodes(nodes, { contentDesc: 'Generate', enabledOnly: false });

      if (editHits.length > 0 && genHits.length > 0) {
        // Ensure Video mode RadioButton is selected
        const videoRadio = findMatchingNodes(nodes, { contentDesc: 'Video', className: 'RadioButton' });
        if (videoRadio.length > 0 && !videoRadio[0].checked) {
          await this.adbClient.tap(serial, videoRadio[0].center.x, videoRadio[0].center.y);
          await sleep(600, signal);
        }
        return { ready: true, editNode: editHits[0], generateNode: genHits[0] };
      }

      const createBtn = findMatchingNodes(nodes, { contentDesc: 'Create', clickableOnly: true });
      if (createBtn.length > 0) {
        await this.adbClient.tap(serial, createBtn[0].center.x, createBtn[0].center.y);
        await sleep(2000, signal);
        continue;
      }

      const newBtn = findMatchingNodes(nodes, { contentDesc: 'New', clickableOnly: true });
      if (newBtn.length > 0) {
        await this.adbClient.tap(serial, newBtn[0].center.x, newBtn[0].center.y);
        await sleep(2200, signal);
        continue;
      }

      const alreadyInWhisk = nodes.some((n) => n.packageName === 'com.google.android.apps.labs.whisk');
      if (alreadyInWhisk && attempt < 6) {
        await sleep(1200, signal);
        continue;
      }

      // Launch app if we are not inside Google Flow yet
      await this.openGoogleFlow(serial, { mode: 'app' });
      await sleep(2500, signal);
    }

    return { ready: false };
  }

  async _clearEditTextField(serial, currentText = '') {
    const existingLen = String(currentText || '').length;
    const batches = Math.max(2, Math.ceil((existingLen + 20) / 50));
    await this.adbClient.keyevent(serial, 'MOVE_END').catch(() => {});
    const dels50 = Array(50).fill('67').join(' ');
    for (let b = 0; b < batches; b++) {
      await this.adbClient.runShell(serial, `input keyevent ${dels50}`).catch(() => {});
    }
  }

  async writeScenePromptToDevice(serial, promptText, options = {}) {
    const {
      promptBoxPct = null,
      clearFirst = true,
      useClipboard = false,
      autoTapGenerate = false,
      generateBtnPct = null,
      ensureComposer = true,
      signal = null
    } = options;

    const cleanPrompt = sanitizeGoogleFlowPrompt(promptText)
      .replace(/\[/g, '(')
      .replace(/\]/g, ')')
      .trim();

    let ui = await this._tryDump(serial);
    let editHits = findMatchingNodes(ui.flatNodes || [], { className: 'EditText' });

    if (editHits.length === 0 && ensureComposer) {
      await this.ensureVideoComposerReady(serial, { signal });
      ui = await this._tryDump(serial);
      editHits = findMatchingNodes(ui.flatNodes || [], { className: 'EditText' });
    }

    if (editHits.length > 0) {
      // Ensure Video mode is active before writing
      const videoRadio = findMatchingNodes(ui.flatNodes || [], {
        contentDesc: 'Video',
        className: 'RadioButton'
      });
      if (videoRadio.length > 0 && !videoRadio[0].checked) {
        await this.adbClient.tap(serial, videoRadio[0].center.x, videoRadio[0].center.y);
        await sleep(500, signal);
      }

      await this.adbClient.tap(serial, editHits[0].center.x, editHits[0].center.y);
      await sleep(750, signal);

      // Verify focus settled (keyboard / sheet animation may take a moment)
      const focusDump = await this._tryDump(serial);
      const focusEdit = findMatchingNodes(focusDump.flatNodes || [], { className: 'EditText' })[0];
      if (focusEdit && !focusEdit.focused) {
        await this.adbClient.tap(serial, focusEdit.center.x, focusEdit.center.y);
        await sleep(750, signal);
      }
      if (focusEdit) editHits = [focusEdit];
    } else if (promptBoxPct && promptBoxPct.xPct !== undefined && promptBoxPct.yPct !== undefined) {
      const res = await this.adbClient.getResolution(serial);
      const x = Math.round((Number(promptBoxPct.xPct) / 100) * res.width);
      const y = Math.round((Number(promptBoxPct.yPct) / 100) * res.height);
      await this.adbClient.tap(serial, x, y);
      await sleep(750, signal);
    }

    const existingText = editHits[0]?.text || '';
    const hadExistingText = existingText.trim().length > 0;
    if (hadExistingText && clearFirst) {
      await this._clearEditTextField(serial, existingText);
    }

    let inputVerified = false;
    if (useClipboard) {
      await this.adbClient.pasteText(serial, cleanPrompt);
      await sleep(450, signal);
      const checkUi = await this._tryDump(serial);
      const afterEdit = findMatchingNodes(checkUi.flatNodes || [], { className: 'EditText' })[0];
      if (afterEdit?.text?.trim()) {
        inputVerified = true;
      } else if (typeof this.adbClient.inputText === 'function') {
        // Fallback: Flutter EditText ignores KEYCODE_PASTE, so type directly via ADB input text
        await this.adbClient.inputText(serial, cleanPrompt, { pressEnter: false });
        await sleep(500, signal);
      }
    } else {
      await this.adbClient.inputText(serial, cleanPrompt, { pressEnter: false });
      await sleep(500, signal);
    }

    // Re-read hierarchy AFTER text entry because Generate flips from disabled -> enabled
    let afterUi = await this._tryDump(serial);
    let afterNodes = afterUi.flatNodes || [];
    let postEdit = findMatchingNodes(afterNodes, { className: 'EditText' })[0];

    // Safety retry if keyboard focus slipped on first attempt
    if (postEdit && !postEdit.text?.trim() && typeof this.adbClient.inputText === 'function') {
      await this.adbClient.tap(serial, postEdit.center.x, postEdit.center.y);
      await sleep(800, signal);
      await this.adbClient.inputText(serial, cleanPrompt, { pressEnter: false });
      await sleep(500, signal);
      afterUi = await this._tryDump(serial);
      afterNodes = afterUi.flatNodes || [];
      postEdit = findMatchingNodes(afterNodes, { className: 'EditText' })[0];
    }

    if (postEdit?.text?.trim()) {
      inputVerified = true;
    }

    let generateTapped = false;
    if (autoTapGenerate) {
      const freshGen = [
        ...findMatchingNodes(afterNodes, { contentDesc: 'Generate' }),
        ...findMatchingNodes(afterNodes, { descContains: 'Generate' }),
        ...findMatchingNodes(afterNodes, { textContains: 'Generate' }),
        ...findMatchingNodes(afterNodes, { contentDesc: 'Send' }),
        ...findMatchingNodes(afterNodes, { contentDesc: 'Extend' }),
        ...findMatchingNodes(afterNodes, { textContains: 'Extend' }),
        ...findMatchingNodes(afterNodes, { contentDesc: 'Generate', enabledOnly: false }),
        ...findMatchingNodes(afterNodes, { descContains: 'Generate', enabledOnly: false })
      ].filter((n) => n.rect?.width > 0 && n.rect?.height > 0);
      if (freshGen.length > 0) {
        await this.adbClient.tap(serial, freshGen[0].center.x, freshGen[0].center.y);
        generateTapped = true;
      } else if (generateBtnPct && generateBtnPct.xPct !== undefined) {
        const res = await this.adbClient.getResolution(serial);
        const gx = Math.round((Number(generateBtnPct.xPct) / 100) * res.width);
        const gy = Math.round((Number(generateBtnPct.yPct) / 100) * res.height);
        await this.adbClient.tap(serial, gx, gy);
        generateTapped = true;
      }
      if (generateTapped) {
        await sleep(900, signal);
      }
    }

    return {
      ok: true,
      length: cleanPrompt.length,
      usedUiSelector: editHits.length > 0,
      inputVerified,
      generateTapped
    };
  }

  async listDeviceMp4Clips(serial) {
    const cmd =
      'for d in /sdcard/Movies /sdcard/Download /sdcard/DCIM /sdcard/Pictures; do ' +
      '[ -d "$d" ] && find "$d" -maxdepth 4 -type f -name "*.mp4" 2>/dev/null; ' +
      'done';
    const { stdout } = await this.adbClient.runShell(serial, cmd);
    const paths = String(stdout || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((p) => p.endsWith('.mp4') && !p.includes('AetherFull_') && !p.includes('AetherTikTokShort_'));
    return paths;
  }

  async pullClipsFromDevice(serial, remotePaths = []) {
    const targets = remotePaths.length > 0 ? remotePaths : await this.listDeviceMp4Clips(serial);
    if (targets.length === 0) {
      throw new Error(
        'No generated .mp4 clips found in /sdcard/Movies, /sdcard/Download, or /sdcard/DCIM yet. Save/Download your Google Flow clips on the device first.'
      );
    }
    const batchDir = path.join(MEDIA_DIR, `flow_clips_${Date.now()}`);
    await fs.mkdir(batchDir, { recursive: true });
    const localPaths = [];
    for (let i = 0; i < targets.length; i++) {
      const rp = targets[i];
      const dest = path.join(batchDir, `${String(i + 1).padStart(2, '0')}_${path.basename(rp)}`);
      await this.adbClient.pullFile(serial, rp, dest, { asRoot: false });
      localPaths.push(dest);
    }
    return localPaths;
  }

  _extractProjectTiles(nodes = []) {
    return (nodes || []).filter((n) => {
      const desc = String(n.contentDesc || n.text || '').trim();
      if (!desc) return false;
      const isTile =
        /,\s*\d+\s*items?$/i.test(desc) ||
        /^\d+\s*items?$/i.test(desc) ||
        /failed\.\s*you will be refunded/i.test(desc) ||
        /\b(generating|creating|processing|queued)\b/i.test(desc);
      return isTile && n.rect?.height > 80;
    });
  }

  _findExtendButton(nodes = []) {
    const candidates = [
      ...findMatchingNodes(nodes, { contentDesc: 'Extend', enabledOnly: false }),
      ...findMatchingNodes(nodes, { descContains: 'Extend', enabledOnly: false }),
      ...findMatchingNodes(nodes, { textContains: 'Extend', enabledOnly: false }),
      ...findMatchingNodes(nodes, { contentDesc: 'Jump to', enabledOnly: false }),
      ...findMatchingNodes(nodes, { descContains: 'Jump to', enabledOnly: false }),
      ...findMatchingNodes(nodes, { textContains: 'Jump to', enabledOnly: false }),
      ...findMatchingNodes(nodes, { descContains: '>>', enabledOnly: false }),
      ...findMatchingNodes(nodes, { textContains: '>>', enabledOnly: false })
    ].filter((n) => n.rect?.width > 0 && n.rect?.height > 0 && n.center);
    return candidates.find((n) => n.enabled !== false) || candidates[0] || null;
  }

  _tileKey(tile, idx = 0) {
    const [x1, y1, x2, y2] = tile.bounds || [0, 0, 0, 0];
    return `${tile.contentDesc || ''}|${x1},${y1},${x2},${y2}|${idx}`;
  }

  async _waitForClipFinished(serial, { beforeTileDescs = new Set(), maxWaitSec = 85, signal = null, onProgress = null } = {}) {
    const maxMs = Math.max(2000, Number(maxWaitSec) * 1000);
    const pollMs = Math.min(4000, Math.max(250, Math.floor(maxMs / 3)));
    const deadline = Date.now() + maxMs;
    let seenGenerating = false;
    let pollCount = 0;
    const tileLabel = (t) => String(t.contentDesc || t.text || '').trim();

    while (Date.now() < deadline) {
      const stepWait = Math.min(pollMs, Math.max(0, deadline - Date.now()));
      if (stepWait > 0) await sleep(stepWait, signal);
      if (signal?.aborted) throw new Error('Flow run stopped');
      pollCount += 1;

      let ui = await this._tryDump(serial);
      let nodes = ui.flatNodes || [];

      // If uiautomator returned empty (video auto-playing or animating), tap center after 2nd poll to pause and retry
      if (nodes.length === 0 && pollCount >= 2) {
        const res = await this.adbClient.getResolution(serial).catch(() => ({ width: 1080, height: 2400 }));
        await this.adbClient.tap(serial, Math.round(res.width * 0.5), Math.round(res.height * 0.45)).catch(() => {});
        await sleep(500, signal);
        ui = await this._tryDump(serial);
        nodes = ui.flatNodes || [];
      }

      const tiles = this._extractProjectTiles(nodes);

      // Check for Clip Detail View (Edit + >> Extend at bottom, More options at top)
      const detailExtendBtn = this._findExtendButton(nodes);
      const generatingTextHit = nodes.some((n) =>
        /\b(generating|creating|processing|queued)\b/i.test(`${n.contentDesc || ''} ${n.text || ''}`)
      );
      if (generatingTextHit) seenGenerating = true;

      if (detailExtendBtn && tiles.length === 0) {
        const isEnabled = detailExtendBtn.enabled !== false && detailExtendBtn.clickable !== false;
        if (!generatingTextHit && isEnabled) {
          return { status: 'completed', mode: 'detail_view', extendBtn: detailExtendBtn, tile: null, nodes };
        }
        seenGenerating = true;
      }

      // Look for an active generating card or newly finished/failed tile in Project Grid
      const generatingNow = tiles.some((t) => /\b(generating|creating|processing|queued)\b/i.test(tileLabel(t)));
      if (generatingNow) seenGenerating = true;

      const failedTile = tiles.find(
        (t) => /failed\.\s*you will be refunded/i.test(tileLabel(t)) && !beforeTileDescs.has(tileLabel(t))
      );
      if (failedTile) {
        return { status: 'failed', tile: failedTile, nodes };
      }

      const newReadyTile = tiles.find((t) => {
        const label = tileLabel(t);
        return (
          (/,\s*\d+\s*items?$/i.test(label) || /^\d+\s*items?$/i.test(label)) &&
          !/\b(generating|creating|processing|queued)\b|failed\./i.test(label) &&
          !beforeTileDescs.has(label)
        );
      });
      if (newReadyTile) {
        return { status: 'completed', mode: 'grid', tile: newReadyTile, nodes };
      }

      // If tile count grew compared to snapshot and no generating state remains
      if (seenGenerating && !generatingNow && tiles.length > 0) {
        const candidate = tiles.find((t) => !/failed\./i.test(tileLabel(t)));
        if (candidate) return { status: 'completed', mode: 'grid', tile: candidate, nodes };
      }

      if (onProgress) {
        const leftSec = Math.max(0, Math.round((deadline - Date.now()) / 1000));
        onProgress(leftSec);
      }
    }

    const finalUi = await this._tryDump(serial);
    const finalNodes = finalUi.flatNodes || [];
    const finalTiles = this._extractProjectTiles(finalNodes);
    const finalExtend = this._findExtendButton(finalNodes);
    if (finalExtend && finalTiles.length === 0) {
      return { status: 'timeout_with_detail', mode: 'detail_view', extendBtn: finalExtend, tile: null, nodes: finalNodes };
    }
    const readyFallback = finalTiles.find(
      (t) => /,\s*\d+\s*items?$/i.test(tileLabel(t)) && !/failed\./i.test(tileLabel(t))
    );
    if (readyFallback) {
      return { status: 'timeout_with_tile', mode: 'grid', tile: readyFallback, nodes: finalNodes };
    }
    return {
      status: finalNodes.length === 0 ? 'timeout_detail_fallback' : 'timeout',
      mode: finalNodes.length === 0 ? 'detail_view' : 'unknown',
      tile: null,
      nodes: finalNodes
    };
  }

  async _tryDownloadGeneratedClip(serial, signal) {
    const ui = await this._tryDump(serial);
    const nodes = ui.flatNodes || [];
    const dlBtns = [
      ...findMatchingNodes(nodes, { contentDesc: 'Download', clickableOnly: true }),
      ...findMatchingNodes(nodes, { descContains: 'Download', clickableOnly: true }),
      ...findMatchingNodes(nodes, { descContains: 'Save', clickableOnly: true }),
      ...findMatchingNodes(nodes, { textContains: 'Download', clickableOnly: true })
    ].filter((n) => n.rect.width > 0 && n.rect.height > 0);
    if (dlBtns.length > 0) {
      await this.adbClient.tap(serial, dlBtns[0].center.x, dlBtns[0].center.y);
      await sleep(1500, signal);
      return true;
    }

    // Check inside More options overflow menu on clip detail view
    const moreBtn = findMatchingNodes(nodes, { contentDesc: 'More options', clickableOnly: true })[0];
    if (moreBtn) {
      await this.adbClient.tap(serial, moreBtn.center.x, moreBtn.center.y);
      await sleep(900, signal);
      const menuUi = await this._tryDump(serial);
      const menuDl = [
        ...findMatchingNodes(menuUi.flatNodes || [], { contentDesc: 'Download' }),
        ...findMatchingNodes(menuUi.flatNodes || [], { text: 'Download' })
      ].filter((n) => n.rect.width > 0 && n.rect.height > 0);
      if (menuDl.length > 0) {
        await this.adbClient.tap(serial, menuDl[0].center.x, menuDl[0].center.y);
        await sleep(1600, signal);
        return true;
      }
      await this.adbClient.keyevent(serial, 'BACK').catch(() => {});
      await sleep(400, signal);
    }
    return false;
  }

  /**
   * Opens a generated clip, optionally downloads it via More options -> Download,
   * and taps Whisk's Extend (>>) button to jump directly into "What happens next?" for the next part.
   */
  async _jumpToNextPartViaExtend(
    serial,
    tile,
    { autoDownloadClips = true, autoExtendNext = true, alreadyInDetail = false, signal = null } = {}
  ) {
    if (!alreadyInDetail && (!tile || !tile.center)) return { extended: false, downloaded: false };

    const openTileDetail = async () => {
      if (!tile || !tile.center) return;
      const tapX = tile.center.x;
      const tapY = Math.min(
        tile.center.y,
        (tile.rect?.y || 200) + Math.min(220, Math.round((tile.rect?.height || 400) * 0.4))
      );
      await this.adbClient.tap(serial, tapX, tapY);
      await sleep(1400, signal);
    };

    if (!alreadyInDetail) {
      await openTileDetail();
    }

    let ui = await this._tryDump(serial);
    let nodes = ui.flatNodes || [];

    // If video playback blocked normal dump or hid controls, tap video player center to pause/show controls
    for (let retry = 0; retry < 2; retry++) {
      const hasControls =
        Boolean(this._findExtendButton(nodes)) ||
        findMatchingNodes(nodes, { contentDesc: 'More options' }).length > 0 ||
        findMatchingNodes(nodes, { contentDesc: 'Download' }).length > 0;
      if (nodes.length > 0 && hasControls) break;

      const res = await this.adbClient.getResolution(serial).catch(() => ({ width: 1080, height: 1920 }));
      await this.adbClient.tap(serial, Math.round(res.width * 0.5), Math.round(res.height * 0.45)).catch(() => {});
      await sleep(750, signal);
      ui = await this._tryDump(serial);
      nodes = ui.flatNodes || [];
    }

    let downloaded = false;
    if (autoDownloadClips) {
      downloaded = await this._tryDownloadGeneratedClip(serial, signal).catch(() => false);
      ui = await this._tryDump(serial);
      nodes = ui.flatNodes || [];
    }

    let extended = false;
    if (autoExtendNext) {
      let extendBtn = this._findExtendButton(nodes);

      // If Download/BACK exited the clip detail view, re-open the tile before looking for Extend
      if (!extendBtn && autoDownloadClips) {
        const stillInDetail =
          findMatchingNodes(nodes, { contentDesc: 'More options' }).length > 0 ||
          findMatchingNodes(nodes, { contentDesc: 'Close' }).length > 0;
        if (!stillInDetail) {
          await openTileDetail();
          ui = await this._tryDump(serial);
          nodes = ui.flatNodes || [];
          extendBtn = this._findExtendButton(nodes);
        }
      }

      // Fallback: check inside More options overflow menu if Extend is placed there
      if (!extendBtn) {
        const moreBtn = findMatchingNodes(nodes, { contentDesc: 'More options', clickableOnly: true })[0];
        if (moreBtn) {
          await this.adbClient.tap(serial, moreBtn.center.x, moreBtn.center.y);
          await sleep(850, signal);
          const menuUi = await this._tryDump(serial);
          extendBtn = this._findExtendButton(menuUi.flatNodes || []);
          if (!extendBtn) {
            await this.adbClient.keyevent(serial, 'BACK').catch(() => {});
            await sleep(400, signal);
          }
        }
      }

      if (extendBtn && extendBtn.center) {
        await this.adbClient.tap(serial, extendBtn.center.x, extendBtn.center.y);
      } else {
        // Fallback for Google Flow Detail View bottom-right ">> Extend" button when uiautomator is blocked by video playback
        const res = await this.adbClient.getResolution(serial).catch(() => ({ width: 1080, height: 2400 }));
        await this.adbClient.tap(serial, Math.round(res.width * 0.736), Math.round(res.height * 0.93));
      }

      // Poll up to 4s for the "What happens next?" EditText sheet to appear
      for (let poll = 0; poll < 6; poll++) {
        await sleep(poll === 0 ? 1100 : 550, signal);
        const extUi = await this._tryDump(serial);
        const hasEdit = findMatchingNodes(extUi.flatNodes || [], { className: 'EditText' }).length > 0;
        if (hasEdit) {
          extended = true;
          break;
        }
      }
    }

    if (!extended) {
      // Return cleanly to Project view if Extend sheet did not open
      const backOrClose =
        findMatchingNodes(nodes, { contentDesc: 'Close' })[0] ||
        findMatchingNodes(nodes, { contentDesc: 'Back' })[0];
      if (backOrClose) {
        await this.adbClient.tap(serial, backOrClose.center.x, backOrClose.center.y);
      } else {
        await this.adbClient.keyevent(serial, 'BACK').catch(() => {});
      }
      await sleep(700, signal);
    }

    return { extended, downloaded };
  }

  startStoryboardRun({
    serial,
    storyboard,
    startPart = 1,
    endPart = null,
    flowUrl = 'https://flow.google',
    openFlowFirst = true,
    promptBoxPct,
    generateBtnPct = null,
    autoTapGenerate = true,
    autoDownloadClips = true,
    autoJumpNext = true,
    autoExtendNext = true,
    useClipboard = false,
    waitPerPartSec = 85,
    onSceneUpdated,
    onCompleted
  }) {
    if (!serial) throw new Error('Select an online device first');
    const scenes = (storyboard?.scenes || []).filter(
      (s) => s.partNumber >= startPart && (!endPart || s.partNumber <= endPart)
    );
    if (scenes.length === 0) throw new Error('No storyboard scenes selected');

    if (this.activeRun) {
      this.activeRun.abortController.abort();
    }

    const abortController = new AbortController();
    const run = {
      runId: `flow-${Date.now()}`,
      storyboardId: storyboard.id,
      serial,
      status: 'running',
      currentPart: scenes[0].partNumber,
      totalParts: storyboard.totalParts || scenes.length,
      stage: 'Opening Google Flow app...',
      pulledClips: [],
      error: null,
      abortController
    };
    this.activeRun = run;
    this.emit('update', this.getStatus());

    (async () => {
      try {
        const beforeClips = new Set(await this.listDeviceMp4Clips(serial).catch(() => []));

        if (openFlowFirst) {
          run.stage = 'Opening Google Flow app & Video Composer...';
          this.emit('update', this.getStatus());
          await this.openGoogleFlow(serial, { mode: 'app', url: flowUrl });
          await sleep(2200, abortController.signal);
          await this.ensureVideoComposerReady(serial, { signal: abortController.signal });
        }

        let submittedCount = 0;
        let knownTileDescs = new Set();
        let lastExtended = false;

        for (let i = 0; i < scenes.length; i++) {
          const scene = scenes[i];
          if (abortController.signal.aborted) throw new Error('Flow run stopped');

          // Snapshot existing project tiles if visible before writing
          const preUi = await this._tryDump(serial);
          for (const t of this._extractProjectTiles(preUi.flatNodes || [])) {
            knownTileDescs.add(t.contentDesc || t.text);
          }

          run.currentPart = scene.partNumber;
          run.stage = lastExtended
            ? `Google Flow Extend: Writing Part ${scene.partNumber}/${run.totalParts} (${scene.timecode})...`
            : `Google Flow Video: Writing Part ${scene.partNumber}/${run.totalParts} (${scene.timecode})...`;
          this.emit('update', this.getStatus());

          const writeRes = await this.writeScenePromptToDevice(serial, scene.googleFlowPrompt, {
            promptBoxPct,
            clearFirst: i > 0 && !lastExtended,
            useClipboard,
            autoTapGenerate,
            generateBtnPct,
            ensureComposer: !lastExtended,
            signal: abortController.signal
          });
          lastExtended = false;
          if (writeRes.generateTapped) submittedCount += 1;

          const nextStatus = writeRes.generateTapped ? 'generated' : 'written';
          if (onSceneUpdated) await onSceneUpdated(storyboard.id, scene.id, nextStatus);

          if (autoTapGenerate && writeRes.generateTapped) {
            const hasMoreParts = i < scenes.length - 1;
            if (autoJumpNext) {
              run.stage = `Generating Part ${scene.partNumber}/${run.totalParts} (auto-jumping into next part as soon as ready)...`;
              this.emit('update', this.getStatus());

              const waitRes = await this._waitForClipFinished(serial, {
                beforeTileDescs: knownTileDescs,
                maxWaitSec: Math.max(4, Number(waitPerPartSec) || 85),
                signal: abortController.signal,
                onProgress: (leftSec) => {
                  run.stage = `Generating Part ${scene.partNumber}/${run.totalParts} (checking clip · ${leftSec}s max)...`;
                  this.emit('update', this.getStatus());
                }
              });

              if (waitRes.tile?.contentDesc) {
                knownTileDescs.add(waitRes.tile.contentDesc);
              }

              const canJumpFromDetail = waitRes.mode === 'detail_view';
              if (waitRes.status === 'failed') {
                run.stage = `Part ${scene.partNumber} flagged/failed in Google Flow — jumping into Part ${
                  hasMoreParts ? scenes[i + 1].partNumber : scene.partNumber
                }...`;
                this.emit('update', this.getStatus());
              } else if ((waitRes.tile || canJumpFromDetail) && (autoDownloadClips || (autoExtendNext && hasMoreParts))) {
                run.stage =
                  autoExtendNext && hasMoreParts
                    ? `Part ${scene.partNumber} ready — tapping Extend (Jump To) for Part ${scenes[i + 1].partNumber}...`
                    : `Part ${scene.partNumber} ready — saving generated clip...`;
                this.emit('update', this.getStatus());

                const jumpRes = await this._jumpToNextPartViaExtend(serial, waitRes.tile, {
                  autoDownloadClips,
                  autoExtendNext: autoExtendNext && hasMoreParts,
                  alreadyInDetail: canJumpFromDetail,
                  signal: abortController.signal
                }).catch(() => ({ extended: false, downloaded: false }));
                lastExtended = Boolean(jumpRes?.extended);
              }
            } else {
              const waitMs = Math.max(5, Number(waitPerPartSec) || 55) * 1000;
              run.stage = `Google Flow generating animation Part ${scene.partNumber}/${run.totalParts} (${Math.round(
                waitMs / 1000
              )}s)...`;
              this.emit('update', this.getStatus());
              await sleep(waitMs, abortController.signal);
              if (autoDownloadClips) {
                await this._tryDownloadGeneratedClip(serial, abortController.signal).catch(() => false);
              }
            }
          } else if (i < scenes.length - 1) {
            await sleep(Math.max(2, Number(waitPerPartSec) || 10) * 1000, abortController.signal);
          }
        }

        const afterClips = await this.listDeviceMp4Clips(serial).catch(() => []);
        const newClips = afterClips.filter((c) => !beforeClips.has(c));
        run.pulledClips = newClips;
        run.submittedCount = submittedCount;
        run.status = 'completed';
        run.stage =
          newClips.length > 0
            ? `Finished ${scenes.length} Google Flow parts (${newClips.length} saved clips detected — ready to combine)`
            : `Finished ${scenes.length} Google Flow prompts (${submittedCount} generated — rendering local backup MP4 or tap Download inside Google Flow Projects)`;
        this.emit('update', this.getStatus());
        if (onCompleted) await onCompleted(run);
      } catch (err) {
        if (abortController.signal.aborted) {
          run.status = 'stopped';
          run.stage = 'Stopped by user';
        } else {
          run.status = 'failed';
          run.error = err.message;
          run.stage = `Failed: ${err.message}`;
        }
        this.emit('update', this.getStatus());
      }
    })();

    return this.getStatus();
  }
}
