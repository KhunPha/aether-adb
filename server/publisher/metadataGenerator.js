function extractKeywords(text, title = '') {
  const stop = new Set([
    'about', 'after', 'again', 'along', 'always', 'among', 'another', 'around', 'because',
    'before', 'being', 'between', 'could', 'every', 'first', 'found', 'from', 'have',
    'here', 'into', 'just', 'like', 'little', 'made', 'more', 'most', 'never', 'only',
    'other', 'over', 'some', 'such', 'that', 'their', 'them', 'then', 'there', 'these',
    'they', 'this', 'those', 'through', 'time', 'under', 'until', 'very', 'watched',
    'were', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your'
  ]);
  const words = `${title} ${text}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));

  const freq = new Map();
  for (const w of words) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w);
}

function buildHashtags(keywords, extras = []) {
  const seen = new Set();
  const list = [];
  for (const raw of [...keywords, ...extras]) {
    const clean = String(raw || '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    list.push(`#${clean}`);
    if (list.length >= 12) break;
  }
  return list;
}

async function generateWithGemini({
  apiKey,
  title,
  storyText,
  youtubeLink,
  facebookLink,
  shortDurationSec
}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const prompt = `Create platform-specific social video metadata for a 3-minute AI story video.
Return ONLY valid JSON with keys "youtube", "facebook", "tiktok":
- "youtube": { "title": string (<= 95 chars), "description": string (compelling full description + story overview + CTA), "tags": string[] (10-15 SEO tags) }
- "facebook": { "title": string, "description": string (storytelling caption + engagement question + hashtags), "tags": string[] }
- "tiktok": { "title": string (short hook), "description": string (short punchy TikTok caption <= 220 chars explicitly telling viewers this is only the ${shortDurationSec}s teaser part and to watch the FULL 3-minute video on YouTube (${youtubeLink || 'link in bio'}) or Facebook (${facebookLink || 'our Facebook page'}), plus hashtags), "tags": string[] }

Story Title: ${title}
Story Text:
${storyText.slice(0, 8000)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(raw);
}

export async function generateSocialMetadata({
  title = 'Amazing 3-Minute AI Story',
  storyText = '',
  storyboard = null,
  youtubeLink = '',
  facebookLink = '',
  shortDurationSec = 45,
  geminiApiKey = ''
}) {
  const resolvedTitle = String(storyboard?.title || title || 'Full 3-Minute Video Story').trim();
  const resolvedStory = String(storyboard?.storyText || storyText || resolvedTitle).trim();
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
  const keywords = extractKeywords(resolvedStory, resolvedTitle);

  const summarySnippet = resolvedStory.slice(0, 420).trim();
  const chaptersBlock =
    scenes.length > 0
      ? [
          '',
          '--- Story Chapters ---',
          ...scenes
            .filter((_, i) => i === 0 || i % 3 === 0 || i === scenes.length - 1)
            .map((s) => `${s.timecode.split(' - ')[0]} ${s.beat}`)
        ].join('\n')
      : '';

  const ytTags = Array.from(
    new Set([
      ...keywords,
      'ai story',
      'full story',
      'short film',
      'storytelling',
      'cinematic story',
      '3 minute video',
      'google flow'
    ])
  ).slice(0, 15);

  const ytHashtags = buildHashtags(keywords, ['AIStory', 'ShortFilm', 'StoryTime', 'FullStory']);
  const fbHashtags = buildHashtags(keywords, ['StoryTime', 'FullVideo', 'ShortFilm', 'MustWatch']);
  const ttHashtags = buildHashtags(keywords, ['fyp', 'storytime', 'part1', 'teaser', 'fullvideo']);

  const ytRef = youtubeLink.trim() ? `YouTube: ${youtubeLink.trim()}` : 'YouTube (link in bio)';
  const fbRef = facebookLink.trim() ? `Facebook: ${facebookLink.trim()}` : 'Facebook Page';

  let aiMeta = null;
  if (geminiApiKey && geminiApiKey.trim()) {
    try {
      aiMeta = await generateWithGemini({
        apiKey: geminiApiKey.trim(),
        title: resolvedTitle,
        storyText: resolvedStory,
        youtubeLink: youtubeLink.trim(),
        facebookLink: facebookLink.trim(),
        shortDurationSec
      });
    } catch {
      aiMeta = null;
    }
  }

  const ytTitle = (aiMeta?.youtube?.title || `${resolvedTitle} | Full 3-Minute Story`).slice(0, 98);
  const ytDescription =
    aiMeta?.youtube?.description ||
    [
      `Watch the complete 3-minute story "${resolvedTitle}" from start to finish!`,
      '',
      summarySnippet + (resolvedStory.length > 420 ? '...' : ''),
      chaptersBlock,
      '',
      facebookLink.trim() ? `Follow us on Facebook: ${facebookLink.trim()}` : '',
      'Subscribe and hit the bell for the next full cinematic story!',
      '',
      ytHashtags.join(' ')
    ]
      .filter((l) => l !== null && l !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const fbTitle = (aiMeta?.facebook?.title || `${resolvedTitle} (Full Story)`).slice(0, 120);
  const fbDescription =
    aiMeta?.facebook?.description ||
    [
      `🎬 ${resolvedTitle} — Watch the FULL 3-minute story!`,
      '',
      summarySnippet + (resolvedStory.length > 420 ? '...' : ''),
      '',
      youtubeLink.trim() ? `▶️ Also available in HD on YouTube: ${youtubeLink.trim()}` : '',
      '💬 What do you think happens next? Drop your thoughts in the comments!',
      '',
      fbHashtags.join(' ')
    ]
      .filter(Boolean)
      .join('\n');

  const ttTitle = (aiMeta?.tiktok?.title || `${resolvedTitle} (Teaser)`).slice(0, 90);
  const ttDescription =
    aiMeta?.tiktok?.description ||
    [
      `🔥 ${resolvedTitle} (${shortDurationSec}s Teaser Part)`,
      `👇 Want to watch the FULL 3-minute video? Go to ${ytRef} or ${fbRef}!`,
      ttHashtags.join(' ')
    ].join('\n');

  return {
    sourceTitle: resolvedTitle,
    generatedAt: new Date().toISOString(),
    youtube: {
      title: ytTitle,
      description: ytDescription,
      tags: Array.isArray(aiMeta?.youtube?.tags) ? aiMeta.youtube.tags : ytTags,
      tagsCsv: (Array.isArray(aiMeta?.youtube?.tags) ? aiMeta.youtube.tags : ytTags).join(', '),
      visibility: 'public',
      videoRole: 'full'
    },
    facebook: {
      title: fbTitle,
      description: fbDescription,
      tags: Array.isArray(aiMeta?.facebook?.tags) ? aiMeta.facebook.tags : ytTags.slice(0, 10),
      tagsCsv: (Array.isArray(aiMeta?.facebook?.tags) ? aiMeta.facebook.tags : ytTags.slice(0, 10)).join(', '),
      videoRole: 'full'
    },
    tiktok: {
      title: ttTitle,
      description: ttDescription,
      tags: Array.isArray(aiMeta?.tiktok?.tags) ? aiMeta.tiktok.tags : ttHashtags,
      tagsCsv: (Array.isArray(aiMeta?.tiktok?.tags) ? aiMeta.tiktok.tags : ttHashtags).join(' '),
      shortDurationSec,
      videoRole: 'short'
    }
  };
}
