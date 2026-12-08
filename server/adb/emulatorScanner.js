import net from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const EMULATOR_PORT_PROFILES = [
  // MuMuPlayer 12 (multiple instances step by 32 from 16384)
  { host: '127.0.0.1', port: 16384, kind: 'MuMuPlayer 12' },
  { host: '127.0.0.1', port: 16416, kind: 'MuMuPlayer 12' },
  { host: '127.0.0.1', port: 16448, kind: 'MuMuPlayer 12' },
  { host: '127.0.0.1', port: 16480, kind: 'MuMuPlayer 12' },
  { host: '127.0.0.1', port: 16512, kind: 'MuMuPlayer 12' },
  // MuMuPlayer 6 / Pro / Wine
  { host: '127.0.0.1', port: 7555, kind: 'MuMuPlayer' },
  // Standard / LDPlayer / Android Studio / BlueStacks
  { host: '127.0.0.1', port: 5555, kind: 'Emulator / TCP ADB' },
  { host: '127.0.0.1', port: 5557, kind: 'LDPlayer / Emulator' },
  { host: '127.0.0.1', port: 5559, kind: 'LDPlayer / Emulator' },
  { host: '127.0.0.1', port: 5561, kind: 'LDPlayer / Emulator' },
  { host: '127.0.0.1', port: 5563, kind: 'LDPlayer / Emulator' },
  // BlueStacks
  { host: '127.0.0.1', port: 5565, kind: 'BlueStacks' },
  { host: '127.0.0.1', port: 5575, kind: 'BlueStacks' },
  { host: '127.0.0.1', port: 5585, kind: 'BlueStacks' },
  { host: '127.0.0.1', port: 5595, kind: 'BlueStacks' },
  // NoxPlayer
  { host: '127.0.0.1', port: 62001, kind: 'NoxPlayer' },
  { host: '127.0.0.1', port: 62025, kind: 'NoxPlayer' },
  { host: '127.0.0.1', port: 62026, kind: 'NoxPlayer' },
  { host: '127.0.0.1', port: 62027, kind: 'NoxPlayer' },
  { host: '127.0.0.1', port: 62028, kind: 'NoxPlayer' },
  // MEmu
  { host: '127.0.0.1', port: 21503, kind: 'MEmu' },
  { host: '127.0.0.1', port: 21513, kind: 'MEmu' },
  { host: '127.0.0.1', port: 21523, kind: 'MEmu' },
  // Waydroid default container IP on Linux
  { host: '192.168.240.112', port: 5555, kind: 'Waydroid' }
];

export function probeTcpPort(host, port, timeoutMs = 150) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (open) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(open);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

export async function detectWaydroidEndpoints() {
  if (process.platform !== 'linux') return [];
  const endpoints = [];

  try {
    const { stdout } = await execFileAsync('waydroid', ['status'], { timeout: 1500 });
    const text = String(stdout || '');
    const ipMatch = text.match(/IP address:\s*(\d+\.\d+\.\d+\.\d+)/i);
    if (ipMatch?.[1]) {
      endpoints.push({ host: ipMatch[1], port: 5555, kind: 'Waydroid' });
    }
  } catch {
    // waydroid CLI not installed or container stopped
  }

  try {
    const { stdout } = await execFileAsync('ip', ['neigh', 'show', 'dev', 'waydroid0'], { timeout: 1000 });
    for (const line of String(stdout || '').split(/\r?\n/)) {
      const m = line.match(/^(\d+\.\d+\.\d+\.\d+)\s+/);
      if (m?.[1]) {
        endpoints.push({ host: m[1], port: 5555, kind: 'Waydroid' });
      }
    }
  } catch {
    // waydroid0 interface not present
  }

  return endpoints;
}

export async function detectMdnsEndpoints(adbPath = 'adb') {
  try {
    const { stdout } = await execFileAsync(adbPath, ['mdns', 'services'], {
      timeout: 1500,
      windowsHide: true
    });
    const endpoints = [];
    for (const line of String(stdout || '').split(/\r?\n/)) {
      // Example: adb-XYZ  _adb-tls-connect._tcp  192.168.1.42:38123
      if (!line.includes('_adb-tls-connect._tcp')) continue;
      const m = line.match(/(\d+\.\d+\.\d+\.\d+):(\d+)/);
      if (m) {
        endpoints.push({ host: m[1], port: Number(m[2]), kind: 'Wi-Fi (mDNS)' });
      }
    }
    return endpoints;
  } catch {
    return [];
  }
}

export async function scanEmulatorEndpoints({ adbPath = 'adb', extraTargets = [] } = {}) {
  const [waydroidTargets, mdnsTargets] = await Promise.all([
    detectWaydroidEndpoints(),
    detectMdnsEndpoints(adbPath)
  ]);

  const seen = new Set();
  const candidates = [];
  for (const item of [...waydroidTargets, ...mdnsTargets, ...EMULATOR_PORT_PROFILES, ...extraTargets]) {
    if (!item?.host || !item?.port) continue;
    const serial = `${item.host}:${item.port}`;
    if (seen.has(serial)) continue;
    seen.add(serial);
    candidates.push({ ...item, serial });
  }

  const results = await Promise.all(
    candidates.map(async (c) => {
      const open = await probeTcpPort(c.host, c.port, c.host === '127.0.0.1' ? 120 : 180);
      return open ? c : null;
    })
  );

  return results.filter(Boolean);
}

export function classifyDeviceKind(dev, mumuInfo = null) {
  if (mumuInfo) return 'MuMuPlayer';
  const serial = String(dev?.serial || '');
  const model = String(dev?.model || '').toLowerCase();
  const brand = String(dev?.brand || '').toLowerCase();
  const product = String(dev?.product || '').toLowerCase();
  const device = String(dev?.device || '').toLowerCase();

  if (model.includes('waydroid') || brand.includes('waydroid') || product.includes('waydroid') || device.includes('waydroid')) {
    return 'Waydroid';
  }
  if (serial.startsWith('emulator-')) {
    return 'Android Studio / AVD';
  }
  if (serial.endsWith(':16384') || serial.endsWith(':16416') || serial.endsWith(':16448') || serial.endsWith(':7555') || model.includes('mumu')) {
    return 'MuMuPlayer';
  }
  if (model.includes('ldplayer') || brand.includes('ldplayer')) {
    return 'LDPlayer';
  }
  if (serial.endsWith(':62001') || serial.endsWith(':62025') || model.includes('nox')) {
    return 'NoxPlayer';
  }
  if (serial.endsWith(':21503') || model.includes('memu')) {
    return 'MEmu';
  }
  if (model.includes('bluestacks')) {
    return 'BlueStacks';
  }
  if (model.includes('sdk_gphone') || product.includes('sdk_gphone') || device.includes('emu64')) {
    return 'Android Studio / AVD';
  }
  if (serial.includes(':')) {
    return 'Wi-Fi / TCP ADB';
  }
  return 'USB Device';
}

