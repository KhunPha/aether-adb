import fs from 'node:fs/promises';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

async function fileExists(targetPath) {
  if (!targetPath) return false;
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function commandInPath(cmd) {
  const tool = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(tool, [cmd], { timeout: 3000 });
    const first = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

export async function resolveAdbPath(preferredPath = '') {
  if (preferredPath && (await fileExists(preferredPath))) {
    return preferredPath;
  }

  const fromPath = await commandInPath(process.platform === 'win32' ? 'adb.exe' : 'adb');
  if (fromPath && (await fileExists(fromPath))) {
    return fromPath;
  }

  const home = os.homedir();
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const candidates = [
      androidHome ? path.join(androidHome, 'platform-tools', 'adb.exe') : '',
      path.join(localAppData, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
      'C:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\adb.exe',
      'C:\\Program Files\\Netease\\MuMuPlayerGlobal-12.0\\shell\\adb.exe',
      'C:\\Program Files\\Netease\\MuMuPlayer-12.0\\shell\\adb.exe',
      'D:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\adb.exe',
      'C:\\LDPlayer\\LDPlayer9\\adb.exe',
      'C:\\LDPlayer\\LDPlayer4.0\\adb.exe',
      'C:\\Program Files\\BlueStacks_nxt\\HD-Adb.exe',
      'C:\\Program Files (x86)\\Nox\\bin\\nox_adb.exe',
      'C:\\platform-tools\\adb.exe',
      'C:\\adb\\adb.exe'
    ].filter(Boolean);

    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        return candidate;
      }
    }
  } else {
    const candidates = [
      androidHome ? path.join(androidHome, 'platform-tools', 'adb') : '',
      path.join(home, 'Android', 'Sdk', 'platform-tools', 'adb'),
      path.join(home, 'android-sdk', 'platform-tools', 'adb'),
      '/usr/bin/adb',
      '/usr/local/bin/adb',
      '/snap/bin/adb',
      '/opt/android-sdk/platform-tools/adb',
      '/opt/genymobile/genymotion/tools/adb'
    ].filter(Boolean);

    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        return candidate;
      }
    }
  }

  return 'adb';
}

export async function resolveMuMuManagerPath(preferredPath = '') {
  if (preferredPath && (await fileExists(preferredPath))) {
    return preferredPath;
  }

  if (process.platform !== 'win32') {
    return null;
  }

  const candidates = [
    'C:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\MuMuManager.exe',
    'C:\\Program Files\\Netease\\MuMuPlayerGlobal-12.0\\shell\\MuMuManager.exe',
    'C:\\Program Files\\Netease\\MuMuPlayer-12.0\\shell\\MuMuManager.exe',
    'C:\\Program Files (x86)\\Netease\\MuMuPlayer\\nx_main\\MuMuManager.exe',
    'D:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\MuMuManager.exe'
  ];

  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }

  return null;
}
