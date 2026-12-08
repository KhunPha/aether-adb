import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { classifyDeviceKind, probeTcpPort, scanEmulatorEndpoints } from '../server/adb/emulatorScanner.js';
import { AdbClient } from '../server/adb/adbClient.js';

test('classifyDeviceKind identifies MuMu, LDPlayer, Waydroid, Android Studio AVD, Nox, and USB', () => {
  assert.equal(classifyDeviceKind({ serial: '127.0.0.1:16384', model: 'Phone' }), 'MuMuPlayer');
  assert.equal(classifyDeviceKind({ serial: '127.0.0.1:5555', model: 'Waydroid x86_64' }), 'Waydroid');
  assert.equal(classifyDeviceKind({ serial: '192.168.240.112:5555', model: 'Pixel', brand: 'waydroid' }), 'Waydroid');
  assert.equal(classifyDeviceKind({ serial: 'emulator-5554', model: 'sdk_gphone64_x86_64' }), 'Android Studio / AVD');
  assert.equal(classifyDeviceKind({ serial: '127.0.0.1:5557', model: 'LDPlayer' }), 'LDPlayer');
  assert.equal(classifyDeviceKind({ serial: '127.0.0.1:62001', model: 'SM-G977N' }), 'NoxPlayer');
  assert.equal(classifyDeviceKind({ serial: 'R58M12345AB', model: 'Galaxy S23' }), 'USB Device');
  assert.equal(classifyDeviceKind({ serial: '192.168.1.50:5555', model: 'Pixel 8' }), 'Wi-Fi / TCP ADB');
});

test('probeTcpPort and scanEmulatorEndpoints detect an open local TCP port', async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const isOpen = await probeTcpPort('127.0.0.1', port, 300);
    assert.equal(isOpen, true);

    const found = await scanEmulatorEndpoints({
      adbPath: 'nonexistent-adb-binary-for-test',
      extraTargets: [{ host: '127.0.0.1', port, kind: 'Test Emulator' }]
    });
    assert.ok(found.some((e) => e.port === port && e.kind === 'Test Emulator'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('AdbClient.captureRawScreencap parses 12-byte and 16-byte RGBA headers', async () => {
  const client = new AdbClient({ adbPath: 'adb' });
  const width = 2;
  const height = 2;
  const pixelBytes = width * height * 4;

  // 12-byte header (Android <= 11)
  const buf12 = Buffer.alloc(12 + pixelBytes, 0xaa);
  buf12.writeUInt32LE(width, 0);
  buf12.writeUInt32LE(height, 4);
  buf12.writeUInt32LE(1, 8);
  client.exec = async () => ({ stdout: buf12, stderr: '' });
  const res12 = await client.captureRawScreencap('127.0.0.1:16384');
  assert.equal(res12.format, 'rgba');
  assert.equal(res12.width, 2);
  assert.equal(res12.height, 2);
  assert.equal(res12.buffer.length, pixelBytes);

  // 16-byte header (Android 12+ with colorspace field)
  const buf16 = Buffer.alloc(16 + pixelBytes, 0xbb);
  buf16.writeUInt32LE(width, 0);
  buf16.writeUInt32LE(height, 4);
  buf16.writeUInt32LE(1, 8);
  buf16.writeUInt32LE(0, 12);
  client.exec = async () => ({ stdout: buf16, stderr: '' });
  const res16 = await client.captureRawScreencap('127.0.0.1:16384');
  assert.equal(res16.format, 'rgba');
  assert.equal(res16.buffer.length, pixelBytes);
});

