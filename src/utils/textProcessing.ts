export function cleanTextForDisplay(text: string): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .trim();
}

export function chunkTextByLength(text: string, maxLength = 200): string[] {
  const chunks: string[] = [];
  let currentIndex = 0;

  while (currentIndex < text.length) {
    let chunkEnd = Math.min(currentIndex + maxLength, text.length);
    const currentChunk = text.substring(currentIndex, chunkEnd);

    if (chunkEnd < text.length) {
      const lastPeriod = currentChunk.lastIndexOf('.');
      const lastExclamation = currentChunk.lastIndexOf('!');
      const lastQuestion = currentChunk.lastIndexOf('?');
      const lastSpace = currentChunk.lastIndexOf(' ');

      let bestSplitPoint = -1;
      if (lastPeriod !== -1) bestSplitPoint = Math.max(bestSplitPoint, lastPeriod);
      if (lastExclamation !== -1) {
        bestSplitPoint = Math.max(bestSplitPoint, lastExclamation);
      }
      if (lastQuestion !== -1) {
        bestSplitPoint = Math.max(bestSplitPoint, lastQuestion);
      }

      if (bestSplitPoint !== -1) {
        chunkEnd = currentIndex + bestSplitPoint + 1;
      } else if (lastSpace !== -1 && currentChunk.length > maxLength * 0.8) {
        chunkEnd = currentIndex + lastSpace;
      } else {
        chunkEnd = Math.min(currentIndex + maxLength, text.length);
      }
      chunkEnd = Math.min(chunkEnd, currentIndex + maxLength);
    }

    chunks.push(text.substring(currentIndex, chunkEnd).trim());
    currentIndex = chunkEnd;
  }

  return chunks.filter((chunk) => chunk.length > 0);
}

export function createSummarySentences(text: string, maxSentences = 3): string {
  if (!text || !text.trim()) {
    return 'Без резюме.';
  }
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (sentences.length === 0) {
    return 'Без резюме.';
  }
  const picked = sentences.slice(0, maxSentences);
  return picked
    .map((s) => (/[.!?]$/.test(s) ? s : `${s}.`))
    .join(' ');
}

export function normalizeUkrainianErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('400')
  ) {
    return 'Ключ Gemini недійсний або має помилковий формат. Перевірте його у Google AI Studio.';
  }

  if (lower.includes('permission_denied') || lower.includes('403')) {
    return 'Доступ відхилено (403). Перевірте права та обмеження вашого ключа Gemini.';
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('429')
  ) {
    return 'Вичерпано ліміт запитів Gemini (429). Задіяно резервний режим без затримок.';
  }

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'Перевищено час очікування моделі (20 с). Застосовано локальну резервну обробку.';
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return 'Вказану модель Gemini не знайдено (404). Перевірте конфігурацію моделі.';
  }

  return 'Тимчасова помилка з’єднання із сервісом ШІ. Перевірте мережу або повторіть спробу.';
}

export const MAX_TEXT_CHARS = 15_000;

export function escapeHtml(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

