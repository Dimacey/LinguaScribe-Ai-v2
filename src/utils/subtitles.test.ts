import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoVideoCues,
  findActiveCueIndex,
  formatSrtTimestamp,
  formatVttTimestamp,
  generateSrt,
  generateWebVtt,
  normalizeSubtitleCues,
} from './subtitles';

test('форматує таймкоди WebVTT та SRT коректно і затискає від’ємні значення', () => {
  assert.equal(formatVttTimestamp(0), '00:00:00.000');
  assert.equal(formatVttTimestamp(65_432), '00:01:05.432');
  assert.equal(formatVttTimestamp(-150), '00:00:00.000');

  assert.equal(formatSrtTimestamp(65_432), '00:01:05,432');
  assert.equal(formatSrtTimestamp(3_661_007), '01:01:01,007');
});

test('normalizeSubtitleCues сортує сегменти і виправляє некоректний endMs', () => {
  const normalized = normalizeSubtitleCues([
    { startMs: 3000, endMs: 2500, text: 'Другий рядок', translatedText: 'Second line' },
    { startMs: 0, endMs: 1800, text: 'Перший рядок', translatedText: 'First line' },
    { startMs: 5000, endMs: 6000, text: '   ', translatedText: '' },
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].text, 'Перший рядок');
  assert.equal(normalized[1].startMs, 3000);
  assert.ok(normalized[1].endMs > normalized[1].startMs);
});

test('генерує валідні WebVTT та SRT у двомовному й одномовному режимах', () => {
  const cues = normalizeSubtitleCues([
    {
      startMs: 500,
      endMs: 2400,
      text: 'Hello everyone',
      translatedText: 'Усім привіт',
    },
  ]);

  const vttBilingual = generateWebVtt(cues, 'bilingual');
  assert.match(vttBilingual, /^WEBVTT/);
  assert.match(vttBilingual, /00:00:00\.500 --> 00:00:02\.400/);
  assert.match(vttBilingual, /Hello everyone\nУсім привіт/);

  const srtTranslated = generateSrt(cues, 'translated');
  assert.match(srtTranslated, /^1\n00:00:00,500 --> 00:00:02,400\nУсім привіт/);
});

test('findActiveCueIndex знаходить активний рядок за часом відтворення', () => {
  const cues = buildDemoVideoCues('en', 'uk');
  assert.equal(findActiveCueIndex(cues, 500), 0);
  assert.equal(findActiveCueIndex(cues, 1500), 1);
  assert.equal(findActiveCueIndex(cues, 2600), 2);
  assert.equal(findActiveCueIndex(cues, 9500), -1);
});
