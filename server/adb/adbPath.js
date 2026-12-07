import fs from 'node:fs/promises';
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

  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(localAppData, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'C:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\adb.exe',
    'C:\\Program Files\\Netease\\MuMuPlayerGlobal-12.0\\shell\\adb.exe',
    'C:\\Program Files\\Netease\\MuMuPlayer-12.0\\shell\\adb.exe',
    'D:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\adb.exe',
    'C:\\platform-tools\\adb.exe',
    'C:\\adb\\adb.exe'
  ];

  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }

  return 'adb';
}

export async function resolveMuMuManagerPath(preferredPath = '') {
  if (preferredPath && (await fileExists(preferredPath))) {
    return preferredPath;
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
