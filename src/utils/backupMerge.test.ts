import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBackupPayloads } from './backupMerge';
import type { LinguaBackupPayload } from './backup';

const baseCurrent = {
  preferences: {
    defaultFromLang: 'en',
    defaultToLang: 'uk',
    defaultTone: 'neutral',
  },
  history: [
    {
      id: 'rec-1',
      mode: 'translate' as const,
      sourceLang: 'en',
      targetLang: 'uk',
      tone: 'neutral',
      sourceText: 'Hello',
      translatedText: 'Привіт',
      favorite: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ],
  flashcards: [
    {
      id: 'card-1',
      term: 'Resilience',
      translation: 'Стійкість',
      example: 'Digital resilience',
      sourceLang: 'en',
      targetLang: 'uk',
      mastered: false,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ],
};

const incomingBackup: LinguaBackupPayload = {
  version: 2,
  exportedAt: '2026-12-02T10:00:00.000Z',
  preferences: {
    defaultFromLang: 'de',
    defaultToLang: 'uk',
    defaultTone: 'formal',
  },
  history: [
    {
      id: 'rec-1',
      mode: 'translate',
      sourceLang: 'en',
      targetLang: 'uk',
      tone: 'neutral',
      sourceText: 'Hello',
      translatedText: 'Привіт',
      favorite: false,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'rec-2',
      mode: 'video',
      sourceLang: 'de',
      targetLang: 'uk',
      tone: 'formal',
      sourceText: 'Guten Tag',
      translatedText: 'Добрий день',
      favorite: true,
      createdAt: '2026-12-02T09:00:00.000Z',
    },
  ],
  flashcards: [
    {
      id: 'card-dup',
      term: 'resilience',
      translation: 'Стійкість (дубль)',
      example: '',
      sourceLang: 'en',
      targetLang: 'uk',
      mastered: true,
      createdAt: '2026-12-02T09:00:00.000Z',
    },
    {
      id: 'card-2',
      term: 'Clarity',
      translation: 'Чіткість',
      example: 'Speak with clarity.',
      sourceLang: 'en',
      targetLang: 'uk',
      mastered: false,
      createdAt: '2026-12-02T09:00:00.000Z',
    },
  ],
};

test('mergeBackupPayloads об’єднує історію й картки без дублікатів', () => {
  const merged = mergeBackupPayloads(baseCurrent, incomingBackup, 'merge');
  assert.equal(merged.history.length, 2);
  assert.equal(merged.history[0].favorite, true);
  assert.equal(merged.flashcards.length, 2);
  assert.equal(merged.flashcards[1].term, 'Clarity');
  assert.equal(merged.preferences.defaultFromLang, 'de');
});

test('mergeBackupPayloads у режимі replace повністю замінює записи й картки', () => {
  const replaced = mergeBackupPayloads(baseCurrent, incomingBackup, 'replace');
  assert.equal(replaced.history.length, 2);
  assert.equal(replaced.history[0].favorite, false);
  assert.equal(replaced.flashcards.length, 2);
  assert.equal(replaced.flashcards[0].id, 'card-dup');
});
