import { EventEmitter } from 'node:events';
import { scanEmulatorEndpoints, classifyDeviceKind } from './emulatorScanner.js';

function encodeBinaryFrame({ serial, format, width, height, buffer }) {
  const serialBuf = Buffer.from(String(serial || ''), 'utf8');
  const serialLen = Math.min(255, serialBuf.length);
  const header = Buffer.allocUnsafe(14 + serialLen);
  header[0] = 0x41; // 'A'
  header[1] = 0x46; // 'F'
  header[2] = 0x30; // '0'
  header[3] = 0x31; // '1'
  header[4] = format === 'rgba' ? 2 : 1;
  header.writeUInt32LE(width >>> 0, 5);
  header.writeUInt32LE(height >>> 0, 9);
  header[13] = serialLen;
  serialBuf.copy(header, 14, 0, serialLen);
  return Buffer.concat([header, buffer]);
}

export class DeviceMonitor extends EventEmitter {
  constructor({ adbClient, mumuClient, getSettings }) {
    super();
    this.adbClient = adbClient;
    this.mumuClient = mumuClient;
    this.getSettings = getSettings;

    this.devices = [];
    this.mumuInstances = [];
    this.detectedEmulators = [];
    this.autoConnectedSerials = new Set();
    this.pollTimer = null;
    this.polling = false;
    this.lastScanAt = 0;

    // Map<serial, { clients: Map<WebSocket, number>, running: boolean, capturing: boolean, timer: NodeJS.Timeout | null }>
    this.streams = new Map();
  }

  start() {
    this.refreshNow({ forceScan: true });
    this.pollTimer = setInterval(() => {
      this.refreshNow().catch(() => {});
    }, 3000);
  }

  stop() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const stream of this.streams.values()) {
      if (stream.timer) clearTimeout(stream.timer);
    }
    this.streams.clear();
  }

  async scanAndConnectAll({ force = true } = {}) {
    const now = Date.now();
    if (!force && now - this.lastScanAt < 8000) {
      return this.detectedEmulators;
    }
    this.lastScanAt = now;

    const endpoints = await scanEmulatorEndpoints({
      adbPath: this.adbClient.adbPath
    });
    this.detectedEmulators = endpoints;

    const rawDevices = await this.adbClient.listDevices({ enrich: false }).catch(() => []);
    const connectedSet = new Set(rawDevices.map((d) => d.serial));

    // Avoid duplicate TCP connection for already-attached Android Studio AVDs (emulator-5554 -> 127.0.0.1:5555)
    for (const serial of connectedSet) {
      const m = serial.match(/^emulator-(\d+)$/);
      if (m) {
        const adbPort = Number(m[1]) + 1;
        connectedSet.add(`127.0.0.1:${adbPort}`);
        connectedSet.add(`localhost:${adbPort}`);
      }
    }

    const connectedResults = [];

    for (const ep of endpoints) {
      if (connectedSet.has(ep.serial)) continue;
      if (!force && this.autoConnectedSerials.has(ep.serial)) continue;
      this.autoConnectedSerials.add(ep.serial);
      try {
        const output = await this.adbClient.connect(ep.serial);
        connectedResults.push({ serial: ep.serial, kind: ep.kind, output });
      } catch {
        // Retry on explicit scan or later
      }
    }
    return { endpoints, connected: connectedResults };
  }

  async refreshNow({ forceScan = false } = {}) {
    if (this.polling) return { devices: this.devices, mumuInstances: this.mumuInstances, detectedEmulators: this.detectedEmulators };
    this.polling = true;
    try {
      const settings = await this.getSettings();
      const [mumuInstances, rawDevicesInitial] = await Promise.all([
        this.mumuClient.listInstances(),
        this.adbClient.listDevices({ enrich: true }).catch(() => [])
      ]);

      let devices = rawDevicesInitial;
      let didConnect = false;

      // Auto-recover offline devices (e.g., stale TCP/emulator sockets)
      const offlineDevices = devices.filter((d) => d.state === 'offline');
      if (offlineDevices.length > 0 && (!this.lastOfflineRecoveryAt || Date.now() - this.lastOfflineRecoveryAt > 12000)) {
        this.lastOfflineRecoveryAt = Date.now();
        await this.adbClient.reconnectOffline?.().catch(() => {});
        for (const off of offlineDevices) {
          if (off.serial.includes(':')) {
            await this.adbClient.disconnect(off.serial).catch(() => {});
            await this.adbClient.connect(off.serial).catch(() => {});
          }
        }
        didConnect = true;
      }

      if ((settings.autoConnectMuMu ?? true) && mumuInstances.length > 0) {
        const connectedSet = new Set(devices.map((d) => d.serial));
        for (const inst of mumuInstances) {
          if (inst.isAndroidStarted && inst.adbSerial) {
            if (!connectedSet.has(inst.adbSerial) && !this.autoConnectedSerials.has(inst.adbSerial)) {
              this.autoConnectedSerials.add(inst.adbSerial);
              try {
                await this.adbClient.connect(inst.adbSerial);
                didConnect = true;
              } catch {
                this.autoConnectedSerials.delete(inst.adbSerial);
              }
            }
          } else if (inst.adbSerial) {
            this.autoConnectedSerials.delete(inst.adbSerial);
          }
        }
      }

      if (settings.autoConnectEmulators !== false && (forceScan || Date.now() - this.lastScanAt >= 9000)) {
        const scanRes = await this.scanAndConnectAll({ force: forceScan });
        if (scanRes?.connected?.length > 0) {
          didConnect = true;
        }
      }

      if (didConnect) {
        devices = await this.adbClient.listDevices({ enrich: true }).catch(() => devices);
      }

      // Tag devices matching MuMuPlayer instances or known emulators
      const mumuBySerial = new Map(
        mumuInstances.filter((m) => m.adbSerial).map((m) => [m.adbSerial, m])
      );
      devices = devices.map((dev) => {
        const mumu = mumuBySerial.get(dev.serial);
        const emulatorType = classifyDeviceKind(dev, mumu);
        return mumu
          ? {
              ...dev,
              isMuMu: true,
              emulatorType,
              mumuIndex: mumu.index,
              displayName: `${mumu.name} (${dev.model || dev.serial})`
            }
          : {
              ...dev,
              emulatorType
            };
      });

      const snapshotChanged =
        JSON.stringify(devices) !== JSON.stringify(this.devices) ||
        JSON.stringify(mumuInstances) !== JSON.stringify(this.mumuInstances);

      this.devices = devices;
      this.mumuInstances = mumuInstances;

      if (snapshotChanged) {
        this.emit('state', {
          devices: this.devices,
          mumuInstances: this.mumuInstances,
          detectedEmulators: this.detectedEmulators
        });
      }
      return {
        devices: this.devices,
        mumuInstances: this.mumuInstances,
        detectedEmulators: this.detectedEmulators
      };
    } finally {
      this.polling = false;
    }
  }

  subscribeStream(ws, serial, fps = 10) {
    if (!serial) return;
    let entry = this.streams.get(serial);
    if (!entry) {
      entry = {
        clients: new Map(), // ws -> fps
        running: false,
        capturing: false,
        timer: null
      };
      this.streams.set(serial, entry);
    }
    entry.clients.set(ws, Math.max(0.5, Math.min(30, Number(fps) || 10)));
    if (!entry.running) {
      this._pumpStream(serial);
    }
  }

  unsubscribeClient(ws, serial = null) {
    const targets = serial ? [serial] : Array.from(this.streams.keys());
    for (const key of targets) {
      const entry = this.streams.get(key);
      if (!entry) continue;
      entry.clients.delete(ws);
      if (entry.clients.size === 0) {
        if (entry.timer) clearTimeout(entry.timer);
        this.streams.delete(key);
      }
    }
  }

  triggerImmediateCapture(serial) {
    const entry = this.streams.get(serial);
    if (!entry || entry.clients.size === 0 || entry.capturing) return;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    setTimeout(() => {
      this._pumpStream(serial);
    }, 35);
  }

  async captureOnceForClients(serial) {
    const entry = this.streams.get(serial);
    if (entry) entry.capturing = true;
    try {
      const frame = await this.adbClient.captureFastFrame(serial);
      const packet = encodeBinaryFrame({
        serial,
        format: frame.format,
        width: frame.width,
        height: frame.height,
        buffer: frame.buffer
      });

      const currentEntry = this.streams.get(serial);
      if (currentEntry) {
        for (const ws of currentEntry.clients.keys()) {
          if (ws.readyState === 1 && ws.bufferedAmount < 16 * 1024 * 1024) {
            ws.send(packet, { binary: true });
          }
        }
      }
      return { width: frame.width, height: frame.height };
    } catch (err) {
      const currentEntry = this.streams.get(serial);
      if (currentEntry) {
        const errPayload = JSON.stringify({
          type: 'frame_error',
          serial,
          error: err.message
        });
        for (const ws of currentEntry.clients.keys()) {
          if (ws.readyState === 1) ws.send(errPayload);
        }
      }
      return null;
    } finally {
      const currentEntry = this.streams.get(serial);
      if (currentEntry) currentEntry.capturing = false;
    }
  }

  async _pumpStream(serial) {
    const entry = this.streams.get(serial);
    if (!entry || entry.clients.size === 0) {
      if (entry) entry.running = false;
      return;
    }

    entry.running = true;
    const started = Date.now();
    await this.captureOnceForClients(serial);

    const stillEntry = this.streams.get(serial);
    if (!stillEntry || stillEntry.clients.size === 0) {
      if (stillEntry) stillEntry.running = false;
      return;
    }

    const maxFps = Math.max(...Array.from(stillEntry.clients.values()));
    const targetIntervalMs = Math.round(1000 / Math.max(0.5, maxFps));
    const elapsed = Date.now() - started;
    const waitMs = Math.max(4, targetIntervalMs - elapsed);

    stillEntry.timer = setTimeout(() => {
      this._pumpStream(serial);
    }, waitMs);
  }
}
