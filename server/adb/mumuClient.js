import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export class MuMuClient {
  constructor({ managerPath = null } = {}) {
    this.managerPath = managerPath;
  }

  setManagerPath(nextPath) {
    this.managerPath = nextPath || null;
  }

  isAvailable() {
    return Boolean(this.managerPath);
  }

  async _run(args, timeout = 15000) {
    if (!this.managerPath) {
      throw new Error('MuMuManager.exe was not found on this machine');
    }
    const { stdout, stderr } = await execFileAsync(this.managerPath, args, {
      timeout,
      encoding: 'utf8',
      windowsHide: true
    });
    return { stdout: String(stdout || ''), stderr: String(stderr || '') };
  }

  async listInstances() {
    if (!this.managerPath) return [];
    try {
      const { stdout } = await this._run(['info', '-v', 'all'], 8000);
      const parsed = JSON.parse(stdout);
      const entries = parsed && typeof parsed === 'object' ? Object.values(parsed) : [];
      return entries
        .filter((item) => item && item.index !== undefined)
        .map((item) => {
          const adbHost = item.adb_host_ip || '127.0.0.1';
          const adbPort = item.adb_port || null;
          return {
            index: String(item.index),
            name: item.name || `MuMu ${item.index}`,
            androidVersion: item.android_version || '',
            isProcessStarted: Boolean(item.is_process_started),
            isAndroidStarted: Boolean(item.is_android_started),
            adbHost,
            adbPort,
            adbSerial: adbPort ? `${adbHost}:${adbPort}` : null,
            diskSizeBytes: item.disk_size_bytes || 0
          };
        })
        .sort((a, b) => Number(a.index) - Number(b.index));
    } catch {
      return [];
    }
  }

  async launch(vmIndex = '0') {
    await this._run(['control', '-v', String(vmIndex), 'launch'], 20000);
    return { vmIndex: String(vmIndex), action: 'launch' };
  }

  async shutdown(vmIndex = '0') {
    await this._run(['control', '-v', String(vmIndex), 'shutdown'], 20000);
    return { vmIndex: String(vmIndex), action: 'shutdown' };
  }

  async restart(vmIndex = '0') {
    await this._run(['control', '-v', String(vmIndex), 'restart'], 20000);
    return { vmIndex: String(vmIndex), action: 'restart' };
  }

  async connectAdb(vmIndex = '0') {
    const { stdout } = await this._run(['adb', '-v', String(vmIndex), '-c', 'connect'], 10000);
    return { vmIndex: String(vmIndex), output: stdout.trim() };
  }
}
