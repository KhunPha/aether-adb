import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export const GOOGLE_AI_DIR = path.resolve(import.meta.dirname, '../../google-ai-main');

export class GoogleAiManager extends EventEmitter {
  constructor({ adbClient }) {
    super();
    this.adbClient = adbClient;
    this.activeJob = null;
    this.outputLines = [];
  }

  async _exists(targetPath) {
    try {
      await fs.stat(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  _pythonBin() {
    if (process.platform === 'win32') {
      return path.join(GOOGLE_AI_DIR, '.venv', 'Scripts', 'python.exe');
    }
    return path.join(GOOGLE_AI_DIR, '.venv', 'bin', 'python');
  }

  async getCatalog() {
    const catalogPath = path.join(GOOGLE_AI_DIR, 'assets', 'catalog', 'sku_catalog.json');
    try {
      const raw = await fs.readFile(catalogPath, 'utf8');
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async getStatus() {
    const available = await this._exists(path.join(GOOGLE_AI_DIR, 'sku_catalog.json'));
    const venvReady = await this._exists(this._pythonBin());
    const catalog = available ? await this.getCatalog() : null;
    return {
      available,
      venvReady,
      toolkitDir: GOOGLE_AI_DIR,
      catalog,
      active: this.activeJob
        ? {
            jobId: this.activeJob.jobId,
            action: this.activeJob.action,
            serial: this.activeJob.serial,
            status: this.activeJob.status,
            exitCode: this.activeJob.exitCode,
            error: this.activeJob.error
          }
        : null,
      output: this.outputLines.slice(-200)
    };
  }

  _appendOutput(line) {
    const text = String(line || '').replace(/\r$/, '');
    if (!text) return;
    this.outputLines.push(text);
    if (this.outputLines.length > 400) {
      this.outputLines.splice(0, this.outputLines.length - 400);
    }
  }

  async _emitStatus() {
    this.emit('update', await this.getStatus());
  }

  stop() {
    if (!this.activeJob || this.activeJob.status !== 'running') return false;
    try {
      this.activeJob.child?.kill('SIGTERM');
    } catch {
      // ignore
    }
    this.activeJob.status = 'stopped';
    this._appendOutput('[AetherADB] Stopped Google AI Toolkit process.');
    this._emitStatus();
    return true;
  }

  async setupEnv() {
    if (!(await this._exists(GOOGLE_AI_DIR))) {
      throw new Error('google-ai-main folder not found');
    }
    if (this.activeJob?.status === 'running') {
      throw new Error('A Google AI Toolkit task is already running');
    }

    const pySys = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
    const venvPy = this._pythonBin();
    const cmdStr =
      process.platform === 'win32'
        ? `"${pySys}" -m venv .venv && "${venvPy}" -m pip install --disable-pip-version-check -r requirements-tui.txt -r requirements.txt`
        : `"${pySys}" -m venv .venv && "${venvPy}" -m pip install --disable-pip-version-check -r requirements-tui.txt -r requirements.txt`;

    this.outputLines = ['[AetherADB] Setting up google-ai-main Python .venv (frida 16.5.9 + textual 8.2.8)...'];
    const child = spawn(cmdStr, [], {
      cwd: GOOGLE_AI_DIR,
      shell: true,
      env: { ...process.env, PYTHONUTF8: '1' }
    });

    this.activeJob = {
      jobId: `gai-setup-${Date.now()}`,
      action: 'setup',
      serial: '',
      status: 'running',
      exitCode: null,
      error: null,
      child
    };
    await this._emitStatus();

    const onData = (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        this._appendOutput(line);
      }
      this._emitStatus();
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    child.on('exit', async (code) => {
      if (this.activeJob && this.activeJob.status === 'running') {
        this.activeJob.exitCode = code;
        this.activeJob.status = code === 0 ? 'completed' : 'failed';
        if (code !== 0) {
          this.activeJob.error = `Setup exited with code ${code}`;
        } else {
          this._appendOutput('[AetherADB] google-ai-main .venv ready.');
        }
      }
      await this._emitStatus();
    });

    return this.getStatus();
  }

  async runAction({ action = 'check', serial = '' } = {}) {
    if (!(await this._exists(GOOGLE_AI_DIR))) {
      throw new Error('google-ai-main folder not found');
    }
    if (this.activeJob?.status === 'running') {
      throw new Error('A Google AI Toolkit task is already running');
    }

    if (action === 'launch_tui') {
      if (process.platform === 'linux') {
        const script = path.join(GOOGLE_AI_DIR, 'run-linux.sh');
        const terms = [
          ['x-terminal-emulator', ['-e', 'bash', '-lc', `sh "${script}"; exec bash`]],
          ['gnome-terminal', ['--', 'bash', '-lc', `sh "${script}"; exec bash`]],
          ['konsole', ['-e', 'bash', '-lc', `sh "${script}"; exec bash`]],
          ['xfce4-terminal', ['-e', `bash -lc 'sh "${script}"; exec bash'`]]
        ];
        for (const [bin, args] of terms) {
          try {
            const p = spawn(bin, args, {
              cwd: GOOGLE_AI_DIR,
              detached: true,
              stdio: 'ignore',
              env: { ...process.env, ADB_PATH: this.adbClient.adbPath }
            });
            p.unref();
            this._appendOutput(`[AetherADB] Launched Google AI TUI in ${bin}.`);
            await this._emitStatus();
            return this.getStatus();
          } catch {
            // try next terminal
          }
        }
        throw new Error('No GUI terminal found. Run `sh google-ai-main/run-linux.sh` in your terminal.');
      }
      throw new Error('Run `run-all.ps1` or `sh run-macos.sh` in your terminal to open the interactive TUI.');
    }

    const venvPy = this._pythonBin();
    if (!(await this._exists(venvPy))) {
      throw new Error('google-ai-main .venv is not installed yet. Click "Setup Environment" first.');
    }
    if (!serial) {
      throw new Error('Select an online Android device first');
    }

    if (action === 'check') {
      const summary = await this.adbClient.getDeviceSummary(serial).catch(() => null);
      const packages = await this.adbClient.listPackages(serial, { thirdPartyOnly: false }).catch(() => []);
      const hasPlayStore = packages.includes('com.android.vending');
      const hasGoogleOne = packages.includes('com.google.android.apps.subscriptions.red');

      this.outputLines = [
        `[AetherADB] Device Diagnostics for ${serial}:`,
        `  Model: ${summary?.model || 'Unknown'} (${summary?.brand || 'Android'})`,
        `  Android: ${summary?.androidVersion || '?'} (SDK ${summary?.sdk || '?'})`,
        `  Google Play Store (com.android.vending): ${hasPlayStore ? 'Installed' : 'Not installed'}`,
        `  Google One (com.google.android.apps.subscriptions.red): ${hasGoogleOne ? 'Installed' : 'Not installed'}`,
        `  Root Access: ${summary?.isRooted ? (summary.adbRoot ? 'ADB Root (uid=0)' : 'su Available') : 'Not rooted (user build)'}`
      ];

      if (!summary?.isRooted) {
        this._appendOutput(
          '[Info] This device/emulator is non-rooted. Frida-based Step 1 (List Offers) requires a rooted device or an Android Studio "Google APIs" (userdebug) AVD image.'
        );
        this.activeJob = {
          jobId: `gai-check-${Date.now()}`,
          action: 'check',
          serial,
          status: 'completed',
          exitCode: 0,
          error: null,
          child: null
        };
        await this._emitStatus();
        return this.getStatus();
      }

      args = [path.join(GOOGLE_AI_DIR, 'ultra0.py'), '--check', '--serial', serial];
    } else if (action === 'list') {
      const summary = await this.adbClient.getDeviceSummary(serial).catch(() => null);
      if (!summary?.isRooted) {
        throw new Error(
          'Step 1 (List Offers) requires root access for Frida on Android. Connect a rooted device or a Google APIs (userdebug) AVD image.'
        );
      }
      args = [
        path.join(GOOGLE_AI_DIR, 'ultra0.py'),
        '--list',
        '--no-add',
        '--no-switch',
        '--plan',
        'plana',
        '--account',
        'current@device',
        '--serial',
        serial
      ];
    } else {
      throw new Error(`Unsupported Google AI action: ${action}`);
    }

    this.outputLines = [`[AetherADB] Running google-ai-main (${action}) on ${serial}...`];
    const child = spawn(venvPy, args, {
      cwd: GOOGLE_AI_DIR,
      env: {
        ...process.env,
        ADB_PATH: this.adbClient.adbPath,
        PYTHONIOENCODING: 'utf-8:backslashreplace',
        PYTHONUTF8: '1'
      }
    });

    this.activeJob = {
      jobId: `gai-${action}-${Date.now()}`,
      action,
      serial,
      status: 'running',
      exitCode: null,
      error: null,
      child
    };
    await this._emitStatus();

    const onData = (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        this._appendOutput(line);
      }
      this._emitStatus();
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    child.on('exit', async (code) => {
      if (this.activeJob && this.activeJob.status === 'running') {
        this.activeJob.exitCode = code;
        this.activeJob.status = code === 0 ? 'completed' : 'failed';
        if (code !== 0) {
          this.activeJob.error = `Action "${action}" exited with code ${code}`;
        }
      }
      await this._emitStatus();
    });

    return this.getStatus();
  }
}

