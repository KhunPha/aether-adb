import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoScroller } from '../server/automation/autoScroller.js';

test('AutoScroller executes continuous multi-device scrolls up to maxScrolls', async () => {
  const swipes = [];
  const mockAdb = {
    async getResolution() {
      return { width: 1080, height: 1920 };
    },
    async swipe(serial, x1, y1, x2, y2, durationMs) {
      swipes.push({ serial, x1, y1, x2, y2, durationMs });
      return { x1, y1, x2, y2 };
    }
  };

  const scroller = new AutoScroller({ adbClient: mockAdb });
  scroller.start(['dev-1', 'dev-2'], {
    direction: 'down',
    minIntervalMs: 250,
    maxIntervalMs: 250,
    maxScrolls: 2,
    humanize: false
  });

  // Wait for 2 scrolls per device (~300-400ms)
  await new Promise((r) => setTimeout(r, 500));

  const status = scroller.getStatus();
  assert.equal(status.runningCount, 0);
  assert.equal(swipes.filter((s) => s.serial === 'dev-1').length, 2);
  assert.equal(swipes.filter((s) => s.serial === 'dev-2').length, 2);
});

test('AutoScroller stop() cancels active infinite scrolling immediately', async () => {
  const mockAdb = {
    async getResolution() {
      return { width: 1080, height: 1920 };
    },
    async swipe() {
      return {};
    }
  };
  const scroller = new AutoScroller({ adbClient: mockAdb });
  scroller.start(['dev-1'], { minIntervalMs: 5000, maxIntervalMs: 5000, maxScrolls: 0 });
  assert.equal(scroller.getStatus().runningCount, 1);

  const stopped = scroller.stop();
  assert.equal(stopped, 1);
  assert.equal(scroller.getStatus().runningCount, 0);
});
