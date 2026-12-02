import { offlineTranslate } from './offlineLinguaEngine';

export type SubtitleDisplayMode = 'bilingual' | 'translated' | 'source';

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  translatedText: string;
}

export interface RawSubtitleSegment {
  startMs?: unknown;
  endMs?: unknown;
  text?: unknown;
  translatedText?: unknown;
}

function padTwo(num: number): string {
  return String(Math.max(0, Math.floor(num))).padStart(2, '0');
}

function padThree(num: number): string {
  return String(Math.max(0, Math.floor(num))).padStart(3, '0');
}

function decomposeMs(rawMs: number): {
  hours: number;
  minutes: number;
  seconds: number;
  millis: number;
} {
  const safe = Number.isFinite(rawMs) && rawMs > 0 ? Math.round(rawMs) : 0;
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  const millis = safe % 1000;
  return { hours, minutes, seconds, millis };
}

export function formatVttTimestamp(ms: number): string {
  const { hours, minutes, seconds, millis } = decomposeMs(ms);
  return `${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)}.${padThree(millis)}`;
}

export function formatSrtTimestamp(ms: number): string {
  const { hours, minutes, seconds, millis } = decomposeMs(ms);
  return `${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)},${padThree(millis)}`;
}

export function normalizeSubtitleCues(
  segments: RawSubtitleSegment[]
): SubtitleCue[] {
  const cleaned = segments
    .map((seg, idx) => {
      const start =
        typeof seg.startMs === 'number' && Number.isFinite(seg.startMs)
          ? Math.max(0, Math.round(seg.startMs))
          : idx * 2500;
      const rawEnd =
        typeof seg.endMs === 'number' && Number.isFinite(seg.endMs)
          ? Math.max(0, Math.round(seg.endMs))
          : start + 2400;
      const end = rawEnd > start ? rawEnd : start + 1500;
      const text = typeof seg.text === 'string' ? seg.text.trim() : '';
      const translatedText =
        typeof seg.translatedText === 'string'
          ? seg.translatedText.trim()
          : '';
      return {
        id: `cue-${idx + 1}-${start}`,
        startMs: start,
        endMs: end,
        text,
        translatedText,
      };
    })
    .filter((cue) => cue.text.length > 0 || cue.translatedText.length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  return cleaned.map((cue, idx) => {
    const prev = idx > 0 ? cleaned[idx - 1] : null;
    const startMs =
      prev && cue.startMs < prev.startMs ? prev.startMs : cue.startMs;
    const endMs = cue.endMs > startMs ? cue.endMs : startMs + 1200;
    return {
      ...cue,
      startMs,
      endMs,
    };
  });
}

function formatCuePayload(
  cue: SubtitleCue,
  mode: SubtitleDisplayMode
): string {
  const source = cue.text.trim();
  const translated = cue.translatedText.trim();

  if (mode === 'source') {
    return source || translated;
  }
  if (mode === 'translated') {
    return translated || source;
  }
  if (source && translated && source !== translated) {
    return `${source}\n${translated}`;
  }
  return translated || source;
}

export function generateWebVtt(
  cues: SubtitleCue[],
  mode: SubtitleDisplayMode = 'bilingual'
): string {
  const blocks = cues
    .map((cue) => {
      const text = formatCuePayload(cue, mode);
      if (!text) return '';
      return `${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${text}`;
    })
    .filter(Boolean);

  return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}

export function generateSrt(
  cues: SubtitleCue[],
  mode: SubtitleDisplayMode = 'bilingual'
): string {
  const blocks = cues
    .map((cue, index) => {
      const text = formatCuePayload(cue, mode);
      if (!text) return '';
      return `${index + 1}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${text}`;
    })
    .filter(Boolean);

  return `${blocks.join('\n\n')}\n`;
}

export function findActiveCueIndex(
  cues: SubtitleCue[],
  currentTimeMs: number
): number {
  if (!Number.isFinite(currentTimeMs) || currentTimeMs < 0) {
    return -1;
  }
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (currentTimeMs >= cue.startMs && currentTimeMs <= cue.endMs) {
      return i;
    }
  }
  return -1;
}

export function buildDemoVideoCues(
  sourceLang = 'en',
  targetLang = 'uk'
): SubtitleCue[] {
  const effectiveSource = sourceLang === 'auto' ? 'en' : sourceLang;
  const rawLines =
    effectiveSource === 'uk'
      ? [
          {
            startMs: 0,
            endMs: 1000,
            text: 'Вітаємо у відеостудії LinguaScribe AI.',
            uk: 'Вітаємо у відеостудії LinguaScribe AI.',
            en: 'Welcome to LinguaScribe AI Video Studio.',
          },
          {
            startMs: 1000,
            endMs: 2000,
            text: 'Штучний інтелект створює субтитри й таймкоди за секунди.',
            uk: 'Штучний інтелект створює субтитри й таймкоди за секунди.',
            en: 'AI generates accurate subtitles and timecodes in seconds.',
          },
          {
            startMs: 2000,
            endMs: 3100,
            text: 'Завантажуйте файли .VTT та .SRT в один клік.',
            uk: 'Завантажуйте файли .VTT та .SRT в один клік.',
            en: 'Download .VTT and .SRT files in one click.',
          },
        ]
      : [
          {
            startMs: 0,
            endMs: 1000,
            text: 'Welcome to LinguaScribe AI video subtitles.',
            uk: 'Вітаємо у модулі відеосубтитрів LinguaScribe AI.',
            en: 'Welcome to LinguaScribe AI video subtitles.',
          },
          {
            startMs: 1000,
            endMs: 2000,
            text: 'Automatic speech transcription with clickable timecodes.',
            uk: 'Автоматична транскрибація мовлення з клікабельними таймкодами.',
            en: 'Automatic speech transcription with clickable timecodes.',
          },
          {
            startMs: 2000,
            endMs: 3100,
            text: 'Export bilingual .VTT or .SRT files in one click.',
            uk: 'Експортуйте двомовні файли .VTT або .SRT в один клік.',
            en: 'Export bilingual .VTT or .SRT files in one click.',
          },
        ];

  return rawLines.map((item, idx) => {
    const translated =
      effectiveSource === targetLang
        ? item.text
        : targetLang === 'uk'
          ? item.uk
          : targetLang === 'en'
            ? item.en
            : offlineTranslate(item.text, effectiveSource, targetLang);
    return {
      id: `demo-cue-${idx + 1}`,
      startMs: item.startMs,
      endMs: item.endMs,
      text: item.text,
      translatedText: translated,
    };
  });
}
