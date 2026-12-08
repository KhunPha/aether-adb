import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseUiXml, findMatchingNodes } from './uiParser.js';

const execFileAsync = promisify(execFile);

const KEY_EVENT_MAP = {
  HOME: 3,
  BACK: 4,
  CALL: 5,
  ENDCALL: 6,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
  DPAD_CENTER: 23,
  VOL_UP: 24,
  VOL_DOWN: 25,
  POWER: 26,
  CAMERA: 27,
  CLEAR: 28,
  TAB: 61,
  SPACE: 62,
  ENTER: 66,
  DEL: 67,
  MENU: 82,
  MEDIA_PLAY_PAUSE: 85,
  MEDIA_NEXT: 87,
  MEDIA_PREV: 88,
  MUTE: 164,
  APP_SWITCH: 187,
  RECENTS: 187,
  WAKEUP: 224,
  SLEEP: 223,
  CUT: 277,
  COPY: 278,
  PASTE: 279,
  MOVE_HOME: 122,
  MOVE_END: 123
};

/**
 * Split long multi-line text into ADB-safe segments so long prompts never truncate.
 */
export function chunkPromptLines(rawText, maxChunkLen = 72) {
  const lines = String(rawText ?? '').replace(/\r\n/g, '\n').split('\n');
  return lines.map((line) => {
    const chunks = [];
    for (let i = 0; i < line.length; i += maxChunkLen) {
      chunks.push(line.slice(i, i + maxChunkLen));
    }
    return chunks;
  });
}

function escapeSingleQuotesForSh(cmd) {
  return String(cmd ?? '').replace(/'/g, "'\\''");
}

/**
 * Parse `ls -la` output lines into structured file entries.
 */
export function parseLsOutput(rawOutput, baseDir = '/sdcard') {
  const normalizedBase = baseDir === '/' ? '/' : baseDir.replace(/\/+$/, '');
  const entries = [];
  for (const rawLine of String(rawOutput || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('total ')) continue;
    // Match toybox / gnu ls -la: perms links owner group size date time name...
    const match = line.match(
      /^([dlcbps-][rwxstST-]{9}[+@.]?)\s+\d+\s+\S+\s+\S+\s+(\d+(?:,\s*\d+)?)\s+(\d{4}-\d{2}-\d{2}|\w{3}\s+\d+)\s+(\d{2}:\d{2}(?::\d{2})?|\d{4})\s+(.+)$/
    );
    if (!match) continue;
    const [, perms, sizeStr, dateStr, timeStr, rawName] = match;
    let name = rawName;
    let linkTarget = '';
    if (perms.startsWith('l') && rawName.includes(' -> ')) {
      const idx = rawName.indexOf(' -> ');
      name = rawName.slice(0, idx);
      linkTarget = rawName.slice(idx + 4);
    }
    if (name === '.' || name === '..') continue;
    const type = perms.startsWith('d') ? 'dir' : perms.startsWith('l') ? 'link' : 'file';
    const fullPath = normalizedBase === '/' ? `/${name}` : `${normalizedBase}/${name}`;
    entries.push({
      name,
      path: fullPath,
      type,
      permissions: perms,
      size: Number(sizeStr.replace(/[^\d]/g, '')) || 0,
      modified: `${dateStr} ${timeStr}`,
      linkTarget
    });
  }
  entries.sort((a, b) => {
    if (a.type === 'dir' && b.type !== 'dir') return -1;
    if (a.type !== 'dir' && b.type === 'dir') return 1;
    return a.name.localeCompare(b.name);
  });
  return entries;
}

export function normalizeAdbAscii(rawText) {
  return String(rawText ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[·•]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\r\n]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

/**
 * Escape text safely for `adb shell input text <escaped>`.
 * Spaces become %s and shell metacharacters are backslash-escaped.
 */
export function escapeAdbInputText(rawText) {
  const str = String(rawText ?? '');
  let out = '';
  for (const ch of str) {
    if (ch === ' ') {
      out += '%s';
    } else if ('\\"\'()<>|;&*~$`!?#[]{}'.includes(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Normalize scroll/swipe coordinates from screen resolution + direction.
 */
export function computeScrollCoords(resolution, direction = 'down', distancePct = 50) {
  const width = resolution?.width || 1080;
  const height = resolution?.height || 1920;
  const clampedPct = Math.max(10, Math.min(80, Number(distancePct) || 50));
  const halfSpanY = Math.round((height * clampedPct) / 200);
  const halfSpanX = Math.round((width * clampedPct) / 200);
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);

  switch (direction) {
    case 'down':
      // Scroll feed down -> finger swipes upward
      return { x1: cx, y1: cy + halfSpanY, x2: cx, y2: cy - halfSpanY };
    case 'up':
      // Scroll feed up -> finger swipes downward
      return { x1: cx, y1: cy - halfSpanY, x2: cx, y2: cy + halfSpanY };
    case 'right':
      // Reveal right side -> finger swipes left
      return { x1: cx + halfSpanX, y1: cy, x2: cx - halfSpanX, y2: cy };
    case 'left':
      // Reveal left side -> finger swipes right
      return { x1: cx - halfSpanX, y1: cy, x2: cx + halfSpanX, y2: cy };
    default:
      return { x1: cx, y1: cy + halfSpanY, x2: cx, y2: cy - halfSpanY };
  }
}

function isPngBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false;
  return (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

export class AdbClient extends EventEmitter {
  constructor({ adbPath = 'adb' } = {}) {
    super();
    this.adbPath = adbPath;
    this.resolutionCache = new Map();
    this.rootCache = new Map();
    this.activeRecordings = new Map();
    this.logs = [];
    this.maxLogs = 300;
  }

  setAdbPath(nextPath) {
    if (nextPath) this.adbPath = nextPath;
  }

  _recordLog(entry) {
    this.logs.push(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.splice(0, this.logs.length - this.maxLogs);
    }
    this.emit('log', entry);
  }

  async exec(args, { serial = null, timeout = 15000, silent = false, encoding = 'utf8', maxBuffer = 16 * 1024 * 1024 } = {}) {
    const finalArgs = serial ? ['-s', serial, ...args] : args;
    const startedAt = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync(this.adbPath, finalArgs, {
        timeout,
        encoding,
        maxBuffer,
        windowsHide: true
      });
      const durationMs = Date.now() - startedAt;
      if (!silent) {
        this._recordLog({
          id: `${startedAt}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
          serial: serial || 'global',
          command: `adb ${finalArgs.join(' ')}`,
          ok: true,
          durationMs,
          output: Buffer.isBuffer(stdout) ? `<${stdout.length} bytes>` : String(stdout || stderr || '').trim().slice(0, 600)
        });
      }
      return { stdout, stderr };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const errMsg = String(err.stderr || err.stdout || err.message || 'ADB error').trim();
      if (!silent) {
        this._recordLog({
          id: `${startedAt}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
          serial: serial || 'global',
          command: `adb ${finalArgs.join(' ')}`,
          ok: false,
          durationMs,
          output: errMsg.slice(0, 600)
        });
      }
      const wrapped = new Error(errMsg);
      wrapped.cause = err;
      throw wrapped;
    }
  }

  async getVersion() {
    const { stdout } = await this.exec(['version'], { silent: true, timeout: 5000 });
    return String(stdout).trim();
  }

  async listDevicesRaw() {
    const { stdout } = await this.exec(['devices', '-l'], { silent: true, timeout: 8000 });
    const lines = String(stdout).split(/\r?\n/);
    const devices = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const [serial, state, ...rest] = parts;
      const meta = {};
      for (const token of rest) {
        const idx = token.indexOf(':');
        if (idx > 0) {
          meta[token.slice(0, idx)] = token.slice(idx + 1);
        }
      }
      devices.push({
        serial,
        state,
        product: meta.product || '',
        model: (meta.model || '').replace(/_/g, ' '),
        device: meta.device || '',
        transportId: meta.transport_id || '',
        connectionType: serial.includes(':') ? 'tcpip' : 'usb'
      });
    }
    return devices;
  }

  async getDeviceSummary(serial) {
    const cachedRes = this.resolutionCache.get(serial);
    const propsCmd =
      'echo "MODEL=$(getprop ro.product.model)"; ' +
      'echo "BRAND=$(getprop ro.product.brand)"; ' +
      'echo "ANDROID=$(getprop ro.build.version.release)"; ' +
      'echo "SDK=$(getprop ro.build.version.sdk)"; ' +
      'echo "UID=$(id -u)"; ' +
      'wm size; ' +
      'dumpsys battery | grep -E "level|status" | head -n 4';

    try {
      const { stdout } = await this.exec(['shell', propsCmd], { serial, silent: true, timeout: 5000 });
      const text = String(stdout);
      const getVal = (key) => {
        const m = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
        return m ? m[1].trim() : '';
      };
      const sizeMatch = text.match(/Override size:\s*(\d+)x(\d+)/) || text.match(/Physical size:\s*(\d+)x(\d+)/);
      const resolution = sizeMatch
        ? { width: Number(sizeMatch[1]), height: Number(sizeMatch[2]) }
        : cachedRes || { width: 1080, height: 1920 };
      this.resolutionCache.set(serial, resolution);

      const uid = getVal('UID');
      const adbRoot = uid === '0';
      let suAvailable = adbRoot;
      if (!adbRoot) {
        const cachedRoot = this.rootCache.get(serial);
        if (cachedRoot !== undefined) {
          suAvailable = cachedRoot.suAvailable;
        } else {
          try {
            const suRes = await this.exec(['shell', 'su -c id'], { serial, silent: true, timeout: 3000 });
            suAvailable = String(suRes.stdout).includes('uid=0');
          } catch {
            suAvailable = false;
          }
        }
      }
      this.rootCache.set(serial, { adbRoot, suAvailable, uid });

      const batteryMatch = text.match(/level:\s*(\d+)/);
      return {
        model: getVal('MODEL'),
        brand: getVal('BRAND'),
        androidVersion: getVal('ANDROID'),
        sdk: getVal('SDK'),
        resolution,
        batteryLevel: batteryMatch ? Number(batteryMatch[1]) : null,
        adbRoot,
        suAvailable,
        isRooted: adbRoot || suAvailable
      };
    } catch {
      return {
        model: '',
        brand: '',
        androidVersion: '',
        sdk: '',
        resolution: cachedRes || { width: 1080, height: 1920 },
        batteryLevel: null,
        adbRoot: false,
        suAvailable: false,
        isRooted: false
      };
    }
  }

  async listDevices({ enrich = true } = {}) {
    const raw = await this.listDevicesRaw();
    if (!enrich) return raw;
    return Promise.all(
      raw.map(async (dev) => {
        if (dev.state !== 'device') {
          return {
            ...dev,
            displayName: dev.model || dev.serial,
            resolution: { width: 1080, height: 1920 },
            androidVersion: '',
            batteryLevel: null
          };
        }
        const summary = await this.getDeviceSummary(dev.serial);
        return {
          ...dev,
          model: summary.model || dev.model || dev.serial,
          brand: summary.brand || '',
          displayName: summary.model || dev.model || dev.serial,
          androidVersion: summary.androidVersion,
          sdk: summary.sdk,
          resolution: summary.resolution,
          batteryLevel: summary.batteryLevel,
          adbRoot: summary.adbRoot,
          suAvailable: summary.suAvailable,
          isRooted: summary.isRooted
        };
      })
    );
  }

  async connect(hostPort) {
    const target = String(hostPort || '').trim();
    if (!target) throw new Error('Host:port is required');
    const { stdout } = await this.exec(['connect', target], { timeout: 10000 });
    const out = String(stdout).trim();
    if (/failed to connect|unable to connect|cannot connect|connection refused/i.test(out)) {
      throw new Error(out);
    }
    return out;
  }

  async reconnectOffline() {
    const { stdout } = await this.exec(['reconnect', 'offline'], { silent: true, timeout: 8000 });
    return String(stdout).trim();
  }

  async restartServer() {
    await this.exec(['kill-server'], { timeout: 6000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    const { stdout } = await this.exec(['start-server'], { timeout: 10000 });
    return String(stdout || 'ADB server restarted').trim();
  }

  async disconnect(hostPort) {
    const target = String(hostPort || '').trim();
    const args = target ? ['disconnect', target] : ['disconnect'];
    const { stdout } = await this.exec(args, { timeout: 8000 });
    return String(stdout).trim();
  }

  async pair(hostPort, pairingCode) {
    const target = String(hostPort || '').trim();
    const code = String(pairingCode || '').trim();
    if (!target || !code) throw new Error('Host:port and pairing code are required');
    const { stdout } = await this.exec(['pair', target, code], { timeout: 12000 });
    return String(stdout).trim();
  }

  async getResolution(serial) {
    if (this.resolutionCache.has(serial)) {
      return this.resolutionCache.get(serial);
    }
    const summary = await this.getDeviceSummary(serial);
    return summary.resolution;
  }

  async captureRawScreencap(serial) {
    const { stdout } = await this.exec(['exec-out', 'screencap'], {
      serial,
      silent: true,
      encoding: 'buffer',
      timeout: 8000,
      maxBuffer: 48 * 1024 * 1024
    });
    if (!Buffer.isBuffer(stdout) || stdout.length < 16) {
      throw new Error('Device returned empty raw screencap');
    }
    const width = stdout.readUInt32LE(0);
    const height = stdout.readUInt32LE(4);
    const format = stdout.readUInt32LE(8);
    if (!width || !height || width > 8192 || height > 8192 || format !== 1) {
      throw new Error(`Unsupported raw screencap header: ${width}x${height} fmt=${format}`);
    }
    const pixelBytes = width * height * 4;
    let headerLen = 0;
    if (stdout.length === pixelBytes + 12) {
      headerLen = 12;
    } else if (stdout.length === pixelBytes + 16) {
      headerLen = 16;
    } else {
      throw new Error(`Raw screencap size mismatch: got ${stdout.length}, expected ${pixelBytes + 12}`);
    }
    return {
      format: 'rgba',
      width,
      height,
      buffer: stdout.subarray(headerLen)
    };
  }

  async captureFastFrame(serial) {
    const isLocalFast =
      serial.startsWith('127.0.0.1:') ||
      serial.startsWith('localhost:') ||
      serial.startsWith('emulator-') ||
      serial.startsWith('192.168.240.');

    if (isLocalFast && this.rawScreencapDisabled?.has(serial) !== true) {
      try {
        return await this.captureRawScreencap(serial);
      } catch {
        if (!this.rawScreencapDisabled) this.rawScreencapDisabled = new Set();
        this.rawScreencapDisabled.add(serial);
      }
    }

    const png = await this.captureScreenshot(serial);
    const width = png.length >= 24 ? png.readUInt32BE(16) : 1080;
    const height = png.length >= 24 ? png.readUInt32BE(20) : 1920;
    return {
      format: 'png',
      width,
      height,
      buffer: png
    };
  }

  async captureScreenshot(serial) {
    try {
      const { stdout } = await this.exec(['exec-out', 'screencap', '-p'], {
        serial,
        silent: true,
        encoding: 'buffer',
        timeout: 12000,
        maxBuffer: 32 * 1024 * 1024
      });
      if (isPngBuffer(stdout)) {
        return stdout;
      }
    } catch {
      // Fallback below
    }

    await this.exec(['shell', 'screencap -p /data/local/tmp/__aether_cap.png'], {
      serial,
      silent: true,
      timeout: 12000
    });
    const { stdout } = await this.exec(['exec-out', 'cat', '/data/local/tmp/__aether_cap.png'], {
      serial,
      silent: true,
      encoding: 'buffer',
      timeout: 12000,
      maxBuffer: 32 * 1024 * 1024
    });
    if (!isPngBuffer(stdout)) {
      throw new Error('Device returned invalid PNG screenshot');
    }
    return stdout;
  }

  async dumpUiHierarchy(serial, { compressed = false } = {}) {
    const flag = compressed ? '--compressed ' : '';
    const tmpFile = '/data/local/tmp/__aether_ui.xml';
    // Use `;` instead of `&&` because some Android 15 builds segfault on uiautomator process exit after writing valid XML
    const runDumpCmd = (useCompressed) => {
      const f = useCompressed ? '--compressed ' : '';
      return `rm -f ${tmpFile}; uiautomator dump ${f}${tmpFile} >/dev/null 2>&1; [ -s ${tmpFile} ] && cat ${tmpFile}`;
    };

    let rawXml = '';
    try {
      const { stdout } = await this.exec(['shell', runDumpCmd(compressed)], {
        serial,
        timeout: 15000,
        maxBuffer: 12 * 1024 * 1024
      });
      rawXml = String(stdout || '');
    } catch (firstErr) {
      const candidateOut = String(firstErr?.cause?.stdout || '');
      if (candidateOut.includes('</hierarchy>')) {
        rawXml = candidateOut;
      }
    }

    // Retry with --compressed / exec-out when playing animations/videos cause "could not get idle state"
    if (!rawXml.includes('</hierarchy>')) {
      try {
        const { stdout } = await this.exec(['shell', runDumpCmd(true)], {
          serial,
          timeout: 15000,
          maxBuffer: 12 * 1024 * 1024
        });
        rawXml = String(stdout || '');
      } catch (retryErr) {
        const retryOut = String(retryErr?.cause?.stdout || '');
        if (retryOut.includes('</hierarchy>')) rawXml = retryOut;
      }
    }

    if (!rawXml.includes('</hierarchy>')) {
      try {
        const { stdout } = await this.exec(
          ['exec-out', 'uiautomator', 'dump', '--compressed', '/dev/tty'],
          {
            serial,
            timeout: 15000,
            maxBuffer: 12 * 1024 * 1024
          }
        );
        rawXml = String(stdout || '');
      } catch (secondErr) {
        const fallbackOut = String(secondErr?.cause?.stdout || '');
        if (!fallbackOut.includes('</hierarchy>')) {
          throw secondErr;
        }
        rawXml = fallbackOut;
      }
    }

    const parsed = parseUiXml(rawXml);
    return {
      ...parsed,
      capturedAt: new Date().toISOString()
    };
  }

  async tap(serial, x, y) {
    const rx = Math.round(Number(x));
    const ry = Math.round(Number(y));
    await this.exec(['shell', 'input', 'tap', String(rx), String(ry)], { serial });
    return { x: rx, y: ry };
  }

  async longPress(serial, x, y, durationMs = 700) {
    const rx = Math.round(Number(x));
    const ry = Math.round(Number(y));
    const dur = Math.max(200, Math.round(Number(durationMs) || 700));
    await this.exec(['shell', 'input', 'swipe', String(rx), String(ry), String(rx), String(ry), String(dur)], {
      serial
    });
    return { x: rx, y: ry, durationMs: dur };
  }

  async swipe(serial, x1, y1, x2, y2, durationMs = 350) {
    const coords = [x1, y1, x2, y2].map((n) => Math.round(Number(n)));
    const dur = Math.max(50, Math.round(Number(durationMs) || 350));
    await this.exec(
      ['shell', 'input', 'swipe', ...coords.map(String), String(dur)],
      { serial }
    );
    return { x1: coords[0], y1: coords[1], x2: coords[2], y2: coords[3], durationMs: dur };
  }

  async scroll(serial, direction = 'down', { distancePct = 50, durationMs = 380 } = {}) {
    const resolution = await this.getResolution(serial);
    const { x1, y1, x2, y2 } = computeScrollCoords(resolution, direction, distancePct);
    return this.swipe(serial, x1, y1, x2, y2, durationMs);
  }

  async inputText(serial, text, { pressEnter = false, preserveNewlines = false } = {}) {
    const raw = String(text ?? '');
    if (raw.length > 0) {
      const ascii = normalizeAdbAscii(raw);
      const normalized = preserveNewlines ? ascii : ascii.replace(/\r?\n+/g, ' ').trim();
      const lineChunks = chunkPromptLines(normalized, 95);
      for (let li = 0; li < lineChunks.length; li++) {
        const chunks = lineChunks[li];
        for (const chunk of chunks) {
          if (!chunk) continue;
          const safeSingle = escapeSingleQuotesForSh(chunk);
          await this.exec(['shell', `input text '${safeSingle}'`], { serial, timeout: 30000 });
        }
        if (li < lineChunks.length - 1) {
          await this.keyevent(serial, 'ENTER');
        }
      }
    }
    if (pressEnter) {
      await this.keyevent(serial, 'ENTER');
    }
    return { length: raw.length, pressEnter };
  }

  async setClipboard(serial, text) {
    const safe = escapeSingleQuotesForSh(String(text ?? ''));
    try {
      await this.exec(['shell', `cmd clipboard set '${safe}'`], { serial, timeout: 6000 });
      return { ok: true, method: 'cmd-clipboard' };
    } catch {
      const b64 = Buffer.from(String(text ?? ''), 'utf8').toString('base64');
      await this.runRootShell(
        serial,
        `am broadcast -a clipper.set -e text "$(echo '${b64}' | base64 -d)" >/dev/null 2>&1 || cmd clipboard set '${safe}'`
      );
      return { ok: true, method: 'broadcast-fallback' };
    }
  }

  async pasteText(serial, text) {
    await this.setClipboard(serial, text);
    await this.keyevent(serial, 'PASTE');
    return { pasted: true, length: String(text ?? '').length };
  }

  async keyevent(serial, key) {
    const upper = String(key || '').toUpperCase().trim();
    const code = KEY_EVENT_MAP[upper] ?? (Number.isFinite(Number(key)) ? Number(key) : null);
    if (code === null) {
      throw new Error(`Unknown keyevent: ${key}`);
    }
    await this.exec(['shell', 'input', 'keyevent', String(code)], { serial });
    return { key: upper || String(code), code };
  }

  async expandNotifications(serial) {
    await this.exec(['shell', 'cmd', 'statusbar', 'expand-notifications'], { serial });
    return { expanded: true };
  }

  async listPackages(serial, { thirdPartyOnly = false } = {}) {
    const args = ['shell', 'pm', 'list', 'packages'];
    if (thirdPartyOnly) args.push('-3');
    const { stdout } = await this.exec(args, { serial, silent: true, timeout: 12000 });
    return String(stdout)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('package:'))
      .map((line) => line.slice('package:'.length))
      .sort((a, b) => a.localeCompare(b));
  }

  async isPackageInstalled(serial, packageName) {
    if (!packageName) return false;
    try {
      const { stdout } = await this.exec(['shell', 'pm', 'path', packageName], {
        serial,
        silent: true,
        timeout: 6000
      });
      return String(stdout || '').includes('package:');
    } catch {
      return false;
    }
  }

  async installFromPlayStore(serial, packageName, { timeoutMs = 150000, signal = null, onProgress = null } = {}) {
    const pkg = String(packageName || '').trim();
    if (!pkg) throw new Error('Package ID is required for Play Store install');

    const already = await this.isPackageInstalled(serial, pkg);
    if (already) {
      return { packageName: pkg, installed: true, alreadyInstalled: true };
    }

    const hasPlayStore = await this.isPackageInstalled(serial, 'com.android.vending');
    if (!hasPlayStore) {
      throw new Error('Google Play Store (com.android.vending) is not installed on this device');
    }

    const waitMs = (ms) =>
      new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('Install cancelled'));
        const t = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        function onAbort() {
          clearTimeout(t);
          reject(new Error('Install cancelled'));
        }
        signal?.addEventListener('abort', onAbort, { once: true });
      });

    const logPlay = (msg) => {
      onProgress?.(msg);
      this._recordLog({
        id: `${Date.now()}-play`,
        timestamp: new Date().toISOString(),
        serial,
        command: `playstore ${pkg}`,
        ok: true,
        durationMs: 0,
        output: msg
      });
    };

    logPlay(`Opening Play Store for ${pkg}...`);
    await this.exec(
      ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `market://details?id=${pkg}`, '-p', 'com.android.vending'],
      { serial, timeout: 12000 }
    );
    await waitMs(2800);

    // Find and click the Install button in Play Store
    let clickedInstall = false;
    const findDeadline = Date.now() + 18000;
    while (Date.now() < findDeadline && !clickedInstall) {
      if (signal?.aborted) throw new Error('Install cancelled');
      let ui = null;
      try {
        ui = await this.dumpUiHierarchy(serial);
      } catch {
        ui = null;
      }

      if (ui?.flatNodes?.length) {
        const installHits = [
          ...findMatchingNodes(ui.flatNodes, { text: 'Install', clickableOnly: true }),
          ...findMatchingNodes(ui.flatNodes, { contentDesc: 'Install', clickableOnly: true }),
          ...findMatchingNodes(ui.flatNodes, { text: 'Install' }),
          ...findMatchingNodes(ui.flatNodes, { contentDesc: 'Install' }),
          ...findMatchingNodes(ui.flatNodes, { text: 'Update' }),
          ...findMatchingNodes(ui.flatNodes, { text: 'Enable' })
        ].filter((n) => n.rect.width > 0 && n.rect.height > 0);

        if (installHits.length > 0) {
          logPlay(`Tapping Install on Play Store for ${pkg}...`);
          await this.tap(serial, installHits[0].center.x, installHits[0].center.y);
          clickedInstall = true;
          break;
        }

        const openHits = findMatchingNodes(ui.flatNodes, { text: 'Open' });
        if (openHits.length > 0 && (await this.isPackageInstalled(serial, pkg))) {
          return { packageName: pkg, installed: true, alreadyInstalled: true };
        }

        const signInHits = findMatchingNodes(ui.flatNodes, { text: 'Sign in' });
        if (signInHits.length > 0) {
          throw new Error('Google Play Store requires signing in to a Google account on this device');
        }
      }

      await waitMs(1500);
    }

    if (!clickedInstall) {
      throw new Error(`Could not find Play Store "Install" button for ${pkg} (check screen or Play Store region)`);
    }

    // Poll until Android package manager reports the app installed
    const installDeadline = Date.now() + Math.max(15000, timeoutMs);
    logPlay(`Downloading & installing ${pkg} from Play Store...`);
    while (Date.now() < installDeadline) {
      if (signal?.aborted) throw new Error('Install cancelled');
      await waitMs(2500);
      if (await this.isPackageInstalled(serial, pkg)) {
        logPlay(`${pkg} installed!`);
        return { packageName: pkg, installed: true, alreadyInstalled: false };
      }
    }

    throw new Error(`Timed out waiting for ${pkg} to finish installing from Play Store`);
  }

  async launchApp(
    serial,
    packageName,
    {
      fallbackPackages = [],
      fallbackUrl = '',
      autoInstallPlayStore = true,
      allowBrowserFallback = false,
      signal = null,
      onProgress = null
    } = {}
  ) {
    const candidates = [packageName, ...(fallbackPackages || [])].filter(Boolean);
    let targetPkg = null;

    if (candidates.length > 0) {
      try {
        const installed = new Set(await this.listPackages(serial));
        targetPkg = candidates.find((pkg) => installed.has(pkg)) || null;
      } catch {
        // Fallback to per-package check
        for (const pkg of candidates) {
          if (await this.isPackageInstalled(serial, pkg)) {
            targetPkg = pkg;
            break;
          }
        }
      }

      if (!targetPkg && autoInstallPlayStore) {
        const primaryPkg = candidates[0];
        await this.installFromPlayStore(serial, primaryPkg, { signal, onProgress });
        targetPkg = primaryPkg;
      } else if (!targetPkg) {
        targetPkg = candidates[0];
      }
    }

    if (targetPkg) {
      try {
        const { stdout } = await this.exec(
          ['shell', 'cmd', 'package', 'resolve-activity', '--brief', targetPkg],
          { serial, silent: true, timeout: 6000 }
        );
        const lines = String(stdout)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const component = lines.find((l) => l.includes('/'));
        if (component) {
          await this.exec(['shell', 'am', 'start', '-n', component], { serial, timeout: 10000 });
          return { packageName: targetPkg, component, mode: 'am-start' };
        }
      } catch {
        // Fallback to monkey
      }

      try {
        await this.exec(
          ['shell', 'monkey', '-p', targetPkg, '-c', 'android.intent.category.LAUNCHER', '1'],
          { serial, timeout: 10000 }
        );
        return { packageName: targetPkg, mode: 'monkey' };
      } catch (err) {
        if (!allowBrowserFallback || !fallbackUrl) throw err;
      }
    }

    if (fallbackUrl && (candidates.length === 0 || allowBrowserFallback)) {
      await this.openUrl(serial, fallbackUrl);
      return { packageName: targetPkg, url: fallbackUrl, mode: 'url-fallback' };
    }

    throw new Error(`App is not installed and Play Store auto-install is off: ${targetPkg || packageName}`);
  }

  async openUrl(serial, url) {
    const target = String(url || '').trim();
    if (!target) throw new Error('URL is required');
    await this.exec(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', target], {
      serial,
      timeout: 10000
    });
    return { url: target };
  }

  async forceStopApp(serial, packageName) {
    await this.exec(['shell', 'am', 'force-stop', packageName], { serial, timeout: 8000 });
    return { packageName, stopped: true };
  }

  async clearAppData(serial, packageName) {
    const { stdout } = await this.exec(['shell', 'pm', 'clear', packageName], { serial, timeout: 10000 });
    return { packageName, output: String(stdout).trim() };
  }

  async runShell(serial, command, { asRoot = false } = {}) {
    if (asRoot) {
      return this.runRootShell(serial, command);
    }
    const { stdout, stderr } = await this.exec(['shell', command], { serial, timeout: 25000 });
    return {
      stdout: String(stdout || ''),
      stderr: String(stderr || ''),
      asRoot: false
    };
  }

  async getRootStatus(serial) {
    let uid = '';
    let adbRoot = false;
    try {
      const { stdout } = await this.exec(['shell', 'id -u'], { serial, silent: true, timeout: 4000 });
      uid = String(stdout).trim();
      adbRoot = uid === '0';
    } catch {
      adbRoot = false;
    }

    let suAvailable = adbRoot;
    if (!adbRoot) {
      try {
        const { stdout } = await this.exec(['shell', 'su -c id'], { serial, silent: true, timeout: 4000 });
        suAvailable = String(stdout).includes('uid=0');
      } catch {
        suAvailable = false;
      }
    }

    const status = { uid, adbRoot, suAvailable, isRooted: adbRoot || suAvailable };
    this.rootCache.set(serial, status);
    return status;
  }

  async enableAdbRoot(serial) {
    const { stdout, stderr } = await this.exec(['root'], { serial, timeout: 10000 });
    const status = await this.getRootStatus(serial);
    return {
      output: String(stdout || stderr || '').trim(),
      ...status
    };
  }

  async runRootShell(serial, command) {
    const cached = this.rootCache.get(serial) || (await this.getRootStatus(serial));
    if (cached.adbRoot) {
      const { stdout, stderr } = await this.exec(['shell', command], { serial, timeout: 25000 });
      return { stdout: String(stdout || ''), stderr: String(stderr || ''), asRoot: true };
    }
    const wrapped = `su -c '${escapeSingleQuotesForSh(command)}'`;
    const { stdout, stderr } = await this.exec(['shell', wrapped], { serial, timeout: 25000 });
    return { stdout: String(stdout || ''), stderr: String(stderr || ''), asRoot: true };
  }

  async listFiles(serial, dirPath = '/sdcard', { asRoot = false } = {}) {
    const safePath = escapeSingleQuotesForSh(dirPath || '/sdcard');
    const cmd = `ls -la '${safePath}'`;
    const res = asRoot ? await this.runRootShell(serial, cmd) : await this.runShell(serial, cmd);
    return {
      path: dirPath || '/sdcard',
      entries: parseLsOutput(res.stdout, dirPath || '/sdcard')
    };
  }

  async pullFile(serial, remotePath, localDestPath, { asRoot = false } = {}) {
    await fs.mkdir(path.dirname(localDestPath), { recursive: true });
    if (!asRoot) {
      await this.exec(['pull', remotePath, localDestPath], { serial, timeout: 60000 });
      return { remotePath, localDestPath };
    }
    const tempRemote = `/data/local/tmp/__aether_pull_${Date.now()}`;
    const safeRemote = escapeSingleQuotesForSh(remotePath);
    await this.runRootShell(serial, `cp '${safeRemote}' '${tempRemote}' && chmod 644 '${tempRemote}'`);
    try {
      await this.exec(['pull', tempRemote, localDestPath], { serial, timeout: 60000 });
    } finally {
      await this.runRootShell(serial, `rm -f '${tempRemote}'`).catch(() => {});
    }
    return { remotePath, localDestPath };
  }

  async pushFile(serial, localPath, remotePath, { asRoot = false } = {}) {
    if (!asRoot) {
      await this.exec(['push', localPath, remotePath], { serial, timeout: 60000 });
      return { localPath, remotePath };
    }
    const tempRemote = `/data/local/tmp/__aether_push_${Date.now()}`;
    await this.exec(['push', localPath, tempRemote], { serial, timeout: 60000 });
    const safeRemote = escapeSingleQuotesForSh(remotePath);
    await this.runRootShell(serial, `mv '${tempRemote}' '${safeRemote}'`);
    return { localPath, remotePath };
  }

  async deleteRemotePath(serial, remotePath, { asRoot = false } = {}) {
    const safeRemote = escapeSingleQuotesForSh(remotePath);
    const cmd = `rm -rf '${safeRemote}'`;
    if (asRoot) return this.runRootShell(serial, cmd);
    return this.runShell(serial, cmd);
  }

  async installApk(serial, localApkPath, { grantPermissions = true } = {}) {
    const args = ['install', '-r'];
    if (grantPermissions) args.push('-g');
    args.push(localApkPath);
    const { stdout } = await this.exec(args, { serial, timeout: 120000 });
    return { output: String(stdout).trim() };
  }

  async setPackageEnabled(serial, packageName, enabled, { asRoot = true } = {}) {
    const cmd = enabled ? `pm enable ${packageName}` : `pm disable-user --user 0 ${packageName}`;
    return asRoot ? this.runRootShell(serial, cmd) : this.runShell(serial, cmd);
  }

  async grantPermission(serial, packageName, permission) {
    const { stdout } = await this.exec(['shell', 'pm', 'grant', packageName, permission], { serial });
    return { packageName, permission, output: String(stdout).trim() };
  }

  async setSystemControl(serial, control, value) {
    switch (control) {
      case 'stay_on':
        return this.runRootShell(serial, `svc power stayon ${value ? 'true' : 'false'}`);
      case 'wifi':
        return this.runRootShell(serial, `svc wifi ${value ? 'enable' : 'disable'}`);
      case 'data':
        return this.runRootShell(serial, `svc data ${value ? 'enable' : 'disable'}`);
      case 'airplane':
        return this.runRootShell(serial, `cmd connectivity airplane-mode ${value ? 'enable' : 'disable'}`);
      case 'wm_size':
        return this.runShell(serial, `wm size ${value || 'reset'}`);
      case 'wm_density':
        return this.runShell(serial, `wm density ${value || 'reset'}`);
      case 'reboot':
        await this.exec(['reboot', ...(value ? [String(value)] : [])], { serial, timeout: 10000 });
        return { rebooting: true, mode: value || 'normal' };
      default:
        throw new Error(`Unknown system control: ${control}`);
    }
  }

  getScreenRecordStatus(serial) {
    const active = this.activeRecordings.get(serial);
    return active
      ? { recording: true, remotePath: active.remotePath, startedAt: active.startedAt }
      : { recording: false };
  }

  async startScreenRecord(serial, { remotePath = '', bitRate = 6000000, timeLimitSec = 180 } = {}) {
    if (this.activeRecordings.has(serial)) {
      throw new Error('Screen recording is already active on this device');
    }
    const targetPath = remotePath || `/sdcard/Movies/aether_rec_${Date.now()}.mp4`;
    const child = spawn(
      this.adbPath,
      [
        '-s',
        serial,
        'shell',
        'screenrecord',
        '--bit-rate',
        String(bitRate),
        '--time-limit',
        String(Math.min(180, Math.max(5, Number(timeLimitSec) || 180))),
        targetPath
      ],
      { windowsHide: true }
    );
    const entry = {
      child,
      remotePath: targetPath,
      startedAt: new Date().toISOString()
    };
    this.activeRecordings.set(serial, entry);
    child.on('exit', () => {
      if (this.activeRecordings.get(serial)?.child === child) {
        this.activeRecordings.delete(serial);
      }
    });
    this._recordLog({
      id: `${Date.now()}-rec`,
      timestamp: new Date().toISOString(),
      serial,
      command: `adb -s ${serial} shell screenrecord ${targetPath}`,
      ok: true,
      durationMs: 0,
      output: 'Recording started'
    });
    return { recording: true, remotePath: targetPath, startedAt: entry.startedAt };
  }

  async stopScreenRecord(serial) {
    const entry = this.activeRecordings.get(serial);
    const remotePath = entry?.remotePath || '';
    try {
      await this.exec(['shell', 'pkill -2 screenrecord'], { serial, silent: true, timeout: 5000 });
    } catch {
      // process may already have stopped
    }
    if (entry?.child) {
      try {
        entry.child.kill('SIGINT');
      } catch {
        // ignore
      }
      this.activeRecordings.delete(serial);
    }
    // Allow Android media muxer a moment to finalize MP4 header
    await new Promise((r) => setTimeout(r, 900));
    return { recording: false, remotePath };
  }
}
