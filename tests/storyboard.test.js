import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReadableStoryFromHtml,
  extractSocialMetaFromHtml,
  extractYouTubeVideoId,
  generateCohesiveStoryboard,
  generateStoryboardFromIdea
} from '../server/storyboard/storyGenerator.js';

test('extractReadableStoryFromHtml extracts title and clean story paragraphs', () => {
  const html = `
    <html>
      <head><title>The Lantern Maker</title><script>console.log("ad")</script></head>
      <body>
        <nav>Home | Login | Cookie settings</nav>
        <article>
          <h1>The Lantern Maker of Kyoto</h1>
          <p>Kaito walked through the misty bamboo forest carrying a single glowing amber lantern.</p>
          <p>At the wooden bridge, Elena waited beside the rushing river with an ancient folded map in her hands.</p>
        </article>
      </body>
    </html>
  `;
  const story = extractReadableStoryFromHtml(html, 'https://example.com/story');
  assert.equal(story.title, 'The Lantern Maker of Kyoto');
  assert.equal(story.paragraphs.length, 2);
  assert.ok(!story.text.includes('console.log'));
  assert.ok(story.text.includes('Kaito walked'));
});

test('generateCohesiveStoryboard creates 3+ minute part-to-part connected scenes', async () => {
  const storyText = [
    'Kaito stepped into the neon-lit alleyway as rain began to fall.',
    'He noticed Elena waving from the rooftop above the clocktower.',
    'Together they unlocked the hidden brass door beneath the old station.',
    'Inside, thousands of floating clockwork lanterns illuminated the chamber.',
    'When the guardian awakened, Kaito raised his amber lantern to calm the storm.',
    'Finally, dawn broke over the city as the two friends watched the sky clear.'
  ].join(' ');

  const sb = await generateCohesiveStoryboard({
    title: 'Clockwork Lanterns',
    storyText,
    targetDurationSec: 180,
    clipDurationSec: 8
  });

  assert.equal(sb.totalParts, 23); // 23 * 8s = 184s (03:04)
  assert.ok(sb.totalDurationSec >= 180);
  assert.equal(sb.totalDurationFormatted, '03:04');
  assert.equal(sb.scenes.length, 23);
  assert.equal(sb.scenes[0].partNumber, 1);
  assert.equal(sb.scenes[0].timecode, '00:00 - 00:08');
  assert.equal(sb.scenes[22].partNumber, 23);
  assert.equal(sb.scenes[22].timecode, '02:56 - 03:04');

  // Verify part-to-part continuity cues & prompt completeness
  assert.ok(sb.scenes[0].googleFlowPrompt.includes('Part 1/23'));
  assert.ok(sb.scenes[1].googleFlowPrompt.includes('continue from the end of Part 1'));
  assert.ok(sb.scenes[1].continuityBridge.includes('Part 1'));
});

test('generateStoryboardFromIdea builds full 23-part non-repeating storyline from 1-sentence movie idea', async () => {
  const sb = await generateStoryboardFromIdea({
    idea: 'A stray robot finds a glowing seed in a flooded neon city and climbs toward sunlight',
    genre: 'sci-fi',
    targetDurationSec: 180,
    clipDurationSec: 8
  });

  assert.equal(sb.totalParts, 23);
  assert.ok(sb.title.length > 0);
  assert.ok(sb.characterAnchor.toLowerCase().includes('robot'));
  assert.ok(sb.worldAnchor.toLowerCase().includes('flooded neon city'));
  const uniqueNarrations = new Set(sb.scenes.map((s) => s.narration));
  assert.equal(uniqueNarrations.size, 23);
  assert.ok(!sb.scenes.some((s) => s.narration.startsWith('Continuing this moment:')));
  assert.equal(sb.scenes[0].sectionTitle, 'Opening Hook');
  assert.equal(sb.scenes[22].sectionTitle, 'Resolution & Dawn');
});

test('generateCohesiveStoryboard automatically expands a short 1-sentence premise cleanly', async () => {
  const sb = await generateCohesiveStoryboard({
    title: 'Haunted Bakery',
    storyText: 'Two clumsy bakers chase a floating cheese ghost around a midnight kitchen.',
    targetDurationSec: 40,
    clipDurationSec: 8
  });

  assert.equal(sb.title, 'Haunted Bakery');
  assert.equal(sb.totalParts, 5);
  const uniqueNarrations = new Set(sb.scenes.map((s) => s.narration));
  assert.equal(uniqueNarrations.size, 5);
});

test('extractYouTubeVideoId parses watch, shorts, youtu.be, and embed URLs', () => {
  assert.equal(extractYouTubeVideoId(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ')), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId(new URL('https://youtu.be/abc123XYZ')), 'abc123XYZ');
  assert.equal(extractYouTubeVideoId(new URL('https://www.youtube.com/shorts/short999')), 'short999');
  assert.equal(extractYouTubeVideoId(new URL('https://www.youtube.com/embed/emb456')), 'emb456');
});

test('extractSocialMetaFromHtml extracts TikTok/Instagram social reference for storyboard expansion', async () => {
  const html = `
    <html>
      <head>
        <meta property="og:title" content="The Clockwork Fox" />
        <meta property="og:description" content="A tiny brass fox repairs a frozen sky train before sunrise #animation #steampunk" />
        <meta property="og:image" content="https://cdn.example.com/fox.jpg" />
      </head>
      <body><div>Video player</div></body>
    </html>
  `;
  const ref = extractSocialMetaFromHtml(html, 'https://www.tiktok.com/@creator/video/123456');
  assert.ok(ref);
  assert.equal(ref.platform, 'TikTok');
  assert.equal(ref.isSocialReference, true);
  assert.ok(ref.text.includes('A tiny brass fox repairs a frozen sky train'));
  assert.deepEqual(ref.imageUrls, ['https://cdn.example.com/fox.jpg']);

  const sb = await generateCohesiveStoryboard({
    title: ref.title,
    storyText: ref.text,
    sourceUrl: ref.sourceUrl,
    targetDurationSec: 40,
    clipDurationSec: 8
  });
  assert.equal(sb.totalParts, 5);
  assert.equal(new Set(sb.scenes.map((s) => s.narration)).size, 5);
});
