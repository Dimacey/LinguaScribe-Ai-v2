export type TtsEngineMode = 'gemini' | 'browser';

export type GeminiTtsVoice = 'Kore' | 'Puck' | 'Charon' | 'Zephyr' | 'Fenrir';

export interface TtsVoiceOption {
  id: GeminiTtsVoice;
  label: string;
  description: string;
}

export const GEMINI_TTS_VOICES: readonly TtsVoiceOption[] = [
  {
    id: 'Kore',
    label: 'Kore — М’який',
    description: 'Теплий, розбірливий жіночий тембр для навчання й читання',
  },
  {
    id: 'Puck',
    label: 'Puck — Виразний',
    description: 'Живий, енергійний голос для діалогів і презентацій',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr — Нейтральний',
    description: 'Рівна дикторська інтонація без зайвого забарвлення',
  },
  {
    id: 'Charon',
    label: 'Charon — Глибокий',
    description: 'Спокійний низький чоловічий тембр для лекцій і конспектів',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir — Впевнений',
    description: 'Чіткий акцент і динамічна подача для коротких фраз',
  },
];

const VALID_VOICES = new Set<string>(GEMINI_TTS_VOICES.map((v) => v.id));

export interface TtsPreferences {
  preferredMode: TtsEngineMode;
  hasExplicitChoice: boolean;
  voice: GeminiTtsVoice;
  rate: number;
}

export const DEFAULT_TTS_PREFERENCES: TtsPreferences = {
  preferredMode: 'gemini',
  hasExplicitChoice: false,
  voice: 'Kore',
  rate: 0.95,
};

export function isValidGeminiVoice(value: unknown): value is GeminiTtsVoice {
  return typeof value === 'string' && VALID_VOICES.has(value);
}

export function sanitizeTtsPreferences(raw: unknown): TtsPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_TTS_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const preferredMode: TtsEngineMode =
    obj.preferredMode === 'browser' ? 'browser' : 'gemini';
  const hasExplicitChoice = Boolean(obj.hasExplicitChoice);
  const voice: GeminiTtsVoice = isValidGeminiVoice(obj.voice)
    ? obj.voice
    : DEFAULT_TTS_PREFERENCES.voice;

  const rawRate = typeof obj.rate === 'number' ? obj.rate : Number(obj.rate);
  const rate =
    Number.isFinite(rawRate) && rawRate >= 0.6 && rawRate <= 1.5
      ? Math.round(rawRate * 100) / 100
      : DEFAULT_TTS_PREFERENCES.rate;

  return {
    preferredMode,
    hasExplicitChoice,
    voice,
    rate,
  };
}

export interface EffectiveTtsResolution {
  engine: TtsEngineMode;
  canUseGemini: boolean;
  shouldSuggestGemini: boolean;
  reasonCode: 'gemini_active' | 'user_selected_browser' | 'no_gemini_key';
}

export function resolveEffectiveTtsMode(params: {
  preferredMode: TtsEngineMode;
  hasExplicitChoice: boolean;
  geminiAvailable: boolean;
}): EffectiveTtsResolution {
  if (!params.geminiAvailable) {
    return {
      engine: 'browser',
      canUseGemini: false,
      shouldSuggestGemini: false,
      reasonCode: 'no_gemini_key',
    };
  }

  if (params.hasExplicitChoice && params.preferredMode === 'browser') {
    return {
      engine: 'browser',
      canUseGemini: true,
      shouldSuggestGemini: false,
      reasonCode: 'user_selected_browser',
    };
  }

  return {
    engine: 'gemini',
    canUseGemini: true,
    shouldSuggestGemini: !params.hasExplicitChoice,
    reasonCode: 'gemini_active',
  };
}

export function chunkTextForTts(text: string, maxChars = 1200): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const words = segment.split(/\s+/);
    let part = '';
    for (const word of words) {
      if (word.length > maxChars) {
        if (part) {
          chunks.push(part);
          part = '';
        }
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const candidate = part ? `${part} ${word}` : word;
      if (candidate.length <= maxChars) {
        part = candidate;
      } else {
        if (part) chunks.push(part);
        part = word;
      }
    }
    if (part) chunks.push(part);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushOversized(sentence);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}
