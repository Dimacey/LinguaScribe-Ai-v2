export type StudioRecordMode =
  | 'translate'
  | 'lecture'
  | 'camera'
  | 'dialogue'
  | 'video';

export interface FlashcardItem {
  id: string;
  term: string;
  translation: string;
  example: string;
  sourceLang: string;
  targetLang: string;
  mastered: boolean;
  createdAt: string;
}

export interface TranslationRecord {
  id: string;
  mode: StudioRecordMode;
  sourceLang: string;
  targetLang: string;
  tone: string;
  sourceText: string;
  translatedText: string;
  summary?: string;
  favorite: boolean;
  createdAt: string;
}

export interface LinguaBackupPayload {
  version: 2;
  exportedAt: string;
  preferences: {
    defaultFromLang: string;
    defaultToLang: string;
    defaultTone: string;
  };
  history: TranslationRecord[];
  flashcards: FlashcardItem[];
}

export function validateAndParseBackup(rawJson: string): LinguaBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Файл не є коректним JSON-документом.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Некоректна структура резервної копії.');
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.history) || !Array.isArray(obj.flashcards)) {
    throw new Error(
      'У резервній копії відсутні обов’язкові розділи історії або карток.'
    );
  }

  const validHistory: TranslationRecord[] = obj.history
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `restored-${idx}-${Date.now()}`,
      mode: (item.mode === 'lecture' ||
      item.mode === 'camera' ||
      item.mode === 'dialogue' ||
      item.mode === 'video'
        ? item.mode
        : 'translate') as StudioRecordMode,
      sourceLang: typeof item.sourceLang === 'string' ? item.sourceLang : 'auto',
      targetLang: typeof item.targetLang === 'string' ? item.targetLang : 'uk',
      tone: typeof item.tone === 'string' ? item.tone : 'neutral',
      sourceText: typeof item.sourceText === 'string' ? item.sourceText : '',
      translatedText:
        typeof item.translatedText === 'string' ? item.translatedText : '',
      summary: typeof item.summary === 'string' ? item.summary : undefined,
      favorite: Boolean(item.favorite),
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
    }))
    .filter((r) => r.sourceText.trim().length > 0 || r.translatedText.trim().length > 0);

  const validFlashcards: FlashcardItem[] = obj.flashcards
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `card-${idx}-${Date.now()}`,
      term: typeof item.term === 'string' ? item.term : '',
      translation: typeof item.translation === 'string' ? item.translation : '',
      example: typeof item.example === 'string' ? item.example : '',
      sourceLang: typeof item.sourceLang === 'string' ? item.sourceLang : 'en',
      targetLang: typeof item.targetLang === 'string' ? item.targetLang : 'uk',
      mastered: Boolean(item.mastered),
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
    }))
    .filter((c) => c.term.trim().length > 0 && c.translation.trim().length > 0);

  const prefsObj =
    obj.preferences && typeof obj.preferences === 'object'
      ? (obj.preferences as Record<string, unknown>)
      : {};

  return {
    version: 2,
    exportedAt:
      typeof obj.exportedAt === 'string'
        ? obj.exportedAt
        : new Date().toISOString(),
    preferences: {
      defaultFromLang:
        typeof prefsObj.defaultFromLang === 'string'
          ? prefsObj.defaultFromLang
          : 'en',
      defaultToLang:
        typeof prefsObj.defaultToLang === 'string'
          ? prefsObj.defaultToLang
          : 'uk',
      defaultTone:
        typeof prefsObj.defaultTone === 'string'
          ? prefsObj.defaultTone
          : 'neutral',
    },
    history: validHistory,
    flashcards: validFlashcards,
  };
}

export interface DialogueTurnItem {
  id: string;
  speaker: 'A' | 'B';
  sourceLang: string;
  targetLang: string;
  original: string;
  translated: string;
  timestamp: string;
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function cardsToCsv(cards: FlashcardItem[]): string {
  const header = ['Term', 'Translation', 'Example', 'SourceLang', 'TargetLang', 'Mastered'];
  const rows = cards.map((card) =>
    [
      card.term,
      card.translation,
      card.example || '',
      card.sourceLang,
      card.targetLang,
      card.mastered ? 'Yes' : 'No',
    ]
      .map((cell) => escapeCsvCell(String(cell)))
      .join(',')
  );
  return `\uFEFF${[header.join(','), ...rows].join('\n')}`;
}

