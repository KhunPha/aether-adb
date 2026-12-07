import { EventEmitter } from 'node:events';

function readPngDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return { width: 1080, height: 1920 };
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height) return { width: 1080, height: 1920 };
  return { width, height };
}

export class DeviceMonitor extends EventEmitter {
  constructor({ adbClient, mumuClient, getSettings }) {
    super();
    this.adbClient = adbClient;
    this.mumuClient = mumuClient;
    this.getSettings = getSettings;

    this.devices = [];
    this.mumuInstances = [];
    this.autoConnectedSerials = new Set();
    this.pollTimer = null;
    this.polling = false;

    // Map<serial, { fps: number, clients: Set<WebSocket>, active: boolean, timer: NodeJS.Timeout | null }>
    this.streams = new Map();
  }

  start() {
    this.refreshNow();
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

  async refreshNow() {
    if (this.polling) return { devices: this.devices, mumuInstances: this.mumuInstances };
    this.polling = true;
    try {
      const settings = await this.getSettings();
      const [mumuInstances, rawDevices] = await Promise.all([
        this.mumuClient.listInstances(),
        this.adbClient.listDevices({ enrich: true }).catch(() => [])
      ]);

      let devices = rawDevices;

      if (settings.autoConnectMuMu && mumuInstances.length > 0) {
        const connectedSet = new Set(rawDevices.map((d) => d.serial));
        let didConnect = false;
        for (const inst of mumuInstances) {
          if (inst.isAndroidStarted && inst.adbSerial) {
            if (!connectedSet.has(inst.adbSerial) && !this.autoConnectedSerials.has(inst.adbSerial)) {
              this.autoConnectedSerials.add(inst.adbSerial);
              try {
                await this.adbClient.connect(inst.adbSerial);
                didConnect = true;
              } catch {
                // Retry later if user restarts VM
                this.autoConnectedSerials.delete(inst.adbSerial);
              }
            }
          } else if (inst.adbSerial) {
            this.autoConnectedSerials.delete(inst.adbSerial);
          }
        }
        if (didConnect) {
          devices = await this.adbClient.listDevices({ enrich: true }).catch(() => rawDevices);
        }
      }

      // Tag devices matching MuMuPlayer instances
      const mumuBySerial = new Map(
        mumuInstances.filter((m) => m.adbSerial).map((m) => [m.adbSerial, m])
      );
      devices = devices.map((dev) => {
        const mumu = mumuBySerial.get(dev.serial);
        return mumu
          ? {
              ...dev,
              isMuMu: true,
              mumuIndex: mumu.index,
              displayName: `${mumu.name} (${dev.model || dev.serial})`
            }
          : dev;
      });

      const snapshotChanged =
        JSON.stringify(devices) !== JSON.stringify(this.devices) ||
        JSON.stringify(mumuInstances) !== JSON.stringify(this.mumuInstances);

      this.devices = devices;
      this.mumuInstances = mumuInstances;

      if (snapshotChanged) {
        this.emit('state', { devices: this.devices, mumuInstances: this.mumuInstances });
      }
      return { devices: this.devices, mumuInstances: this.mumuInstances };
    } finally {
      this.polling = false;
    }
  }

  subscribeStream(ws, serial, fps = 2) {
    if (!serial) return;
    let entry = this.streams.get(serial);
    if (!entry) {
      entry = {
        clients: new Map(), // ws -> fps
        running: false,
        timer: null
      };
      this.streams.set(serial, entry);
    }
    entry.clients.set(ws, Math.max(0.5, Math.min(8, Number(fps) || 2)));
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

  async captureOnceForClients(serial) {
    try {
      const png = await this.adbClient.captureScreenshot(serial);
      const { width, height } = readPngDimensions(png);
      const payload = JSON.stringify({
        type: 'frame',
        serial,
        width,
        height,
        capturedAt: new Date().toISOString(),
        dataUrl: `data:image/png;base64,${png.toString('base64')}`
      });
      const entry = this.streams.get(serial);
      if (entry) {
        for (const ws of entry.clients.keys()) {
          if (ws.readyState === 1) ws.send(payload);
        }
      }
      return { width, height };
    } catch (err) {
      const entry = this.streams.get(serial);
      if (entry) {
        const errPayload = JSON.stringify({
          type: 'frame_error',
          serial,
          error: err.message
        });
        for (const ws of entry.clients.keys()) {
          if (ws.readyState === 1) ws.send(errPayload);
        }
      }
      return null;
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
    const waitMs = Math.max(80, targetIntervalMs - elapsed);

    stillEntry.timer = setTimeout(() => {
      this._pumpStream(serial);
    }, waitMs);
  }
}
