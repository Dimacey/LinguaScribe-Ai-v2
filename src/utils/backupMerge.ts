import type {
  FlashcardItem,
  LinguaBackupPayload,
  TranslationRecord,
} from './backup';

export function mergeBackupPayloads(
  current: Pick<LinguaBackupPayload, 'preferences' | 'history' | 'flashcards'>,
  incoming: LinguaBackupPayload,
  mode: 'merge' | 'replace'
): {
  preferences: LinguaBackupPayload['preferences'];
  history: TranslationRecord[];
  flashcards: FlashcardItem[];
} {
  if (mode === 'replace') {
    return {
      preferences: { ...incoming.preferences },
      history: [...incoming.history],
      flashcards: [...incoming.flashcards],
    };
  }

  const existingRecordIds = new Set(current.history.map((r) => r.id));
  const mergedHistory = [
    ...current.history,
    ...incoming.history.filter((r) => !existingRecordIds.has(r.id)),
  ].slice(0, 200);

  const existingCardTerms = new Set(
    current.flashcards.map((c) => c.term.trim().toLowerCase())
  );
  const mergedCards = [
    ...current.flashcards,
    ...incoming.flashcards.filter(
      (c) => !existingCardTerms.has(c.term.trim().toLowerCase())
    ),
  ].slice(0, 400);

  return {
    preferences: { ...incoming.preferences },
    history: mergedHistory,
    flashcards: mergedCards,
  };
}
