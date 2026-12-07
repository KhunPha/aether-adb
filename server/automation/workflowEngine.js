import { EventEmitter } from 'node:events';
import { findMatchingNodes } from '../adb/uiParser.js';

function sleep(ms, signal) {
  const duration = Math.max(0, Number(ms) || 0);
  if (duration === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new Error('Workflow cancelled'));
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, duration);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error('Workflow cancelled'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function randomBetween(min, max) {
  const lo = Math.max(0, Number(min) || 0);
  const hi = Math.max(lo, Number(max) || lo);
  return Math.round(lo + Math.random() * (hi - lo));
}

export class WorkflowEngine extends EventEmitter {
  constructor({ adbClient }) {
    super();
    this.adbClient = adbClient;
    this.activeRuns = new Map();
    this.runHistory = [];
    this.maxHistory = 40;
  }

  listRuns() {
    const active = Array.from(this.activeRuns.values()).map((r) => r.snapshot());
    return { active, history: this.runHistory };
  }

  stopRun(runId) {
    const run = this.activeRuns.get(runId);
    if (!run) return false;
    run.abortController.abort();
    return true;
  }

  stopAllRuns() {
    let count = 0;
    for (const run of this.activeRuns.values()) {
      run.abortController.abort();
      count++;
    }
    return count;
  }

  async executeStep(serial, step, signal) {
    if (signal?.aborted) throw new Error('Workflow cancelled');

    switch (step.type) {
      case 'open_app': {
        return this.adbClient.launchApp(serial, step.packageName, {
          fallbackPackages: step.fallbackPackages || [],
          fallbackUrl: step.fallbackUrl || '',
          autoInstallPlayStore: step.autoInstallPlayStore !== false,
          allowBrowserFallback: Boolean(step.allowBrowserFallback),
          signal
        });
      }

      case 'install_playstore': {
        return this.adbClient.installFromPlayStore(serial, step.packageName, {
          timeoutMs: step.timeoutMs ?? 150000,
          signal
        });
      }

      case 'open_url': {
        return this.adbClient.openUrl(serial, step.url);
      }

      case 'wait': {
        const ms =
          step.minMs !== undefined || step.maxMs !== undefined
            ? randomBetween(step.minMs ?? 1000, step.maxMs ?? step.minMs ?? 1000)
            : Number(step.ms ?? 1000);
        await sleep(ms, signal);
        return { waitedMs: ms };
      }

      case 'tap_coords': {
        const res = await this.adbClient.getResolution(serial);
        const isPercent = step.mode !== 'pixels';
        const x = isPercent ? Math.round((Number(step.xPct ?? 50) / 100) * res.width) : Number(step.x ?? 0);
        const y = isPercent ? Math.round((Number(step.yPct ?? 50) / 100) * res.height) : Number(step.y ?? 0);
        return this.adbClient.tap(serial, x, y);
      }

      case 'tap_element': {
        const timeoutMs = Number(step.timeoutMs ?? 6000);
        const pollMs = Math.max(250, Number(step.pollIntervalMs ?? 700));
        const deadline = Date.now() + timeoutMs;
        let lastError = null;

        while (Date.now() <= deadline) {
          if (signal?.aborted) throw new Error('Workflow cancelled');
          try {
            const ui = await this.adbClient.dumpUiHierarchy(serial);
            const matches = findMatchingNodes(ui.flatNodes, step.selector || {});
            if (matches.length > 0) {
              const target = matches[0];
              await this.adbClient.tap(serial, target.center.x, target.center.y);
              return {
                matched: target.text || target.contentDesc || target.shortId || target.shortClass,
                center: target.center
              };
            }
          } catch (err) {
            lastError = err;
          }
          if (Date.now() + pollMs > deadline) break;
          await sleep(pollMs, signal);
        }

        if (step.optional) {
          return { skipped: true, reason: 'Optional element not found' };
        }
        throw new Error(
          `Element not found within ${timeoutMs}ms${lastError ? ` (${lastError.message})` : ''}`
        );
      }

      case 'scroll': {
        const repeat = Math.max(1, Number(step.repeat ?? 1));
        const delayBetweenMs = Number(step.delayBetweenMs ?? 600);
        const results = [];
        for (let i = 0; i < repeat; i++) {
          if (signal?.aborted) throw new Error('Workflow cancelled');
          const res = await this.adbClient.scroll(serial, step.direction || 'down', {
            distancePct: step.distancePct ?? 50,
            durationMs: step.durationMs ?? 380
          });
          results.push(res);
          if (i < repeat - 1 && delayBetweenMs > 0) {
            await sleep(delayBetweenMs, signal);
          }
        }
        return { count: results.length, direction: step.direction || 'down' };
      }

      case 'swipe': {
        const res = await this.adbClient.getResolution(serial);
        const x1 = Math.round((Number(step.x1Pct ?? 50) / 100) * res.width);
        const y1 = Math.round((Number(step.y1Pct ?? 70) / 100) * res.height);
        const x2 = Math.round((Number(step.x2Pct ?? 50) / 100) * res.width);
        const y2 = Math.round((Number(step.y2Pct ?? 30) / 100) * res.height);
        return this.adbClient.swipe(serial, x1, y1, x2, y2, step.durationMs ?? 350);
      }

      case 'input_text': {
        if (step.selector && Object.keys(step.selector).length > 0) {
          await this.executeStep(
            serial,
            {
              type: 'tap_element',
              selector: step.selector,
              timeoutMs: step.timeoutMs ?? 5000
            },
            signal
          );
          await sleep(250, signal);
        }
        return this.adbClient.inputText(serial, step.text || '', {
          pressEnter: Boolean(step.pressEnter)
        });
      }

      case 'keyevent': {
        return this.adbClient.keyevent(serial, step.key || 'BACK');
      }

      case 'shell': {
        return this.adbClient.runShell(serial, step.command || '');
      }

      default:
        throw new Error(`Unsupported step type: ${step.type}`);
    }
  }

  startWorkflow(workflow, deviceSerials) {
    const targets = Array.from(new Set((deviceSerials || []).filter(Boolean)));
    if (targets.length === 0) {
      throw new Error('Select at least one online device to run workflow');
    }
    const steps = Array.isArray(workflow?.steps) ? workflow.steps : [];
    if (steps.length === 0) {
      throw new Error('Workflow has no steps');
    }

    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const abortController = new AbortController();
    const repeatCount = Math.max(1, Number(workflow.repeatCount ?? 1));
    const staggerMs = Math.max(0, Number(workflow.staggerMs ?? 250));

    const deviceStates = new Map(
      targets.map((serial) => [
        serial,
        {
          serial,
          status: 'queued',
          loop: 0,
          totalLoops: repeatCount,
          stepIndex: -1,
          totalSteps: steps.length,
          currentStepLabel: 'Queued',
          lastMessage: '',
          error: null
        }
      ])
    );

    const runMeta = {
      runId,
      workflowId: workflow.id || null,
      workflowName: workflow.name || 'Untitled Workflow',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: 'running',
      abortController,
      snapshot() {
        return {
          runId: this.runId,
          workflowId: this.workflowId,
          workflowName: this.workflowName,
          startedAt: this.startedAt,
          finishedAt: this.finishedAt,
          status: this.status,
          devices: Array.from(deviceStates.values())
        };
      }
    };

    this.activeRuns.set(runId, runMeta);
    this.emit('update', { event: 'started', run: runMeta.snapshot() });

    const runDevice = async (serial, index) => {
      const state = deviceStates.get(serial);
      const emitDevice = () => {
        this.emit('update', { event: 'device', runId, device: { ...state }, run: runMeta.snapshot() });
      };

      try {
        if (staggerMs > 0 && index > 0) {
          state.status = 'waiting';
          state.currentStepLabel = `Stagger wait (${staggerMs * index}ms)`;
          emitDevice();
          await sleep(staggerMs * index, abortController.signal);
        }

        state.status = 'running';
        emitDevice();

        for (let loop = 1; loop <= repeatCount; loop++) {
          state.loop = loop;
          for (let sIdx = 0; sIdx < steps.length; sIdx++) {
            if (abortController.signal.aborted) throw new Error('Workflow cancelled');
            const step = steps[sIdx];
            state.stepIndex = sIdx;
            state.currentStepLabel = step.label || step.type;
            emitDevice();

            const result = await this.executeStep(serial, step, abortController.signal);
            state.lastMessage = JSON.stringify(result);
            emitDevice();
          }
        }

        state.status = 'completed';
        state.currentStepLabel = 'Done';
        emitDevice();
      } catch (err) {
        if (abortController.signal.aborted || err.message === 'Workflow cancelled') {
          state.status = 'stopped';
          state.currentStepLabel = 'Stopped';
        } else {
          state.status = 'failed';
          state.error = err.message;
          state.currentStepLabel = `Failed: ${err.message}`;
        }
        emitDevice();
      }
    };

    Promise.all(targets.map((serial, idx) => runDevice(serial, idx))).then(() => {
      runMeta.finishedAt = new Date().toISOString();
      const allDevices = Array.from(deviceStates.values());
      if (abortController.signal.aborted) {
        runMeta.status = 'stopped';
      } else if (allDevices.some((d) => d.status === 'failed')) {
        runMeta.status = allDevices.every((d) => d.status === 'failed') ? 'failed' : 'partial';
      } else {
        runMeta.status = 'completed';
      }

      const finalSnapshot = runMeta.snapshot();
      this.activeRuns.delete(runId);
      this.runHistory.unshift(finalSnapshot);
      if (this.runHistory.length > this.maxHistory) {
        this.runHistory.length = this.maxHistory;
      }
      this.emit('update', { event: 'finished', run: finalSnapshot });
    });

    return runMeta.snapshot();
  }
}
