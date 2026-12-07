import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSocialMetadata } from '../server/publisher/metadataGenerator.js';
import { SocialPublisher } from '../server/publisher/socialPublisher.js';

test('generateSocialMetadata builds full YT/FB packages and short CTA package for TikTok', async () => {
  const meta = await generateSocialMetadata({
    title: 'The Clockwork Lantern',
    storyText: 'Kaito walked through Kyoto carrying a lantern across the bridge.',
    youtubeLink: 'https://youtube.com/@MyChannel',
    facebookLink: 'https://facebook.com/MyPage',
    shortDurationSec: 45,
    storyboard: {
      title: 'The Clockwork Lantern',
      storyText: 'Kaito walked through Kyoto carrying a lantern across the bridge.',
      scenes: [
        { timecode: '00:00 - 00:08', beat: 'Opening Hook: Kaito in Kyoto' },
        { timecode: '02:56 - 03:04', beat: 'Resolution: Dawn over bridge' }
      ]
    }
  });

  assert.equal(meta.youtube.videoRole, 'full');
  assert.ok(meta.youtube.title.includes('Clockwork Lantern'));
  assert.ok(meta.youtube.description.includes('00:00 Opening Hook'));
  assert.ok(meta.youtube.tags.length >= 5);

  assert.equal(meta.facebook.videoRole, 'full');
  assert.ok(meta.facebook.description.includes('https://youtube.com/@MyChannel'));

  assert.equal(meta.tiktok.videoRole, 'short');
  assert.ok(meta.tiktok.description.includes('45s Teaser'));
  assert.ok(meta.tiktok.description.includes('FULL 3-minute'));
  assert.ok(meta.tiktok.description.includes('https://youtube.com/@MyChannel'));
  assert.ok(meta.tiktok.description.includes('https://facebook.com/MyPage'));
});

test('SocialPublisher routes full video to YT/FB and short teaser video only to TikTok', async () => {
  const pushed = [];
  const shellCmds = [];
  const pasted = [];

  const mockAdb = {
    async pushFile(serial, localPath, remotePath) {
      pushed.push({ serial, localPath, remotePath });
      return { localPath, remotePath };
    },
    async runShell(serial, cmd) {
      shellCmds.push({ serial, cmd });
      if (cmd.includes('content query')) {
        return { stdout: 'Row: 0 _id=9001, _data=/sdcard/Movies/AetherStudio/clip.mp4', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    },
    async listPackages() {
      return ['com.google.android.youtube', 'com.facebook.katana', 'com.zhiliaoapp.musically'];
    },
    async dumpUiHierarchy() {
      return {
        flatNodes: [
          {
            uid: '0',
            text: '',
            contentDesc: 'Create a title',
            resourceId: 'title_input',
            shortId: 'title_input',
            className: 'android.widget.EditText',
            shortClass: 'EditText',
            editable: true,
            clickable: true,
            enabled: true,
            center: { x: 400, y: 300 }
          },
          {
            uid: '1',
            text: '',
            contentDesc: 'Add description',
            resourceId: 'desc_input',
            shortId: 'desc_input',
            className: 'android.widget.EditText',
            shortClass: 'EditText',
            editable: true,
            clickable: true,
            enabled: true,
            center: { x: 400, y: 500 }
          }
        ]
      };
    },
    async tap() {
      return {};
    },
    async pasteText(_serial, text) {
      pasted.push(text);
      return { pasted: true };
    },
    async setClipboard() {
      return { ok: true };
    }
  };

  const publisher = new SocialPublisher({ adbClient: mockAdb });
  const done = new Promise((resolve) => {
    publisher.on('update', (evt) => {
      if (evt.event === 'finished') resolve(evt.job);
    });
  });

  publisher.startDistributionJob({
    serials: ['dev-1'],
    platforms: ['youtube', 'facebook', 'tiktok'],
    fullVideoPath: 'C:\\videos\\full_3min.mp4',
    shortVideoPath: 'C:\\videos\\tiktok_short_45s.mp4',
    autoPublish: false,
    metadata: {
      youtube: { title: 'YT Full Title', description: 'YT Full Description', tagsCsv: 'ai, story' },
      facebook: { title: 'FB Full Title', description: 'FB Full Description', tagsCsv: 'ai, story' },
      tiktok: { title: 'TikTok Short', description: 'Short teaser! Watch full on YouTube', tagsCsv: '#fyp' }
    }
  });

  const job = await done;
  assert.equal(job.status, 'completed');
  assert.equal(pushed.length, 2);
  assert.ok(pushed.some((p) => p.localPath.includes('full_3min.mp4')));
  assert.ok(pushed.some((p) => p.localPath.includes('tiktok_short_45s.mp4')));

  // Confirm TikTok share intent used the pushed short clip while YT & FB got full clip
  const sendIntents = shellCmds.filter((c) => c.cmd.includes('android.intent.action.SEND'));
  assert.equal(sendIntents.length, 3);
  assert.ok(pasted.some((t) => t.includes('YT Full Title')));
  assert.ok(pasted.some((t) => t.includes('FB Full Description')));
  assert.ok(pasted.some((t) => t.includes('Watch full on YouTube')));
});
