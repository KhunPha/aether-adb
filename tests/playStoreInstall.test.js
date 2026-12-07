import test from 'node:test';
import assert from 'node:assert/strict';
import { AdbClient } from '../server/adb/adbClient.js';
import { SocialPublisher } from '../server/publisher/socialPublisher.js';

test('launchApp auto-installs missing app from Play Store and never opens browser fallback', async () => {
  const client = new AdbClient({ adbPath: 'mock-adb' });
  let installedSet = new Set(['com.android.vending']);
  const executed = [];
  let openedUrl = false;

  client.openUrl = async () => {
    openedUrl = true;
    return {};
  };

  client.exec = async (args) => {
    executed.push(args);
    const cmd = args.join(' ');
    if (cmd.includes('pm list packages')) {
      return {
        stdout: Array.from(installedSet).map((p) => `package:${p}`).join('\n'),
        stderr: ''
      };
    }
    if (cmd.includes('pm path ')) {
      const pkg = args[args.length - 1];
      if (installedSet.has(pkg)) return { stdout: `package:/data/app/${pkg}/base.apk`, stderr: '' };
      throw new Error('not installed');
    }
    if (cmd.includes('resolve-activity')) {
      return { stdout: 'com.facebook.katana/.LoginActivity', stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };

  client.dumpUiHierarchy = async () => ({
    flatNodes: [
      {
        uid: '0',
        text: 'Install',
        contentDesc: 'Install',
        resourceId: 'install_btn',
        shortId: 'install_btn',
        className: 'android.widget.Button',
        shortClass: 'Button',
        clickable: true,
        enabled: true,
        rect: { x: 100, y: 400, width: 300, height: 80 },
        center: { x: 250, y: 440 }
      }
    ]
  });

  client.tap = async (_serial, x, y) => {
    executed.push(['tap', x, y]);
    // Simulate Play Store finishing installation right after tapping Install
    installedSet.add('com.facebook.katana');
    return { x, y };
  };

  const result = await client.launchApp('dev-1', 'com.facebook.katana', {
    fallbackUrl: 'https://m.facebook.com'
  });

  assert.equal(openedUrl, false, 'Must NEVER open web browser when package is missing');
  assert.equal(result.packageName, 'com.facebook.katana');
  assert.equal(result.mode, 'am-start');
  assert.ok(
    executed.some((a) => a.join(' ').includes('market://details?id=com.facebook.katana -p com.android.vending'))
  );
  assert.ok(executed.some((a) => a[0] === 'tap' && a[1] === 250));
});

test('installFromPlayStore reports clear error if Google Play requires Sign in', async () => {
  const client = new AdbClient({ adbPath: 'mock-adb' });
  client.isPackageInstalled = async (_s, pkg) => pkg === 'com.android.vending';
  client.exec = async () => ({ stdout: '', stderr: '' });
  client.dumpUiHierarchy = async () => ({
    flatNodes: [
      {
        uid: '0',
        text: 'Sign in',
        contentDesc: '',
        clickable: true,
        enabled: true,
        rect: { x: 100, y: 400, width: 200, height: 60 },
        center: { x: 200, y: 430 }
      }
    ]
  });

  await assert.rejects(
    () => client.installFromPlayStore('dev-1', 'com.zhiliaoapp.musically'),
    /requires signing in/i
  );
});

test('SocialPublisher auto-installs missing platform app via Play Store before sharing', async () => {
  const installedCalls = [];
  const mockAdb = {
    async listPackages() {
      return ['com.android.vending'];
    },
    async installFromPlayStore(serial, pkg) {
      installedCalls.push({ serial, pkg });
      return { packageName: pkg, installed: true };
    }
  };

  const pub = new SocialPublisher({ adbClient: mockAdb });
  const resolved = await pub.resolveOrInstallPackage('dev-1', ['com.zhiliaoapp.musically']);
  assert.equal(resolved, 'com.zhiliaoapp.musically');
  assert.deepEqual(installedCalls, [{ serial: 'dev-1', pkg: 'com.zhiliaoapp.musically' }]);
});

test('dumpUiHierarchy recovers XML when uiautomator exits non-zero after writing output', async () => {
  const client = new AdbClient({ adbPath: 'mock-adb' });
  client.exec = async () => {
    const err = new Error('Segmentation fault');
    err.cause = {
      stdout:
        "<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\"><node index=\"0\" text=\"Install\" content-desc=\"Install\" clickable=\"false\" enabled=\"true\" bounds=\"[100,400][300,500]\" /></hierarchy>"
    };
    throw err;
  };

  const ui = await client.dumpUiHierarchy('dev-1');
  assert.equal(ui.flatNodes.length, 1);
  assert.equal(ui.flatNodes[0].text, 'Install');
});

test('dumpUiHierarchy retries with --compressed when uiautomator cannot reach idle state', async () => {
  const client = new AdbClient({ adbPath: 'mock-adb' });
  const commands = [];
  client.exec = async (args) => {
    commands.push(args.join(' '));
    if (commands.length === 1) {
      return { stdout: '', stderr: 'ERROR: could not get idle state.' };
    }
    return {
      stdout:
        "<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\"><node index=\"0\" text=\"\" content-desc=\"Extend\" clickable=\"true\" enabled=\"true\" bounds=\"[458,1464][868,1576]\" /></hierarchy>"
    };
  };

  const ui = await client.dumpUiHierarchy('dev-1');
  assert.equal(commands.length, 2);
  assert.ok(commands[1].includes('--compressed'));
  assert.equal(ui.flatNodes[0].contentDesc, 'Extend');
});
