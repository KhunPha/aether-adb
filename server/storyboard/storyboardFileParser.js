import path from 'node:path';
import { generateCohesiveStoryboard } from './storyGenerator.js';

function formatSec(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function stripExt(fileName = '') {
  const base = path.basename(String(fileName || 'Uploaded Story')).replace(/\.[^.]+$/, '');
  return base.replace(/[_-]+/g, ' ').trim() || 'Uploaded Animated Story';
}

function parseCsvRows(rawText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const text = String(rawText || '').replace(/\r\n/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

function parseSrtOrVttCues(rawText) {
  const cleaned = String(rawText || '')
    .replace(/\uFEFF/g, '')
    .replace(/^WEBVTT[^\n]*\n*/i, '')
    .replace(/\r\n/g, '\n')
    .trim();
  const blocks = cleaned.split(/\n{2,}/);
  const lines = [];
  for (const blk of blocks) {
    const rawLines = blk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) continue;
    const filtered = rawLines.filter(
      (l) => !/^\d+$/.test(l) && !/^\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->/.test(l)
    );
    if (filtered.length > 0) {
      lines.push(filtered.join(' ').replace(/<[^>]+>/g, '').trim());
    }
  }
  return lines;
}

function buildSceneFromRecord(rec, idx, total, { clipDurationSec, style, aspectRatio, characterAnchor, worldAnchor }) {
  const partNum = Number(rec.partNumber || idx + 1);
  const startSec = idx * clipDurationSec;
  const endSec = startSec + clipDurationSec;
  const timecode = rec.timecode || `${formatSec(startSec)} - ${formatSec(endSec)}`;
  const narration = String(rec.narration || rec.voiceover || rec.beat || rec.text || '').trim();
  const act = rec.act || rec.sectionTitle || `Part ${partNum}`;
  const rawPrompt = String(rec.googleFlowPrompt || rec.prompt || rec.visualPrompt || '').trim();
  const continuityBridge =
    rec.continuityBridge ||
    rec.continuity ||
    (idx === 0 ? 'Opening animated sequence' : `Continuity from Part ${partNum - 1}`);
  const flowAction = rec.flowAction || (idx === 0 ? 'New Shot' : 'Extend + Smooth Match');
  const cameraShot = rec.cameraShot || 'Smooth cinematic animation shot';

  let googleFlowPrompt = rawPrompt;
  if (!googleFlowPrompt) {
    const pieces = [
      `${style}, ${aspectRatio} aspect ratio.`,
      `[Part ${partNum}/${total} · ${timecode}]`,
      characterAnchor ? `Characters: ${characterAnchor}.` : '',
      worldAnchor ? `Setting: ${worldAnchor}.` : '',
      `Action: ${narration || act}`,
      `Camera: ${cameraShot}, smooth animated motion, no text overlays.`
    ].filter(Boolean);
    googleFlowPrompt = pieces.join(' ');
  } else if (style && !googleFlowPrompt.toLowerCase().includes('animation') && !rawPrompt.toLowerCase().includes(style.split(',')[0].toLowerCase())) {
    googleFlowPrompt = `${style}, ${aspectRatio} aspect ratio. ${googleFlowPrompt}`;
  }

  return {
    id: rec.id || `scene-${partNum}`,
    partNumber: partNum,
    timecode,
    startSec,
    endSec,
    act,
    sectionTitle: rec.sectionTitle || act,
    flowAction,
    continuityBridge,
    beat: rec.beat || narration.slice(0, 140),
    narration: narration || googleFlowPrompt,
    cameraShot,
    lighting: rec.lighting || 'Consistent cinematic animated lighting',
    imageUrl: rec.imageUrl || '',
    googleFlowPrompt,
    status: 'pending'
  };
}

function tryParseStructuredTxt(rawText) {
  const text = String(rawText || '').replace(/\uFEFF/g, '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');

  let title = '';
  let style = '';
  let aspectRatio = '';
  let characterAnchor = '';
  let worldAnchor = '';

  const partRegex = /^(?:===\s*)?(?:PART|SCENE)\s*(\d+)(?:\s*\/\s*\d+)?(?:\s*\[([^\]]+)\])?(?:\s*\(([^)]+)\))?(?:\s*[:\-–—]?\s*(.*))?$/i;
  const mdPartRegex = /^#{1,4}\s*(?:PART|SCENE)\s*(\d+)\s*[:\-–—]?\s*(.*)$/i;

  const sections = [];
  let current = null;
  let mode = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!current) {
      const mTitle = line.match(/^(?:STORYBOARD|TITLE|#)\s*:?\s*(.+)$/i);
      if (mTitle && !partRegex.test(line)) {
        if (!title) title = mTitle[1].trim();
        continue;
      }
      const mStyle = line.match(/^STYLE\s*:\s*([^|]+)(?:\|\s*ASPECT\s*:\s*(.+))?$/i);
      if (mStyle) {
        style = mStyle[1].trim();
        if (mStyle[2]) aspectRatio = mStyle[2].trim();
        continue;
      }
      const mChar = line.match(/^CHARACTERS?\s*:\s*(.+)$/i);
      if (mChar) {
        characterAnchor = mChar[1].trim();
        continue;
      }
      const mWorld = line.match(/^WORLD\s*:\s*(.+)$/i);
      if (mWorld) {
        worldAnchor = mWorld[1].trim();
        continue;
      }
    }

    const pm = line.match(partRegex) || line.match(mdPartRegex);
    if (pm) {
      if (current) sections.push(current);
      const partNumber = Number(pm[1]);
      const extraMeta = pm[3] ? String(pm[3]).split('·').map((s) => s.trim()) : [];
      const trailing = String(pm[4] || pm[2] || '').replace(/===$/, '').trim();
      current = {
        partNumber,
        timecode: pm[2] && /\d:\d/.test(pm[2]) ? pm[2].trim() : '',
        act: extraMeta[0] || `Part ${partNumber}`,
        flowAction: extraMeta[1] || '',
        continuityBridge: '',
        narration: trailing,
        googleFlowPrompt: ''
      };
      mode = '';
      continue;
    }

    if (current) {
      if (/^Continuity\s*:/i.test(line)) {
        current.continuityBridge = line.replace(/^Continuity\s*:/i, '').trim();
        mode = 'continuity';
      } else if (/^(?:Narration|Voiceover|Story Beat|Script)\s*:/i.test(line)) {
        const val = line.replace(/^(?:Narration|Voiceover|Story Beat|Script)\s*:/i, '').trim();
        current.narration = current.narration ? `${current.narration} ${val}`.trim() : val;
        mode = 'narration';
      } else if (/^(?:Google Flow Prompt|Video Prompt|AI Prompt|Prompt)\s*:/i.test(line)) {
        const val = line.replace(/^(?:Google Flow Prompt|Video Prompt|AI Prompt|Prompt)\s*:/i, '').trim();
        current.googleFlowPrompt = val;
        mode = 'prompt';
      } else if (line) {
        if (mode === 'prompt') {
          current.googleFlowPrompt = `${current.googleFlowPrompt} ${line}`.trim();
        } else if (mode === 'narration' || !current.googleFlowPrompt) {
          current.narration = `${current.narration} ${line}`.trim();
        }
      }
    }
  }
  if (current) sections.push(current);

  if (sections.length >= 2) {
    return {
      isStructured: true,
      title,
      style,
      aspectRatio,
      characterAnchor,
      worldAnchor,
      scenes: sections
    };
  }
  return { isStructured: false, title };
}

/**
 * Parses an uploaded storyboard or storyline file (.txt, .md, .json, .srt, .vtt, .csv)
 * into a full Google Flow + Voiceover cohesive storyboard.
 */
export async function parseStoryboardOrStoryFile({
  fileName = 'story.txt',
  content = '',
  title = '',
  targetDurationSec = 180,
  clipDurationSec = 8,
  style = '3D Pixar-style Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion',
  aspectRatio = '16:9',
  characterAnchor = '',
  worldAnchor = '',
  geminiApiKey = ''
} = {}) {
  const raw = String(content || '').replace(/\uFEFF/g, '').trim();
  if (!raw) {
    throw new Error('Uploaded file is empty');
  }

  const ext = path.extname(String(fileName || '')).toLowerCase();
  const baseTitle = title.trim() || stripExt(fileName);
  const clipDur = Math.max(4, Math.min(15, Number(clipDurationSec) || 8));

  // 1. JSON Storyboard / Story object
  if (ext === '.json' || (raw.startsWith('{') || raw.startsWith('['))) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      if (ext === '.json') throw new Error('Invalid JSON storyboard file');
      parsed = null;
    }

    if (parsed) {
      const scenesArr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.scenes) ? parsed.scenes : null;
      if (scenesArr && scenesArr.length > 0) {
        const finalTitle = title.trim() || parsed.title || baseTitle;
        const finalStyle = style || parsed.style || '3D Pixar-style Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion';
        const finalAspect = aspectRatio || parsed.aspectRatio || '16:9';
        const finalChar = characterAnchor || parsed.characterAnchor || `Main animated characters from ${finalTitle}`;
        const finalWorld = worldAnchor || parsed.worldAnchor || `Cinematic animated world of ${finalTitle}`;
        const scenes = scenesArr.map((rec, i) =>
          buildSceneFromRecord(rec, i, scenesArr.length, {
            clipDurationSec: parsed.clipDurationSec || clipDur,
            style: finalStyle,
            aspectRatio: finalAspect,
            characterAnchor: finalChar,
            worldAnchor: finalWorld
          })
        );
        const totalDurationSec = scenes.length * (parsed.clipDurationSec || clipDur);
        return {
          id: `sb-${Date.now()}`,
          title: finalTitle,
          sourceUrl: `file://${path.basename(fileName)}`,
          style: finalStyle,
          aspectRatio: finalAspect,
          targetDurationSec: totalDurationSec,
          clipDurationSec: parsed.clipDurationSec || clipDur,
          totalParts: scenes.length,
          totalDurationFormatted: formatSec(totalDurationSec),
          characterAnchor: finalChar,
          worldAnchor: finalWorld,
          storyText: scenes.map((s) => s.narration).join(' '),
          importedFromFile: path.basename(fileName),
          createdAt: new Date().toISOString(),
          scenes
        };
      }

      // JSON containing storyText or chapters without scenes
      const jsonText =
        parsed.storyText ||
        parsed.story ||
        parsed.text ||
        (Array.isArray(parsed.chapters) ? parsed.chapters.map((c) => c.text || c.narration || JSON.stringify(c)).join('\n\n') : '') ||
        JSON.stringify(parsed);

      const sb = await generateCohesiveStoryboard({
        title: title.trim() || parsed.title || baseTitle,
        storyText: jsonText,
        sourceUrl: `file://${path.basename(fileName)}`,
        targetDurationSec,
        clipDurationSec: clipDur,
        style,
        aspectRatio,
        characterAnchor: characterAnchor || parsed.characterAnchor || '',
        worldAnchor: worldAnchor || parsed.worldAnchor || '',
        geminiApiKey
      });
      return { ...sb, importedFromFile: path.basename(fileName) };
    }
  }

  // 2. CSV Storyboard
  if (ext === '.csv') {
    const rows = parseCsvRows(raw);
    if (rows.length >= 2) {
      const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const dataRows = rows.slice(1);
      const hasPromptOrNarration = headers.some((h) =>
        ['narration', 'prompt', 'googleflowprompt', 'voiceover', 'beat', 'script'].includes(h)
      );

      if (hasPromptOrNarration) {
        const records = dataRows.map((cells, idx) => {
          const obj = {};
          headers.forEach((h, ci) => {
            obj[h] = cells[ci] ?? '';
          });
          return {
            partNumber: Number(obj.part || obj.partnumber || obj.scene || idx + 1) || idx + 1,
            act: obj.act || obj.section || obj.title || `Part ${idx + 1}`,
            narration: obj.narration || obj.voiceover || obj.script || obj.beat || '',
            googleFlowPrompt: obj.googleflowprompt || obj.prompt || obj.visualprompt || '',
            cameraShot: obj.camera || obj.camerashot || '',
            continuityBridge: obj.continuity || ''
          };
        });

        const finalChar = characterAnchor || `Main animated characters from ${baseTitle}`;
        const finalWorld = worldAnchor || `Cinematic animated world of ${baseTitle}`;
        const scenes = records.map((rec, i) =>
          buildSceneFromRecord(rec, i, records.length, {
            clipDurationSec: clipDur,
            style,
            aspectRatio,
            characterAnchor: finalChar,
            worldAnchor: finalWorld
          })
        );
        const totalDurationSec = scenes.length * clipDur;
        return {
          id: `sb-${Date.now()}`,
          title: baseTitle,
          sourceUrl: `file://${path.basename(fileName)}`,
          style,
          aspectRatio,
          targetDurationSec: totalDurationSec,
          clipDurationSec: clipDur,
          totalParts: scenes.length,
          totalDurationFormatted: formatSec(totalDurationSec),
          characterAnchor: finalChar,
          worldAnchor: finalWorld,
          storyText: scenes.map((s) => s.narration).join(' '),
          importedFromFile: path.basename(fileName),
          createdAt: new Date().toISOString(),
          scenes
        };
      }
    }
  }

  // 3. SRT / VTT Subtitles -> Sequential Storyline
  if (ext === '.srt' || ext === '.vtt') {
    const cues = parseSrtOrVttCues(raw);
    const storyFromCues = cues.join(' ').trim();
    if (!storyFromCues) throw new Error('Could not extract subtitle dialogue from file');
    const sb = await generateCohesiveStoryboard({
      title: baseTitle,
      storyText: storyFromCues,
      sourceUrl: `file://${path.basename(fileName)}`,
      targetDurationSec,
      clipDurationSec: clipDur,
      style,
      aspectRatio,
      characterAnchor,
      worldAnchor,
      geminiApiKey
    });
    return { ...sb, importedFromFile: path.basename(fileName) };
  }

  // 4. Structured .txt / .md Storyboard vs Plain Storyline
  const structured = tryParseStructuredTxt(raw);
  if (structured.isStructured) {
    const finalTitle = title.trim() || structured.title || baseTitle;
    const finalStyle = style || structured.style || '3D Pixar-style Cinematic Animation, expressive animated characters, rich stylized lighting, vibrant colors, smooth fluid motion';
    const finalAspect = aspectRatio || structured.aspectRatio || '16:9';
    const finalChar = characterAnchor || structured.characterAnchor || `Main animated characters from ${finalTitle}`;
    const finalWorld = worldAnchor || structured.worldAnchor || `Cinematic animated world of ${finalTitle}`;

    const scenes = structured.scenes.map((rec, i) =>
      buildSceneFromRecord(rec, i, structured.scenes.length, {
        clipDurationSec: clipDur,
        style: finalStyle,
        aspectRatio: finalAspect,
        characterAnchor: finalChar,
        worldAnchor: finalWorld
      })
    );
    const totalDurationSec = scenes.length * clipDur;
    return {
      id: `sb-${Date.now()}`,
      title: finalTitle,
      sourceUrl: `file://${path.basename(fileName)}`,
      style: finalStyle,
      aspectRatio: finalAspect,
      targetDurationSec: totalDurationSec,
      clipDurationSec: clipDur,
      totalParts: scenes.length,
      totalDurationFormatted: formatSec(totalDurationSec),
      characterAnchor: finalChar,
      worldAnchor: finalWorld,
      storyText: scenes.map((s) => s.narration).join(' '),
      importedFromFile: path.basename(fileName),
      createdAt: new Date().toISOString(),
      scenes
    };
  }

  // Plain storyline .txt / .md prose -> automatic multi-part animated storyboard
  const lines = raw.split(/\r?\n/);
  const firstHeading = lines[0]?.match(/^#\s+(.+)$/)?.[1]?.trim();
  const bodyText = firstHeading ? lines.slice(1).join('\n').trim() : raw;
  const finalTitle = title.trim() || structured.title || firstHeading || baseTitle;

  const sb = await generateCohesiveStoryboard({
    title: finalTitle,
    storyText: bodyText || raw,
    sourceUrl: `file://${path.basename(fileName)}`,
    targetDurationSec,
    clipDurationSec: clipDur,
    style,
    aspectRatio,
    characterAnchor,
    worldAnchor,
    geminiApiKey
  });
  return { ...sb, importedFromFile: path.basename(fileName) };
}
