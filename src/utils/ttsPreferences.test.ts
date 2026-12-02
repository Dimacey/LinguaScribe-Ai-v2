import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkTextForTts,
  DEFAULT_TTS_PREFERENCES,
  isValidGeminiVoice,
  resolveEffectiveTtsMode,
  sanitizeTtsPreferences,
} from './ttsPreferences';

test('sanitizeTtsPreferences повертає коректні значення за замовчуванням і фільтрує невалідні дані', () => {
  assert.deepEqual(sanitizeTtsPreferences(null), DEFAULT_TTS_PREFERENCES);
  assert.deepEqual(
    sanitizeTtsPreferences({
      preferredMode: 'browser',
      hasExplicitChoice: true,
      voice: 'Puck',
      rate: 1.2,
    }),
    {
      preferredMode: 'browser',
      hasExplicitChoice: true,
      voice: 'Puck',
      rate: 1.2,
    }
  );

  const fallback = sanitizeTtsPreferences({
    preferredMode: 'unknown',
    voice: 'InvalidVoice',
    rate: 99,
  });
  assert.equal(fallback.preferredMode, 'gemini');
  assert.equal(fallback.voice, 'Kore');
  assert.equal(fallback.rate, 0.95);
});

test('isValidGeminiVoice дозволяє лише підтримувані голоси Gemini', () => {
  assert.equal(isValidGeminiVoice('Kore'), true);
  assert.equal(isValidGeminiVoice('Charon'), true);
  assert.equal(isValidGeminiVoice('BadVoice'), false);
});

test('resolveEffectiveTtsMode вмикає браузер для гостей без ключа та поважає свідомий вибір користувача', () => {
  const guest = resolveEffectiveTtsMode({
    preferredMode: 'gemini',
    hasExplicitChoice: false,
    geminiAvailable: false,
  });
  assert.equal(guest.engine, 'browser');
  assert.equal(guest.canUseGemini, false);
  assert.equal(guest.reasonCode, 'no_gemini_key');

  const devDefault = resolveEffectiveTtsMode({
    preferredMode: 'gemini',
    hasExplicitChoice: false,
    geminiAvailable: true,
  });
  assert.equal(devDefault.engine, 'gemini');
  assert.equal(devDefault.shouldSuggestGemini, true);
  assert.equal(devDefault.reasonCode, 'gemini_active');

  const consciousBrowser = resolveEffectiveTtsMode({
    preferredMode: 'browser',
    hasExplicitChoice: true,
    geminiAvailable: true,
  });
  assert.equal(consciousBrowser.engine, 'browser');
  assert.equal(consciousBrowser.canUseGemini, true);
  assert.equal(consciousBrowser.reasonCode, 'user_selected_browser');
});

test('chunkTextForTts розбиває довгий текст по межах речень без втрати слів', () => {
  const text =
    'Перше речення про нейронний голос. Друге речення додає деталі! Третє речення завершує думку.';
  const chunks = chunkTextForTts(text, 40);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join(' '), text);
});
