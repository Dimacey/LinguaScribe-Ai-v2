import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkTextByLength,
  cleanTextForDisplay,
  createSummarySentences,
  escapeHtml,
  normalizeUkrainianErrorMessage,
} from './textProcessing';
import { cardsToCsv, validateAndParseBackup } from './backup';
import {
  offlineTranslate,
  offlineLecturePackage,
  offlineSmartGrowAnalyze,
} from './offlineLinguaEngine';

test('cleanTextForDisplay нормалізує переноси рядків і нерозривні пробіли', () => {
  assert.equal(cleanTextForDisplay('  Hello\r\nworld\u00A0!  '), 'Hello\nworld !');
});

test('escapeHtml повністю екранує небезпечні HTML-символи', () => {
  assert.equal(
    escapeHtml('<script>alert("x" & \'y\')</script>'),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
});

test('chunkTextByLength розбиває текст по межах речень', () => {
  const chunks = chunkTextByLength('First sentence. Second sentence. Third sentence.', 22);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0], 'First sentence.');
});

test('createSummarySentences бере перші 3 речення', () => {
  assert.equal(
    createSummarySentences('One. Two! Three? Four.', 3),
    'One. Two! Three?'
  );
  assert.equal(createSummarySentences('   '), 'Без резюме.');
});

test('normalizeUkrainianErrorMessage приховує сирий RPC JSON', () => {
  const msg = normalizeUkrainianErrorMessage('400 API_KEY_INVALID {"error": {}}');
  assert.ok(msg.includes('Ключ Gemini недійсний'));
  assert.ok(!msg.includes('{"error"'));
});

test('validateAndParseBackup відхиляє некоректний JSON і валідує правильний бекап', () => {
  assert.throws(() => validateAndParseBackup('{broken'), /JSON/);
  const valid = validateAndParseBackup(
    JSON.stringify({
      version: 2,
      exportedAt: '2026-11-26T10:00:00.000Z',
      preferences: { defaultFromLang: 'en', defaultToLang: 'uk', defaultTone: 'formal' },
      history: [
        {
          id: '1',
          mode: 'translate',
          sourceLang: 'en',
          targetLang: 'uk',
          tone: 'formal',
          sourceText: 'Hello',
          translatedText: 'Привіт',
          favorite: true,
          createdAt: '2026-11-26T10:00:00.000Z',
        },
        {
          id: '2',
          mode: 'video',
          sourceLang: 'en',
          targetLang: 'uk',
          tone: 'neutral',
          sourceText: 'Welcome to LinguaScribe AI.',
          translatedText: 'Ласкаво просимо до LinguaScribe AI.',
          favorite: false,
          createdAt: '2026-11-28T10:00:00.000Z',
        },
      ],
      flashcards: [
        {
          id: 'c1',
          term: 'neural',
          translation: 'нейронний',
          example: 'Neural network',
          sourceLang: 'en',
          targetLang: 'uk',
          mastered: false,
          createdAt: '2026-11-26T10:00:00.000Z',
        },
      ],
    })
  );
  assert.equal(valid.history.length, 2);
  assert.equal(valid.history[1]?.mode, 'video');
  assert.equal(valid.flashcards.length, 1);
  assert.equal(valid.preferences.defaultTone, 'formal');
});

test('cardsToCsv генерує коректний CSV із UTF-8 BOM та екрануванням лапок', () => {
  const csv = cardsToCsv([
    {
      id: '1',
      term: 'word "quoted"',
      translation: 'слово',
      example: 'A, B',
      sourceLang: 'en',
      targetLang: 'uk',
      mastered: true,
      createdAt: '2026-11-26T10:00:00.000Z',
    },
  ]);
  assert.ok(csv.startsWith('\uFEFFTerm,Translation,Example'));
  assert.ok(csv.includes('"word ""quoted"""'));
  assert.ok(csv.includes('"Yes"'));
});

test('офлайн-рушій генерує переклад, картки слів і аналіз SmartGrow українською', () => {
  const tr = offlineTranslate('Hello world', 'en', 'uk', 'neutral');
  assert.ok(tr.toLowerCase().includes('привіт'));

  const lecture = offlineLecturePackage({
    transcriptHint: 'Neural network and artificial intelligence are important.',
    sourceLang: 'en',
    targetLang: 'uk',
  });
  assert.ok(lecture.summary.length > 0);
  assert.ok(lecture.flashcards.length > 0);

  const sg = offlineSmartGrowAnalyze('Поясни терміни', 'Neural network', 'uk');
  assert.ok(sg.includes('Ключові слова'));
});

