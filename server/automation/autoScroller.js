import { EventEmitter } from 'node:events';
import { computeScrollCoords } from '../adb/adbClient.js';

function sleep(ms, signal) {
  const dur = Math.max(0, Number(ms) || 0);
  if (dur === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Auto-scroll stopped'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, dur);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error('Auto-scroll stopped'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function randomInRange(min, max) {
  const lo = Math.max(100, Number(min) || 1500);
  const hi = Math.max(lo, Number(max) || lo);
  return Math.round(lo + Math.random() * (hi - lo));
}

export class AutoScroller extends EventEmitter {
  constructor({ adbClient }) {
    super();
    this.adbClient = adbClient;
    // Map<serial, { serial, config, count, startedAt, lastScrollAt, status, error, abortController }>
    this.jobs = new Map();
  }

  getStatus() {
    const active = [];
    for (const job of this.jobs.values()) {
      active.push({
        serial: job.serial,
        status: job.status,
        count: job.count,
        startedAt: job.startedAt,
        lastScrollAt: job.lastScrollAt,
        error: job.error,
        config: job.config
      });
    }
    return { active, runningCount: active.filter((j) => j.status === 'running').length };
  }

  stop(serials = null) {
    const targets = serials && serials.length > 0 ? serials : Array.from(this.jobs.keys());
    let stopped = 0;
    for (const serial of targets) {
      const job = this.jobs.get(serial);
      if (job) {
        job.abortController.abort();
        this.jobs.delete(serial);
        stopped++;
      }
    }
    this.emit('update', this.getStatus());
    return stopped;
  }

  start(serials, rawConfig = {}) {
    const targets = Array.from(new Set((serials || []).filter(Boolean)));
    if (targets.length === 0) {
      throw new Error('Select at least one online device for auto-scroll');
    }

    const config = {
      direction: rawConfig.direction || 'down',
      distancePct: Math.max(15, Math.min(80, Number(rawConfig.distancePct ?? 55))),
      durationMs: Math.max(120, Math.min(1500, Number(rawConfig.durationMs ?? 380))),
      minIntervalMs: Math.max(250, Number(rawConfig.minIntervalMs ?? 1800)),
      maxIntervalMs: Math.max(250, Number(rawConfig.maxIntervalMs ?? rawConfig.minIntervalMs ?? 3200)),
      maxScrolls: Math.max(0, Number(rawConfig.maxScrolls ?? 0)),
      maxMinutes: Math.max(0, Number(rawConfig.maxMinutes ?? 0)),
      humanize: rawConfig.humanize !== false
    };

    for (const serial of targets) {
      // Stop existing job on this device before starting new one
      const prev = this.jobs.get(serial);
      if (prev) {
        prev.abortController.abort();
        this.jobs.delete(serial);
      }

      const abortController = new AbortController();
      const job = {
        serial,
        config,
        count: 0,
        startedAt: new Date().toISOString(),
        lastScrollAt: null,
        status: 'running',
        error: null,
        abortController
      };
      this.jobs.set(serial, job);
      this._runDeviceLoop(job);
    }

    const snapshot = this.getStatus();
    this.emit('update', snapshot);
    return snapshot;
  }

  async _runDeviceLoop(job) {
    const { serial, config, abortController } = job;
    const deadline = config.maxMinutes > 0 ? Date.now() + config.maxMinutes * 60 * 1000 : null;

    try {
      while (!abortController.signal.aborted) {
        if (config.maxScrolls > 0 && job.count >= config.maxScrolls) break;
        if (deadline && Date.now() >= deadline) break;

        const resolution = await this.adbClient.getResolution(serial);
        const coords = computeScrollCoords(resolution, config.direction, config.distancePct);

        let { x1, y1, x2, y2 } = coords;
        let dur = config.durationMs;
        if (config.humanize) {
          const jitterX = Math.round((resolution.width || 1080) * 0.035);
          const jitterY = Math.round((resolution.height || 1920) * 0.025);
          const rand = (range) => Math.round((Math.random() * 2 - 1) * range);
          x1 += rand(jitterX);
          x2 += rand(jitterX);
          y1 += rand(jitterY);
          y2 += rand(jitterY);
          dur = Math.max(150, dur + rand(60));
        }

        await this.adbClient.swipe(serial, x1, y1, x2, y2, dur);
        job.count += 1;
        job.lastScrollAt = new Date().toISOString();
        this.emit('update', this.getStatus());

        if (config.maxScrolls > 0 && job.count >= config.maxScrolls) break;
        if (deadline && Date.now() >= deadline) break;

        const waitMs = randomInRange(config.minIntervalMs, config.maxIntervalMs);
        await sleep(waitMs, abortController.signal);
      }
    } catch (err) {
      if (!abortController.signal.aborted) {
        job.status = 'failed';
        job.error = err.message;
        this.emit('update', this.getStatus());
        return;
      }
    } finally {
      if (this.jobs.get(serial) === job && job.status === 'running') {
        this.jobs.delete(serial);
        this.emit('update', this.getStatus());
      }
    }
  }
}
