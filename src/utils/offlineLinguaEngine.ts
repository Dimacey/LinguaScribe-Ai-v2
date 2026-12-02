import { createSummarySentences } from './textProcessing';
import type { FlashcardItem } from './backup';

const EN_UK_PHRASES: Record<string, string> = {
  'hello': 'привіт',
  'hello world': 'привіт, світе',
  'good morning': 'доброго ранку',
  'good evening': 'доброго вечора',
  'thank you': 'дякую',
  'thank you very much': 'дуже дякую',
  'how are you': 'як справи',
  'artificial intelligence': 'штучний інтелект',
  'machine learning': 'машинне навчання',
  'language model': 'мовна модель',
  'neural network': 'нейронна мережа',
  'speech recognition': 'розпізнавання мовлення',
  'translation': 'переклад',
  'lecture': 'лекція',
  'summary': 'резюме',
  'camera': 'камера',
  'welcome to linguascribe': 'ласкаво просимо до LinguaScribe',
  'welcome to linguascribe ai': 'ласкаво просимо до LinguaScribe AI',
  'today we will discuss neural networks and practical language tools':
    'сьогодні ми обговоримо нейронні мережі та практичні мовні інструменти',
};

const UK_EN_PHRASES: Record<string, string> = Object.fromEntries(
  Object.entries(EN_UK_PHRASES).map(([en, uk]) => [uk.toLowerCase(), en])
);

const EN_UK_WORDS: Record<string, string> = {
  the: '',
  a: '',
  an: '',
  and: 'і',
  or: 'або',
  in: 'у',
  on: 'на',
  to: 'до',
  of: 'з',
  for: 'для',
  with: 'із',
  is: 'є',
  are: 'є',
  we: 'ми',
  you: 'ви',
  they: 'вони',
  today: 'сьогодні',
  will: 'будемо',
  discuss: 'обговорювати',
  modern: 'сучасний',
  technology: 'технологія',
  text: 'текст',
  voice: 'голос',
  audio: 'аудіо',
  image: 'зображення',
  study: 'навчання',
  learn: 'вивчати',
  language: 'мова',
  important: 'важливий',
  concept: 'концепція',
  context: 'контекст',
  student: 'студент',
  students: 'студенти',
  notes: 'нотатки',
  quick: 'швидкий',
  clear: 'чіткий',
  please: 'будь ласка',
  help: 'допомога',
  helps: 'допомагає',
  work: 'робота',
  world: 'світ',
  hello: 'привіт',
  good: 'добрий',
  morning: 'ранок',
  evening: 'вечір',
  neural: 'нейронні',
  networks: 'мережі',
  practical: 'практичні',
  tools: 'інструменти',
  spaced: 'інтервальне',
  repetition: 'повторення',
  flashcards: 'картки',
  improve: 'покращують',
  memory: 'пам’ять',
  retention: 'запам’ятовування',
  very: 'дуже',
  much: 'вдячні',
  thank: 'дякуємо',
  nice: 'приємно',
  meet: 'познайомитися',
  artificial: 'штучний',
  intelligence: 'інтелект',
  translate: 'перекладати',
  printed: 'друковані',
  documents: 'документи',
  seconds: 'секунди',
};

const UK_EN_WORDS: Record<string, string> = Object.fromEntries(
  Object.entries(EN_UK_WORDS)
    .filter(([, uk]) => uk.length > 0)
    .map(([en, uk]) => [uk, en])
);

function preserveSentenceCase(source: string, translated: string): string {
  if (!translated) return translated;
  if (source[0] && source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return translated[0].toUpperCase() + translated.slice(1);
  }
  return translated;
}

export function offlineTranslate(
  text: string,
  fromLang: string,
  toLang: string,
  tone = 'neutral'
): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (fromLang === toLang && fromLang !== 'auto') {
    return trimmed;
  }

  const normalized = trimmed.toLowerCase().replace(/[.!?]+$/g, '');
  const detectedUk = /[а-яіїєґ]/i.test(trimmed);
  const effectiveFrom =
    fromLang === 'auto' ? (detectedUk ? 'uk' : 'en') : fromLang;

  let result = '';

  if (effectiveFrom === 'en' && toLang === 'uk') {
    if (EN_UK_PHRASES[normalized]) {
      result = preserveSentenceCase(trimmed, EN_UK_PHRASES[normalized]);
    } else {
      const words = trimmed.split(/\s+/);
      const mapped = words
        .map((token) => {
          const clean = token.toLowerCase().replace(/[^a-z'-]/g, '');
          const punct = token.match(/[.,!?;:]+$/)?.[0] ?? '';
          if (EN_UK_WORDS[clean] !== undefined) {
            return EN_UK_WORDS[clean] ? `${EN_UK_WORDS[clean]}${punct}` : '';
          }
          return token;
        })
        .filter(Boolean);
      result = mapped.join(' ');
    }
  } else if (effectiveFrom === 'uk' && toLang === 'en') {
    if (UK_EN_PHRASES[normalized]) {
      result = preserveSentenceCase(trimmed, UK_EN_PHRASES[normalized]);
    } else {
      const words = trimmed.split(/\s+/);
      const mapped = words
        .map((token) => {
          const clean = token.toLowerCase().replace(/[^а-яіїєґ'-]/g, '');
          const punct = token.match(/[.,!?;:]+$/)?.[0] ?? '';
          if (UK_EN_WORDS[clean]) {
            return `${UK_EN_WORDS[clean]}${punct}`;
          }
          return token;
        })
        .filter(Boolean);
      result = mapped.join(' ');
    }
  }

  if (!result) {
    result = trimmed;
  }

  const toneSuffix =
    tone === 'formal'
      ? ' (офіційний стиль)'
      : tone === 'casual'
        ? ' (розмовний стиль)'
        : tone === 'academic'
          ? ' (академічний стиль)'
          : '';

  return `${result}${toneSuffix} [Локальний офлайн-переклад — для нейромережевої якості підключіть ключ Gemini]`;
}

const FLASHCARD_STOPWORDS = new Set([
  'will',
  'this',
  'that',
  'from',
  'with',
  'very',
  'much',
  'have',
  'been',
  'they',
  'your',
  'today',
  'there',
  'their',
]);

export function extractOfflineFlashcards(
  sourceText: string,
  translatedText: string,
  sourceLang: string,
  targetLang: string
): Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>[] {
  const words = sourceText
    .replace(/[^\p{L}\s-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 5 && !FLASHCARD_STOPWORDS.has(w.toLowerCase()));

  const unique = Array.from(new Set(words.map((w) => w.toLowerCase()))).slice(0, 4);
  if (unique.length === 0) {
    return [];
  }

  return unique.map((word) => {
    const guessedTranslation =
      sourceLang === 'en' && targetLang === 'uk' && EN_UK_WORDS[word]
        ? EN_UK_WORDS[word]
        : sourceLang === 'uk' && targetLang === 'en' && UK_EN_WORDS[word]
          ? UK_EN_WORDS[word]
          : `Термін з контексту (${translatedText.slice(0, 36).trim()}…)`;

    return {
      term: word,
      translation: guessedTranslation,
      example: sourceText.slice(0, 110).trim(),
      sourceLang,
      targetLang,
    };
  });
}

export function offlineSmartGrowAnalyze(
  userPrompt: string,
  contextText: string,
  targetLanguage: string
): string {
  const words = contextText
    .replace(/[^\p{L}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const topWords = Array.from(new Set(words)).slice(0, 4);
  const keywordsLine =
    topWords.length > 0 ? topWords.join(', ') : 'ключові слова не виділено';

  return [
    'Мовний розбір (Локальний режим)',
    '',
    '1. Ключові слова в контексті (Лексика):',
    `У наведеному фрагменті для мови (${targetLanguage}) головне змістове навантаження несуть слова: ${keywordsLine}.`,
    'Практична порада: Звертайте увагу на сполучуваність цих слів у реченні — саме дієслівно-іменникові зв’язки визначають точність перекладу.',
    '',
    '2. Живе звучання та граматика (Стиль):',
    'Фраза побудована прямо без прихованих ідіом, тому збереження природного порядку слів і відповідного часу дієслова достатньо для точного передання думки.',
    'Мовне обґрунтування: Для розгорнутого аналізу синонімів і відтінків значення підключіть власний ключ Gemini (BYOK) у шапці.',
    '',
    '3. Відповідь за вашим уточненням (Порада):',
    `Ваш запит «${userPrompt.slice(0, 80)}» опрацьовано локально — у межах наведеного речення тримайте фокус на точності термінів і природності пауз.`,
  ].join('\n');
}

export function offlineLecturePackage(params: {
  transcriptHint?: string;
  sourceLang: string;
  targetLang: string;
}) {
  const baseText =
    params.transcriptHint?.trim() ||
    'Today we will discuss neural networks and practical language tools for students. Clear notes and spaced repetition flashcards improve memory retention.';
  const translated = offlineTranslate(baseText, params.sourceLang, params.targetLang);
  const summary = createSummarySentences(translated, 3);
  const flashcards = extractOfflineFlashcards(
    baseText,
    translated,
    params.sourceLang === 'auto' ? 'en' : params.sourceLang,
    params.targetLang
  );

  return {
    transcript: baseText,
    translatedText: translated,
    summary,
    flashcards,
    provider: 'offline' as const,
  };
}
