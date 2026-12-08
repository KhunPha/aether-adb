const CAMERA_PROGRESSION = [
  'Cinematic wide establishing dolly push-in, smooth crane descent into the scene',
  'Fluid Steadicam lateral tracking shot following the character in motion',
  'Sweeping orbital arc camera move circling the subject with parallax depth',
  'Intimate close-up rack-focus shot with shallow depth of field and subtle breathing motion',
  'Dynamic low-angle tilt-up hero reveal with dramatic push-in',
  'Smooth side-profile tracking pan gliding left-to-right at character eye level',
  'High-angle aerial drone pull-back revealing the sweeping landscape and lighting',
  'Atmospheric silhouette pan across glowing rim-lit environment',
  'Gentle diagonal crane rise transitioning into a crisp medium close-up',
  'Dramatic slow-motion push-in climax shot with rich depth and lens flare'
];

const LIGHTING_ARCS = [
  'warm golden-hour sunlight with crisp volumetric rays',
  'soft natural daylight with rich cinematic contrast',
  'moody dusk twilight with glowing ambient highlights',
  'dramatic storm-lit atmosphere with deep shadows and bright accents',
  'luminous warm-cool contrast illuminating key details'
];

function decodeHtmlEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cleanArticleText(rawText) {
  return String(rawText || '')
    .replace(/\[\d+\]|\[[a-z]\]|\[citation needed\]|\[note \d+\]/gi, '')
    .replace(/\s*\(\/[^)]+\/\)/g, '') // pronunciation IPA
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function parseWikipediaSections(extract) {
  const stopSectionRegex =
    /^(see also|notes|explanatory notes|footnotes|references|citations|sources|sources cited|cited works|bibliography|further reading|external links)\b/i;
  const lines = String(extract || '').split(/\r?\n/);
  const sections = [];
  let current = { heading: 'Overview', lines: [] };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^(={2,4})\s*(.+?)\s*\1$/);
    if (headingMatch) {
      if (current.lines.length > 0) {
        sections.push({
          heading: current.heading,
          text: cleanArticleText(current.lines.join(' '))
        });
      }
      const level = headingMatch[1].length;
      const nextHeading = headingMatch[2].trim();
      if (stopSectionRegex.test(nextHeading)) {
        // Level 2 trailing bibliography/notes section marks the end of the narrative article
        if (level === 2) break;
        current = { heading: '__SKIP__', lines: [] };
      } else {
        current = { heading: nextHeading, lines: [] };
      }
      continue;
    }
    if (current.heading === '__SKIP__' || !line) continue;
    current.lines.push(line);
  }
  if (current.heading !== '__SKIP__' && current.lines.length > 0) {
    sections.push({
      heading: current.heading,
      text: cleanArticleText(current.lines.join(' '))
    });
  }
  return sections.filter((s) => s.text.length >= 40);
}

async function fetchWikipediaStory(parsedUrl) {
  const host = parsedUrl.hostname;
  const slugMatch = parsedUrl.pathname.match(/\/wiki\/(.+)$/);
  if (!slugMatch) return null;
  const pageTitle = decodeURIComponent(slugMatch[1]);
  const apiBase = `https://${host}/w/api.php`;

  const queryUrl =
    `${apiBase}?action=query&titles=${encodeURIComponent(pageTitle)}` +
    '&prop=extracts|pageimages|images&explaintext=1&pithumbsize=1280&imlimit=30&format=json&redirects=1';

  const res = await fetch(queryUrl, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'AetherADBStudio/1.0' }
  });
  if (!res.ok) return null;

  const data = await res.json();
  const pages = data?.query?.pages || {};
  const page = Object.values(pages)[0];
  if (!page || page.missing !== undefined || !page.extract) return null;

  const sections = parseWikipediaSections(page.extract);
  const fullText = sections.map((s) => `${s.heading}: ${s.text}`).join('\n\n') || cleanArticleText(page.extract);

  // Resolve real high-resolution image URLs from Wikipedia Commons (excluding tiny SVG icons/flags)
  const imageUrls = [];
  if (page.thumbnail?.source) {
    imageUrls.push(page.thumbnail.source);
  }

  const candidateFiles = (page.images || [])
    .map((img) => img.title)
    .filter((t) => {
      const lower = String(t || '').toLowerCase();
      return (
        (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png') || lower.endsWith('.webp')) &&
        !lower.includes('flag_') &&
        !lower.includes('logo') &&
        !lower.includes('icon') &&
        !lower.includes('commons-') &&
        !lower.includes('symbol')
      );
    })
    .slice(0, 14);

  if (candidateFiles.length > 0) {
    try {
      const imgQuery =
        `${apiBase}?action=query&titles=${encodeURIComponent(candidateFiles.join('|'))}` +
        '&prop=imageinfo&iiprop=url&iiurlwidth=1280&format=json';
      const imgRes = await fetch(imgQuery, {
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'AetherADBStudio/1.0' }
      });
      if (imgRes.ok) {
        const imgJson = await imgRes.json();
        const imgPages = Object.values(imgJson?.query?.pages || {});
        for (const ip of imgPages) {
          const url = ip?.imageinfo?.[0]?.thumburl || ip?.imageinfo?.[0]?.url;
          if (url && !imageUrls.includes(url)) {
            imageUrls.push(url);
          }
        }
      }
    } catch {
      // Keep main thumbnail if extra image lookup fails
    }
  }

  const paragraphs = sections.map((s) => s.text);
  const words = fullText.split(/\s+/).filter(Boolean);
  return {
    title: page.title || pageTitle.replace(/_/g, ' '),
    sourceUrl: parsedUrl.toString(),
    wordCount: words.length,
    estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
    paragraphs,
    sections,
    imageUrls,
    text: fullText
  };
}

function extractImageUrlsFromHtml(html, sourceUrl) {
  const urls = [];
  const pushUrl = (raw) => {
    if (!raw || raw.startsWith('data:')) return;
    try {
      const abs = new URL(raw, sourceUrl).toString();
      const lower = abs.toLowerCase();
      if (
        (lower.includes('.jpg') || lower.includes('.jpeg') || lower.includes('.png') || lower.includes('.webp') || raw.includes('og:image')) &&
        !lower.includes('favicon') &&
        !lower.includes('icon') &&
        !lower.includes('sprite') &&
        !urls.includes(abs)
      ) {
        urls.push(abs);
      }
    } catch {
      // ignore invalid URL
    }
  };

  const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  if (ogMatch?.[1]) pushUrl(ogMatch[1]);

  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = imgRegex.exec(html)) !== null && urls.length < 15) {
    pushUrl(m[1]);
  }
  return urls;
}

export function extractReadableStoryFromHtml(html, sourceUrl = '') {
  const raw = String(html || '');
  if (!raw.trim()) throw new Error('Empty page content received');

  // Check for explicit anti-bot / login challenge pages instead of scraping junk
  const lower = raw.toLowerCase();
  if (
    (lower.includes('cf-browser-verification') ||
      lower.includes('just a moment...') ||
      lower.includes('enable javascript and cookies to continue')) &&
    raw.length < 25000
  ) {
    throw new Error(
      'This link is protected by an anti-bot or login gate. Open it in your browser and paste the story text directly.'
    );
  }

  const titleMatch =
    raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
    raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    : 'Imported Story';

  // Prefer <article> or <main> if present
  const articleMatch = raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let body = (articleMatch?.[1] || mainMatch?.[1] || raw)
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|section|br|li|h1|h2|h3|h4|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  body = decodeHtmlEntities(body);

  const paragraphs = body
    .split(/\n+/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(
      (line) =>
        line.length >= 25 &&
        line.toLowerCase() !== title.toLowerCase() &&
        !/^(cookie|privacy|subscribe|sign in|menu|copyright)/i.test(line)
    );

  const text = paragraphs.join('\n\n').trim();
  if (!text || text.length < 40) {
    const socialFallback = extractSocialMetaFromHtml(raw, sourceUrl);
    if (socialFallback) return socialFallback;
    throw new Error(
      'Could not extract readable story text from this link. Paste the story text directly below.'
    );
  }

  const imageUrls = sourceUrl ? extractImageUrlsFromHtml(raw, sourceUrl) : [];
  const words = text.split(/\s+/).filter(Boolean);
  return {
    title,
    sourceUrl,
    wordCount: words.length,
    estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
    paragraphs,
    imageUrls,
    text
  };
}

function extractMetaContent(html, attrName, attrValue) {
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

function cleanHashtagsToIdea(rawText) {
  const str = String(rawText || '').trim();
  const tags = [];
  const withoutTags = str
    .replace(/#([\p{L}\p{N}_]+)/gu, (_m, tag) => {
      tags.push(tag);
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutTags.length >= 12) {
    return tags.length > 0 ? `${withoutTags} (Themes: ${tags.slice(0, 6).join(', ')})` : withoutTags;
  }
  return str;
}

export function extractSocialMetaFromHtml(html, sourceUrl = '') {
  const raw = String(html || '');
  if (!raw.trim()) return null;

  const ogTitle =
    extractMetaContent(raw, 'property', 'og:title') ||
    extractMetaContent(raw, 'name', 'twitter:title') ||
    (raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
      ? decodeHtmlEntities(raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)[1].replace(/\s+/g, ' ').trim())
      : '');
  const ogDesc =
    extractMetaContent(raw, 'property', 'og:description') ||
    extractMetaContent(raw, 'name', 'twitter:description') ||
    extractMetaContent(raw, 'name', 'description');
  const ogImage =
    extractMetaContent(raw, 'property', 'og:image') ||
    extractMetaContent(raw, 'name', 'twitter:image');

  const combined = [ogTitle, cleanHashtagsToIdea(ogDesc)]
    .filter((s) => s && s.length >= 4)
    .filter((s, idx, arr) => arr.indexOf(s) === idx)
    .join('. ');

  if (combined.length < 12) return null;

  let platform = 'Social';
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase();
    if (host.includes('youtube') || host.includes('youtu.be')) platform = 'YouTube';
    else if (host.includes('tiktok')) platform = 'TikTok';
    else if (host.includes('instagram')) platform = 'Instagram';
    else if (host.includes('facebook') || host.includes('fb.watch')) platform = 'Facebook';
    else if (host.includes('twitter') || host.includes('x.com')) platform = 'X';
    else if (host.includes('vimeo')) platform = 'Vimeo';
  } catch {
    // ignore
  }

  const words = combined.split(/\s+/).filter(Boolean);
  return {
    title: ogTitle || `${platform} Story Idea`,
    sourceUrl,
    platform,
    isSocialReference: true,
    wordCount: words.length,
    estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
    paragraphs: [combined],
    imageUrls: ogImage ? [ogImage] : [],
    text: combined
  };
}

export function extractYouTubeVideoId(parsedUrl) {
  const host = parsedUrl.hostname.toLowerCase();
  if (host === 'youtu.be') {
    return parsedUrl.pathname.replace(/^\/+/, '').split('/')[0] || null;
  }
  if (host.includes('youtube.com')) {
    const v = parsedUrl.searchParams.get('v');
    if (v) return v;
    const m = parsedUrl.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function fetchYouTubeStory(parsedUrl) {
  const videoId = extractYouTubeVideoId(parsedUrl);
  if (!videoId) return null;

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;

  let title = '';
  let author = '';
  const imageUrls = [];

  try {
    const oeRes = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'AetherADBStudio/1.0' }
    });
    if (oeRes.ok) {
      const oe = await oeRes.json();
      title = String(oe.title || '').trim();
      author = String(oe.author_name || '').trim();
      if (oe.thumbnail_url) imageUrls.push(oe.thumbnail_url);
    }
  } catch {
    // fallback to watch page
  }

  let description = '';
  let transcript = '';
  try {
    const pageRes = await fetch(`${canonicalUrl}&hl=en`, {
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
      if (playerMatch?.[1]) {
        const player = JSON.parse(playerMatch[1]);
        const vd = player?.videoDetails || {};
        if (!title && vd.title) title = String(vd.title).trim();
        if (!author && vd.author) author = String(vd.author).trim();
        if (vd.shortDescription) {
          description = String(vd.shortDescription)
            .replace(/https?:\/\/\S+/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1800);
        }
        const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
        const chosenTrack =
          tracks.find((t) => String(t.languageCode || '').startsWith('en') && t.kind !== 'asr') ||
          tracks.find((t) => String(t.languageCode || '').startsWith('en')) ||
          tracks[0];
        if (chosenTrack?.baseUrl) {
          try {
            const capRes = await fetch(chosenTrack.baseUrl, { signal: AbortSignal.timeout(8000) });
            if (capRes.ok) {
              const xml = await capRes.text();
              const lines = Array.from(xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g))
                .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
                .filter(Boolean);
              transcript = lines.join(' ').slice(0, 3500);
            }
          } catch {
            // captions optional
          }
        }
      }
    }
  } catch {
    // watch page optional if oEmbed succeeded
  }

  const parts = [];
  if (title) parts.push(`Title: ${title}`);
  if (author) parts.push(`Creator: ${author}`);
  if (description) parts.push(description);
  if (transcript) parts.push(`Spoken narration: ${transcript}`);

  const text = parts.join('\n\n').trim();
  if (!text) return null;

  if (imageUrls.length === 0) {
    imageUrls.push(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
  }

  const words = text.split(/\s+/).filter(Boolean);
  return {
    title: title || 'YouTube Movie Reference',
    sourceUrl: canonicalUrl,
    platform: 'YouTube',
    author,
    isSocialReference: true,
    wordCount: words.length,
    estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
    paragraphs: parts,
    imageUrls,
    text
  };
}

async function fetchTikTokStory(parsedUrl) {
  const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsedUrl.toString())}`;
  try {
    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
      }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawCaption = String(data.title || '').trim();
    const author = String(data.author_name || '').trim();
    const cleanedIdea = cleanHashtagsToIdea(rawCaption);
    const title = cleanedIdea.split(/[.!?\n]/)[0].slice(0, 80).trim() || `TikTok Story by ${author || 'Creator'}`;
    const text = [cleanedIdea, author ? `Inspired by TikTok creator @${author}` : '']
      .filter(Boolean)
      .join('. ');
    if (text.length < 10) return null;

    const words = text.split(/\s+/).filter(Boolean);
    return {
      title,
      sourceUrl: parsedUrl.toString(),
      platform: 'TikTok',
      author,
      isSocialReference: true,
      wordCount: words.length,
      estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
      paragraphs: [text],
      imageUrls: data.thumbnail_url ? [data.thumbnail_url] : [],
      text
    };
  } catch {
    return null;
  }
}

async function fetchRedditStory(parsedUrl) {
  try {
    const jsonUrl = `https://www.reddit.com${parsedUrl.pathname.replace(/\/$/, '')}.json?raw_json=1`;
    const res = await fetch(jsonUrl, {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'AetherADBStudio/1.0' }
    });
    if (!res.ok) return null;
    const json = await res.json();
    const post = json?.[0]?.data?.children?.[0]?.data;
    if (!post) return null;

    const title = String(post.title || 'Reddit Story').trim();
    const body = String(post.selftext || '').trim();
    const text = body.length >= 30 ? body : `${title}. ${body}`.trim();
    const imageUrls = [];
    const preview = post.preview?.images?.[0]?.source?.url;
    if (preview) imageUrls.push(preview);
    else if (post.thumbnail && post.thumbnail.startsWith('http')) imageUrls.push(post.thumbnail);

    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const words = text.split(/\s+/).filter(Boolean);
    return {
      title,
      sourceUrl: parsedUrl.toString(),
      platform: 'Reddit',
      author: post.author || '',
      isSocialReference: body.length < 120,
      wordCount: words.length,
      estimatedReadMinutes: Number((words.length / 150).toFixed(1)),
      paragraphs,
      imageUrls,
      text
    };
  } catch {
    return null;
  }
}

export async function fetchStoryFromUrl(rawUrl) {
  const urlStr = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Please enter a valid http:// or https:// story or social link');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http:// and https:// URLs are supported');
  }

  const host = parsed.hostname.toLowerCase();

  if (host.endsWith('wikipedia.org') && parsed.pathname.includes('/wiki/')) {
    const wikiStory = await fetchWikipediaStory(parsed);
    if (wikiStory) return wikiStory;
  }

  if (host.includes('youtube.com') || host === 'youtu.be') {
    const ytStory = await fetchYouTubeStory(parsed);
    if (ytStory) return ytStory;
  }

  if (host.includes('tiktok.com')) {
    const ttStory = await fetchTikTokStory(parsed);
    if (ttStory) return ttStory;
  }

  if (host.includes('reddit.com') && parsed.pathname.includes('/comments/')) {
    const rdStory = await fetchRedditStory(parsed);
    if (rdStory) return rdStory;
  }

  const response = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8'
    }
  });

  if (!response.ok) {
    throw new Error(`Story link returned HTTP ${response.status}. You can paste the story text directly instead.`);
  }

  const contentType = response.headers.get('content-type') || '';
  const bodyText = await response.text();

  if (contentType.includes('text/plain')) {
    const clean = bodyText.trim();
    const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return {
      title: parsed.pathname.split('/').pop() || 'Text Story',
      sourceUrl: parsed.toString(),
      wordCount: clean.split(/\s+/).filter(Boolean).length,
      estimatedReadMinutes: Number((clean.split(/\s+/).length / 150).toFixed(1)),
      paragraphs,
      text: clean
    };
  }

  return extractReadableStoryFromHtml(bodyText, parsed.toString());
}

export function formatTimecode(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function splitSentences(text) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const raw = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [normalized];
  return raw.map((s) => s.trim()).filter((s) => s.length > 3);
}

function inferCharacterCandidates(text) {
  const stopWords = new Set([
    'The', 'This', 'That', 'There', 'Then', 'When', 'Where', 'While', 'After', 'Before',
    'Once', 'Suddenly', 'However', 'Meanwhile', 'Inside', 'Outside', 'Chapter', 'Part',
    'They', 'Their', 'With', 'From', 'Into', 'Under', 'Over', 'Above', 'Below', 'Every'
  ]);
  const counts = new Map();
  const matches = text.match(/\b[A-Z][a-z]{2,15}\b/g) || [];
  for (const word of matches) {
    if (stopWords.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name]) => name);
}

function getNarrativeAct(index, total) {
  const ratio = (index + 1) / total;
  if (index === 0) return 'Opening Hook';
  if (ratio <= 0.2) return 'Act I · Setup';
  if (ratio <= 0.55) return 'Act II · Rising Action';
  if (ratio <= 0.78) return 'Act II · Turning Point';
  if (ratio < 0.94) return 'Act III · Climax';
  return 'Act III · Resolution';
}

function pickSpeakableSlice(sliceSentences, maxWords = 28) {
  if (!sliceSentences || sliceSentences.length === 0) return '';
  let startIndex = 0;
  if (sliceSentences.length > 2) {
    const pronounLead = /^(He|She|They|It|This|That|These|Those|However|Meanwhile|Additionally|In addition|For example)\b/;
    const betterIdx = sliceSentences.findIndex((s, idx) => idx < 6 && s.length >= 25 && !pronounLead.test(s.trim()));
    if (betterIdx > 0) startIndex = betterIdx;
  }

  const selected = [];
  let wordCount = 0;
  for (const s of sliceSentences.slice(startIndex)) {
    const clean = cleanArticleText(s);
    if (!clean || clean.length < 12) continue;
    const words = clean.split(/\s+/).length;
    if (selected.length === 0 || wordCount + words <= maxWords) {
      selected.push(clean);
      wordCount += words;
    }
    if (wordCount >= maxWords - 4) break;
  }
  return selected.join(' ');
}

function distributeBeats(sentences, totalParts, title, sections = null) {
  if (Array.isArray(sections) && sections.length > 0) {
    const sectionItems = sections
      .map((sec) => ({
        heading: sec.heading,
        sentences: splitSentences(sec.text)
      }))
      .filter((sec) => sec.sentences.length > 0);

    if (sectionItems.length > 0) {
      const tagged = sectionItems.flatMap((sec) =>
        sec.sentences.map((sentence) => ({ heading: sec.heading, sentence }))
      );
      if (tagged.length >= totalParts) {
        return Array.from({ length: totalParts }, (_, i) => {
          const start = Math.floor((i * tagged.length) / totalParts);
          const end = Math.max(start + 1, Math.floor(((i + 1) * tagged.length) / totalParts));
          const slice = tagged.slice(start, end);
          return {
            sectionTitle: slice[0]?.heading || 'Story',
            narration: pickSpeakableSlice(slice.map((x) => x.sentence), 28)
          };
        });
      }
    }
  }

  if (sentences.length === 0) {
    return Array.from({ length: totalParts }, (_, i) => ({
      sectionTitle: `Part ${i + 1}`,
      narration: `Scene ${i + 1} of "${title}", advancing the story continuously.`
    }));
  }

  if (sentences.length >= totalParts) {
    return Array.from({ length: totalParts }, (_, i) => {
      const start = Math.floor((i * sentences.length) / totalParts);
      const end = Math.max(start + 1, Math.floor(((i + 1) * sentences.length) / totalParts));
      return {
        sectionTitle: '',
        narration: pickSpeakableSlice(sentences.slice(start, end), 28)
      };
    });
  }

  // Expand shorter stories smoothly across all scenes without losing sequence
  const beats = [];
  for (let i = 0; i < totalParts; i++) {
    const srcIdx = Math.min(sentences.length - 1, Math.floor((i * sentences.length) / totalParts));
    const baseSentence = sentences[srcIdx];
    const isRepeat = i > 0 && Math.floor(((i - 1) * sentences.length) / totalParts) === srcIdx;
    if (!isRepeat) {
      beats.push({ sectionTitle: '', narration: baseSentence });
    } else {
      beats.push({
        sectionTitle: '',
        narration: `Continuing this moment: ${baseSentence}`
      });
    }
  }
  return beats;
}

async function refineWithGemini({
  apiKey,
  title,
  storyText,
  totalParts,
  clipDurationSec,
  style,
  aspectRatio,
  characterAnchor,
  worldAnchor
}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const prompt = `You are a film director creating a cohesive ${Math.round(
    totalParts * clipDurationSec
  )}-second (3+ minute) multi-part storyboard for Google Flow (Veo SceneBuilder).
Break the following story into EXACTLY ${totalParts} sequential scenes (${clipDurationSec}s each) so that part 1 -> part ${totalParts} forms one continuous, logical visual narrative where characters, wardrobe, props, lighting, and story events carry over accurately from scene to scene.

Title: ${title}
Visual Style: ${style}
Aspect Ratio: ${aspectRatio}
Character Consistency Anchor: ${characterAnchor || 'Maintain identical protagonist appearance across every part'}
World/Setting Anchor: ${worldAnchor || 'Maintain continuous setting progression'}

Story:
${storyText.slice(0, 12000)}

Return ONLY valid JSON array of ${totalParts} objects, each with keys:
- "beat": short 6-10 word scene title
- "narration": 1-2 spoken voiceover sentences matching the story chronologically
- "continuityBridge": how this scene picks up immediately from the previous scene's ending
- "cameraShot": specific camera movement and framing
- "flowAction": either "New Scene" (for part 1 or major location jump) or "Extend / Jump To"
- "googleFlowPrompt": complete 45-70 word Google Flow Veo video generation prompt describing the consistent character, lighting, action, and camera movement without meta-commentary.`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(35000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const scenes = JSON.parse(rawText);
  if (!Array.isArray(scenes) || scenes.length === 0) {
    throw new Error('Gemini returned empty storyboard');
  }
  return scenes;
}

const GENRE_PROFILES = {
  adventure: {
    mood: 'sweeping wonder and rising peril',
    allyRole: 'an unexpected travel companion with an old map',
    obstacle: 'a treacherous barrier that blocks the main path',
    twist: 'the true secret behind the quest is far bigger than anyone guessed',
    climaxAction: 'one final fearless leap to save what matters most',
    resolutionTone: 'peaceful sunrise over a changed horizon'
  },
  comedy: {
    mood: 'playful slapstick mischief and escalating chaos',
    allyRole: 'a clever little sidekick who watches from the shadows',
    obstacle: 'an over-the-top chain reaction of traps and flying props',
    twist: 'both rivals accidentally team up when a bigger threat steals the prize',
    climaxAction: 'a hilariously timed contraption that backfires on the troublemaker',
    resolutionTone: 'a cheeky wink and a shared victory laugh'
  },
  'sci-fi': {
    mood: 'glowing neon futurism and ticking countdown tension',
    allyRole: 'a flickering hologram guide with half-erased memories',
    obstacle: 'lockdown drones patrolling the flooded transit sector',
    twist: 'the mysterious signal actually came from the hero’s own past',
    climaxAction: 'rerouting the last reserve power cell before system shutdown',
    resolutionTone: 'clean starlight illuminating a newly awakened skyline'
  },
  fantasy: {
    mood: 'ancient magic and luminous enchanted forests',
    allyRole: 'a glowing lantern spirit perched upon a weathered staff',
    obstacle: 'shifting stone ruins guarded by slumbering crystal golems',
    twist: 'the forgotten spell requires courage rather than brute force',
    climaxAction: 'raising the relic aloft as magic ripples across the realm',
    resolutionTone: 'golden petals drifting through calm twilight air'
  },
  mystery: {
    mood: 'misty noir clues and quiet suspense',
    allyRole: 'a sharp-eyed witness holding one torn photograph',
    obstacle: 'a locked archive room with fading footprints across the floor',
    twist: 'the culprit was hiding in plain sight behind the opening clue',
    climaxAction: 'revealing the missing evidence just before escape',
    resolutionTone: 'morning rain washing the quiet cobblestones clean'
  },
  drama: {
    mood: 'deep heart, resilience, and emotional warmth',
    allyRole: 'a gentle mentor who offers quiet encouragement',
    obstacle: 'a painful setback that threatens to end the dream forever',
    twist: 'what felt like a failure turns out to be the missing key',
    climaxAction: 'stepping forward in front of everyone despite trembling fear',
    resolutionTone: 'warm golden light and an unforgettable embrace'
  }
};

function resolveGenreProfile(genre = 'adventure', ideaText = '') {
  const raw = `${genre} ${ideaText}`.toLowerCase();
  if (/comedy|funny|cartoon|slapstick|tom|jerry|prank|laugh/.test(raw)) return { key: 'comedy', ...GENRE_PROFILES.comedy };
  if (/sci-fi|robot|space|cyber|neon|future|ai|planet|android/.test(raw)) return { key: 'sci-fi', ...GENRE_PROFILES['sci-fi'] };
  if (/fantasy|magic|dragon|wizard|kingdom|spirit|curse|enchant/.test(raw)) return { key: 'fantasy', ...GENRE_PROFILES.fantasy };
  if (/mystery|detective|clue|haunted|ghost|secret|crime|shadow/.test(raw)) return { key: 'mystery', ...GENRE_PROFILES.mystery };
  if (/drama|family|emotional|hope|music|love|dream|life/.test(raw)) return { key: 'drama', ...GENRE_PROFILES.drama };
  return { key: 'adventure', ...GENRE_PROFILES.adventure };
}

function deriveIdeaTitle(idea, explicitTitle = '') {
  if (explicitTitle && explicitTitle.trim()) return explicitTitle.trim();
  const clean = String(idea || '')
    .replace(/^(a story about|a movie about|make a story about|an animated movie about|idea:)\s*/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  const clause = clean.split(/\b(?:and tries|and finds|and decides|before|while|because|,)\b/i)[0]?.trim() || clean;
  const words = clause.split(/\s+/).filter(Boolean).slice(0, 7);
  while (words.length > 2 && /^(a|an|the|in|on|at|to|of|for|with|into|toward)$/i.test(words[words.length - 1])) {
    words.pop();
  }
  if (words.length === 0) return 'Animated Movie Story';
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function inferIdeaElements(idea, { title = '', genre = '', protagonist = '', setting = '' } = {}) {
  const cleanIdea = String(idea || '').replace(/\s+/g, ' ').trim();
  const stripped = cleanIdea.replace(/^(a story about|a movie about|make a story about|idea:)\s*/i, '').trim();
  const lower = stripped.charAt(0).toLowerCase() + stripped.slice(1);

  const properNames = inferCharacterCandidates(cleanIdea);
  const heroMatch = cleanIdea.match(
    /^((?:a|an|two|three)\s+[a-z0-9\s-]{3,28}?)(?=\s+(?:finds|discovers|meets|must|tries|embarks|sets|goes|teams|runs|travels|lives|wakes|enters|chases|saves|wants|who)\b)/i
  );
  const rawHero =
    protagonist.trim() ||
    (properNames.length >= 2 ? `${properNames[0]} and ${properNames[1]}` : properNames[0]) ||
    heroMatch?.[1]?.trim() ||
    'our protagonist';
  const hero = rawHero.replace(/^(A|An|Two|Three)\s+/, (m) => m.toLowerCase());

  const settingMatch = cleanIdea.match(
    /\b(?:in|inside|across|on|through|at)\s+(?:a|an|the)?\s*([^,.!?]{3,38}?)(?=\s+(?:and|who|which|that|before|while|to|as)\b|[,.!?]|$)/i
  );
  const world =
    setting.trim() ||
    (settingMatch ? settingMatch[1].trim() : 'a vividly animated world full of hidden wonders');

  const premise = lower.replace(/[.!?]+$/, '');
  const resolvedTitle = deriveIdeaTitle(cleanIdea, title);
  const profile = resolveGenreProfile(genre, cleanIdea);

  return { hero, world, premise, cleanIdea, title: resolvedTitle, profile };
}

function buildOfflineScreenplayFromIdea({
  idea,
  title = '',
  genre = 'adventure',
  protagonist = '',
  setting = '',
  totalParts = 23
}) {
  const { hero, world, premise, cleanIdea, title: resolvedTitle, profile } = inferIdeaElements(idea, {
    title,
    genre,
    protagonist,
    setting
  });

  const masterArc = [
    {
      section: 'Opening Hook',
      narration: `Our story opens inside ${world}, where everything begins the moment we meet ${hero}.`,
      action: `Wide animated establishing view over ${world}, slowly zooming toward ${hero} in frame.`
    },
    {
      section: 'Ordinary World',
      narration: `Life moves at its usual rhythm until ${hero} notices something out of place nearby.`,
      action: `${hero} moves through daily routine inside ${world}, eyes drawn toward a subtle glowing detail.`
    },
    {
      section: 'The Spark',
      narration: `Everything changes as the heart of the story unfolds: ${premise}.`,
      action: `${hero} reacts with wide-eyed curiosity right as the core premise begins to happen.`
    },
    {
      section: 'First Reaction',
      narration: `Stunned by what just happened, ${hero} hesitates for one breath before stepping closer.`,
      action: `Close expressive animated shot of ${hero} cautiously reaching forward.`
    },
    {
      section: 'The Decision',
      narration: `Realizing nobody else can handle this alone, ${hero} makes a bold choice to take action.`,
      action: `${hero} checks essential gear, straightens posture, and commits with determined eyes.`
    },
    {
      section: 'Crossing Threshold',
      narration: `Leaving safety behind, ${hero} sets off deeper into the unknown reaches of ${world}.`,
      action: `Tracking side shot as ${hero} steps beyond the familiar boundary into dramatic new lighting.`
    },
    {
      section: 'First Wonder',
      narration: `Deeper along the trail, ${world} reveals breathtaking sights brimming with ${profile.mood}.`,
      action: `Sweeping camera pan uncovering intricate animated landmarks and ambient motion.`
    },
    {
      section: 'Unexpected Ally',
      narration: `Just when directions grow confusing, ${hero} encounters ${profile.allyRole}.`,
      action: `Two-shot framing as ${profile.allyRole} steps into view beside ${hero}.`
    },
    {
      section: 'Shared Purpose',
      narration: `After trading careful words and signals, they agree to press forward together.`,
      action: `${hero} and ${profile.allyRole} exchange a resolute nod and move down the path side by side.`
    },
    {
      section: 'First Clue',
      narration: `Their path leads to a subtle clue showing exactly where the next challenge awaits.`,
      action: `Over-the-shoulder shot inspecting a clear visual mark guiding them forward.`
    },
    {
      section: 'Rising Obstacle',
      narration: `Suddenly their momentum halts before ${profile.obstacle}.`,
      action: `Dynamic low-angle framing highlighting ${profile.obstacle} blocking their route.`
    },
    {
      section: 'Clever Attempt',
      narration: `Instead of retreating, ${hero} improvises a daring plan to slip past the danger.`,
      action: `Quick kinetic action sequence showing ${hero} darting and dodging with agility.`
    },
    {
      section: 'Narrow Escape',
      narration: `With inches to spare, they clear the hazard and catch their breath on the far side.`,
      action: `Dust settles behind ${hero} and ${profile.allyRole} as they regain balance.`
    },
    {
      section: 'Midpoint Discovery',
      narration: `Here at the journey's center lies a stunning realization: ${profile.twist}.`,
      action: `Dramatic slow push-in as light illuminates the unexpected truth on ${hero}'s face.`
    },
    {
      section: 'Stakes Deepen',
      narration: `Understanding what is truly at risk now changes the entire mission for ${hero}.`,
      action: `Moody dusk lighting casts long shadows while ${hero} weighs the heavier stakes.`
    },
    {
      section: 'New Strategy',
      narration: `Working tightly together, they chart a smarter route straight toward the goal.`,
      action: `${hero} points decisively ahead while ${profile.allyRole} prepares for the next stage.`
    },
    {
      section: 'Approaching Danger',
      narration: `Dark clouds and urgent pressure close in as the final destination comes within sight.`,
      action: `Atmospheric tracking shot through rising wind and glowing highlights toward the finale zone.`
    },
    {
      section: 'The Setback',
      narration: `Right on the verge of success, an unexpected setback knocks ${hero} off balance.`,
      action: `Sudden jolting framing as obstacles close in and hope appears momentarily dimmed.`
    },
    {
      section: 'Darkest Hour',
      narration: `For a quiet suspended moment, it looks as though everything they struggled for might slip away.`,
      action: `Intimate close-up of ${hero} catching a glimmer of hope amidst deep shadows.`
    },
    {
      section: 'Inner Resolve',
      narration: `Remembering why this journey began—${premise}—${hero} rises with renewed courage.`,
      action: `${hero} stands tall, eyes reflecting warm rim light as determination locks in.`
    },
    {
      section: 'Final Push',
      narration: `Moving at full speed now, ${hero} charges into the heart of the final test.`,
      action: `Fluid Steadicam motion weaving forward through dramatic bursts of light and energy.`
    },
    {
      section: 'The Climax',
      narration: `In a breathless decisive moment, it all comes down to ${profile.climaxAction}.`,
      action: `Peak animated hero frame capturing the bold climactic turn in vivid detail.`
    },
    {
      section: 'Turning Tide',
      narration: `The strategy works cleanly, transforming danger into triumph across ${world}.`,
      action: `Bright luminous contrast bursts across frame as tension releases in triumphant motion.`
    },
    {
      section: 'Resolution & Dawn',
      narration: `At last the journey comes full circle, leaving ${hero} forever changed under ${profile.resolutionTone}.`,
      action: `Calm wide pullback framing ${hero} looking out peacefully over transformed ${world}.`
    }
  ];

  const presets = {
    1: [2],
    2: [0, 23],
    3: [0, 2, 23],
    4: [0, 2, 21, 23],
    5: [0, 2, 10, 21, 23],
    6: [0, 2, 7, 13, 21, 23]
  };
  let arcIndices;
  if (presets[totalParts]) {
    arcIndices = presets[totalParts];
  } else {
    arcIndices = [0, 2];
    const midCount = totalParts - 3;
    for (let k = 0; k < midCount; k++) {
      const idx = 3 + Math.min(19, Math.round((k * 19) / Math.max(1, midCount - 1)));
      arcIndices.push(idx);
    }
    arcIndices.push(23);
  }

  const selectedBeats = arcIndices.map((arcIdx) => {
    const tmpl = masterArc[Math.min(masterArc.length - 1, arcIdx)];
    return {
      sectionTitle: tmpl.section,
      narration: tmpl.narration,
      visualAction: tmpl.action
    };
  });

  const storyText = selectedBeats.map((b) => b.narration).join(' ');
  const sections = selectedBeats.map((b) => ({ heading: b.sectionTitle, text: b.narration }));

  return {
    title: resolvedTitle,
    hero,
    world,
    genre: profile.key,
    idea: cleanIdea,
    characterAnchor: `Consistent main characters (${hero}) keeping identical faces, outfits, colors, and proportions`,
    worldAnchor: `Cohesive animated setting (${world}) with continuous ${profile.mood}`,
    storyText,
    sections,
    structuredBeats: selectedBeats
  };
}

async function expandIdeaWithGemini({
  apiKey,
  idea,
  title = '',
  genre = 'adventure',
  protagonist = '',
  setting = '',
  totalParts,
  clipDurationSec,
  style,
  aspectRatio
}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const prompt = `You are an award-winning animated film writer and director.
Expand this short movie idea into a complete, cohesive, emotionally engaging ${totalParts}-scene screenplay storyboard (${clipDurationSec}s per scene) where Scene 1 through Scene ${totalParts} tells a clear beginning, middle, twist, climax, and satisfying ending so EVERY scene makes logical sense in sequence.

Movie Idea: ${idea}
Title hint: ${title || 'Create a fitting title'}
Genre/Mood: ${genre || 'Adventure Animation'}
Protagonist hint: ${protagonist || 'Infer from idea'}
Setting hint: ${setting || 'Infer from idea'}
Visual Style: ${style}
Aspect Ratio: ${aspectRatio}

Return ONLY valid JSON object:
{
  "title": "Movie Title",
  "characterAnchor": "Detailed fixed visual look for recurring protagonist(s) across all scenes",
  "worldAnchor": "Detailed fixed visual setting description",
  "scenes": [
    {
      "sectionTitle": "Short Beat Label",
      "beat": "Short 5-8 word beat title",
      "narration": "1-2 vivid spoken voiceover sentences continuing directly from the previous scene",
      "continuityBridge": "How this exact moment connects visually and narratively from the previous scene",
      "cameraShot": "Camera framing and motion",
      "flowAction": "New Scene or Extend / Jump To",
      "googleFlowPrompt": "Complete 50-75 word Veo animated video prompt with fixed character look, action, lighting, and camera motion"
    }
  ]
}
Must contain EXACTLY ${totalParts} scene objects.`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(40000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    throw new Error('Gemini returned invalid idea storyboard');
  }
  return parsed;
}

export async function generateStoryboardFromIdea({
  idea = '',
  title = '',
  genre = 'adventure',
  protagonist = '',
  setting = '',
  targetDurationSec = 180,
  clipDurationSec = 8,
  style = '3D Stylized Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
  aspectRatio = '16:9',
  characterAnchor = '',
  worldAnchor = '',
  geminiApiKey = ''
}) {
  const cleanIdea = String(idea || '').trim();
  if (!cleanIdea) {
    throw new Error('Enter a movie idea or premise first');
  }

  const clipSec = Math.max(4, Math.min(15, Number(clipDurationSec) || 8));
  const targetSec = Math.max(30, Math.min(600, Number(targetDurationSec) || 180));
  const totalParts = Math.max(1, Math.ceil(targetSec / clipSec));

  let geminiPlan = null;
  if (geminiApiKey && geminiApiKey.trim()) {
    try {
      geminiPlan = await expandIdeaWithGemini({
        apiKey: geminiApiKey.trim(),
        idea: cleanIdea,
        title,
        genre,
        protagonist,
        setting,
        totalParts,
        clipDurationSec: clipSec,
        style,
        aspectRatio
      });
    } catch {
      geminiPlan = null;
    }
  }

  if (geminiPlan) {
    const storyText = geminiPlan.scenes.map((s) => s.narration).join(' ');
    return generateCohesiveStoryboard({
      title: geminiPlan.title || deriveIdeaTitle(cleanIdea, title),
      storyText,
      sourceUrl: 'idea://auto-story',
      sections: geminiPlan.scenes.map((s) => ({ heading: s.sectionTitle || 'Scene', text: s.narration })),
      targetDurationSec: targetSec,
      clipDurationSec: clipSec,
      style,
      aspectRatio,
      characterAnchor: characterAnchor || geminiPlan.characterAnchor || '',
      worldAnchor: worldAnchor || geminiPlan.worldAnchor || '',
      preplannedScenes: geminiPlan.scenes,
      plannerMode: 'gemini-idea-writer',
      skipIdeaExpansion: true
    });
  }

  const screenplay = buildOfflineScreenplayFromIdea({
    idea: cleanIdea,
    title,
    genre,
    protagonist,
    setting,
    totalParts
  });

  return generateCohesiveStoryboard({
    title: screenplay.title,
    storyText: screenplay.storyText,
    sourceUrl: 'idea://auto-story',
    sections: screenplay.sections,
    targetDurationSec: targetSec,
    clipDurationSec: clipSec,
    style,
    aspectRatio,
    characterAnchor: characterAnchor || screenplay.characterAnchor,
    worldAnchor: worldAnchor || screenplay.worldAnchor,
    preplannedScenes: screenplay.structuredBeats,
    plannerMode: 'idea-story-architect',
    skipIdeaExpansion: true
  });
}

export function sanitizeGoogleFlowPrompt(rawPrompt) {
  let out = String(rawPrompt || '');
  const replacements = [
    [/\bpixar[- ]style\b/gi, 'stylized 3D'],
    [/\bdisney[- ]style\b/gi, 'classic animated'],
    [/\bghibli[- ]style\b/gi, 'hand-painted'],
    [/\b(pixar|disney|dreamworks|illumination|studio ghibli|ghibli|marvel|dc comics|netflix|nintendo)\b/gi, 'cinematic'],
    [/\b(youtube|tiktok|instagram|facebook|twitter|reddit)\b/gi, ''],
    [/\b(minecraft|roblox|fortnite)\b/gi, 'stylized block'],
    [/\b(pokemon|pokémon)\b/gi, 'fantasy creature'],
    [/\b(lego)\b/gi, 'toy block'],
    [/\b(barbie)\b/gi, 'animated doll'],
    [/https?:\/\/\S+/gi, ''],
    [/[@#][\p{L}\p{N}_]+/gu, '']
  ];
  for (const [pattern, rep] of replacements) {
    out = out.replace(pattern, rep);
  }
  return out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

export async function generateCohesiveStoryboard({
  title = 'Untitled Video Story',
  storyText = '',
  sourceUrl = '',
  sections = null,
  imageUrls = [],
  targetDurationSec = 180,
  clipDurationSec = 8,
  style = '3D Stylized Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
  aspectRatio = '16:9',
  characterAnchor = '',
  worldAnchor = '',
  geminiApiKey = '',
  preplannedScenes = null,
  plannerMode: overridePlannerMode = '',
  skipIdeaExpansion = false
}) {
  const cleanText = String(storyText || '').trim();
  if (!cleanText) {
    throw new Error('Please provide a movie idea, story link, or story text first');
  }

  const clipSec = Math.max(4, Math.min(15, Number(clipDurationSec) || 8));
  const targetSec = Math.max(30, Math.min(600, Number(targetDurationSec) || 180));
  const totalParts = Math.max(1, Math.ceil(targetSec / clipSec));
  const totalDurationSec = totalParts * clipSec;

  // If user entered a brief 1-3 sentence movie idea without sections, expand into a logical full multi-scene arc automatically
  const rawSentences = splitSentences(cleanText);
  if (!skipIdeaExpansion && !preplannedScenes && (!sections || sections.length === 0) && rawSentences.length < 4 && totalParts >= 4) {
    return generateStoryboardFromIdea({
      idea: cleanText,
      title: title && !/^Untitled/i.test(title) ? title : '',
      targetDurationSec: targetSec,
      clipDurationSec: clipSec,
      style,
      aspectRatio,
      characterAnchor,
      worldAnchor,
      geminiApiKey
    });
  }

  const inferredChars = inferCharacterCandidates(cleanText);
  const resolvedCharacters =
    characterAnchor.trim() ||
    (inferredChars.length > 0
      ? `Consistent main characters (${inferredChars.join(', ')}) keeping identical faces, outfits, and proportions`
      : 'Consistent protagonist keeping identical face, outfit, and proportions across every scene');
  const resolvedWorld =
    worldAnchor.trim() || `Cohesive atmospheric world matching "${title}" with continuous lighting progression`;

  let aiScenes = preplannedScenes;
  let plannerMode = overridePlannerMode || 'cohesive-local';
  if (!aiScenes && geminiApiKey && geminiApiKey.trim()) {
    try {
      aiScenes = await refineWithGemini({
        apiKey: geminiApiKey.trim(),
        title,
        storyText: cleanText,
        totalParts,
        clipDurationSec: clipSec,
        style,
        aspectRatio,
        characterAnchor: resolvedCharacters,
        worldAnchor: resolvedWorld
      });
      plannerMode = 'gemini-ai';
    } catch {
      aiScenes = null;
    }
  }

  const sentences = rawSentences;
  const beats = distributeBeats(sentences, totalParts, title, sections);
  const resolvedImages = Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : [];

  const scenes = Array.from({ length: totalParts }, (_, idx) => {
    const partNumber = idx + 1;
    const startSec = idx * clipSec;
    const endSec = (idx + 1) * clipSec;
    const timecode = `${formatTimecode(startSec)} - ${formatTimecode(endSec)}`;
    const act = getNarrativeAct(idx, totalParts);
    const ai = aiScenes?.[idx];
    const beatObj = beats[idx] || { sectionTitle: '', narration: '' };

    const narration = ai?.narration || beatObj.narration;
    const visualAction = ai?.visualAction || narration;
    const prevNarration =
      idx === 0 ? '' : aiScenes?.[idx - 1]?.narration || beats[idx - 1]?.narration || '';
    const prevSummary =
      idx === 0
        ? 'Opening frame establishing the story world and protagonist.'
        : `Direct continuation from Part ${idx}: "${prevNarration.slice(0, 110)}..."`;
    const continuityBridge = ai?.continuityBridge || prevSummary;
    const cameraShot = ai?.cameraShot || CAMERA_PROGRESSION[idx % CAMERA_PROGRESSION.length];
    const lighting = LIGHTING_ARCS[Math.min(LIGHTING_ARCS.length - 1, Math.floor((idx / totalParts) * LIGHTING_ARCS.length))];
    const flowAction = ai?.flowAction || (idx === 0 ? 'New Scene' : 'Extend / Jump To');
    const sectionLabel = ai?.sectionTitle || beatObj.sectionTitle || act;
    const beatTitle =
      ai?.beat ||
      `${sectionLabel}: ${narration.split(/\s+/).slice(0, 7).join(' ').replace(/[,:;.]$/, '')}...`;
    const imageUrl =
      resolvedImages.length > 0
        ? resolvedImages[Math.min(resolvedImages.length - 1, Math.floor((idx * resolvedImages.length) / totalParts))]
        : '';

    const googleFlowPrompt =
      ai?.googleFlowPrompt ||
      [
        `${style}, ${aspectRatio} aspect ratio.`,
        `[Part ${partNumber}/${totalParts} · ${timecode}]`,
        `${resolvedCharacters}.`,
        idx === 0
          ? `Establish the setting cleanly: ${resolvedWorld}.`
          : `Seamlessly continue from the end of Part ${idx} with matching wardrobe, position, and mood.`,
        `Action: ${visualAction}`,
        `Camera & Lighting: ${cameraShot}, ${lighting}, smooth natural motion, no text overlays.`
      ].join(' ');

    return {
      id: `scene-${partNumber}`,
      partNumber,
      act,
      sectionTitle: sectionLabel,
      beat: beatTitle,
      startSec,
      endSec,
      durationSec: clipSec,
      timecode,
      flowAction,
      continuityBridge,
      cameraShot,
      narration,
      imageUrl,
      googleFlowPrompt,
      status: 'pending'
    };
  });

  return {
    id: `sb-${Date.now()}`,
    title,
    sourceUrl,
    style,
    aspectRatio,
    characterAnchor: resolvedCharacters,
    worldAnchor: resolvedWorld,
    imageUrls: resolvedImages,
    clipDurationSec: clipSec,
    targetDurationSec: targetSec,
    totalDurationSec,
    totalDurationFormatted: formatTimecode(totalDurationSec),
    totalParts,
    plannerMode,
    createdAt: new Date().toISOString(),
    storyText: cleanText,
    scenes
  };
}
