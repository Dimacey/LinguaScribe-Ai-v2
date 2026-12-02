import { authFetch } from './authFetch';
import type { FlashcardItem } from '../utils/backup';
import type { SubtitleCue } from '../utils/subtitles';
import type { SmartGrowStructuredResponse } from '../utils/smartGrowFormat';

export interface AiPolicyInfo {
  mode: 'byok' | 'developer' | 'dev-server' | 'offline-guest';
  policyCode?:
    | 'byok'
    | 'developer_token'
    | 'ai_studio_dev_bypass'
    | 'guest_strict_blocked';
  devAutoUnlock?: boolean;
  guestStrictMode?: boolean;
  geminiEnabled: boolean;
  reason: string;
}

export interface HealthStatus {
  status: string;
  guestStrictMode: boolean;
  devAutoUnlock: boolean;
}

type ProviderListener = (provider: string) => void;
const providerListeners = new Set<ProviderListener>();

export function subscribeAiProvider(listener: ProviderListener): () => void {
  providerListeners.add(listener);
  return () => {
    providerListeners.delete(listener);
  };
}

function notifyAiProvider(provider?: string): void {
  if (!provider) return;
  for (const listener of providerListeners) {
    listener(provider);
  }
}

export interface LectureResult {
  transcript: string;
  translatedText: string;
  summary: string;
  flashcards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>;
  provider: string;
}

export interface OcrResult {
  text: string;
  translatedText: string;
  provider: string;
}

export interface VideoSubtitlesResult {
  detectedLanguage: string;
  cues: SubtitleCue[];
  provider: string;
}

export async function fetchHealthStatus(): Promise<HealthStatus> {
  const res = await fetch('/api/health');
  return (await res.json()) as HealthStatus;
}

export async function fetchAiPolicy(): Promise<AiPolicyInfo> {
  const res = await authFetch('/api/ai/policy');
  return (await res.json()) as AiPolicyInfo;
}

export async function pingGeminiKey(
  apiKey: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const res = await fetch('/api/ai/ping-key', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-gemini-api-key': apiKey.trim(),
    },
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  return (await res.json()) as {
    ok: boolean;
    message?: string;
    error?: string;
  };
}

export async function translateWithStudio(params: {
  text: string;
  fromLang: string;
  toLang: string;
  tone?: string;
}): Promise<{ translatedText: string; provider?: string }> {
  const res = await authFetch('/api/ai/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    translatedText?: string;
    provider?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Помилка перекладу.');
  }
  notifyAiProvider(data.provider);
  return {
    translatedText: data.translatedText || '',
    provider: data.provider,
  };
}

export async function translateWithStream(params: {
  text: string;
  fromLang: string;
  toLang: string;
  tone?: string;
  onDelta: (accumulatedText: string) => void;
}): Promise<{ translatedText: string; provider?: string }> {
  const res = await authFetch('/api/ai/translate/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: params.text,
      fromLang: params.fromLang,
      toLang: params.toLang,
      tone: params.tone,
    }),
  });

  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Помилка потокового перекладу.');
  }

  if (!res.body) {
    const fallback = await translateWithStudio(params);
    params.onDelta(fallback.translatedText);
    return fallback;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let provider = 'gemini';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const lines = rawEvent.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonPart = line.slice(5).trim();
        if (!jsonPart) continue;
        try {
          const parsed = JSON.parse(jsonPart) as {
            delta?: string;
            done?: boolean;
            provider?: string;
          };
          if (parsed.delta) {
            accumulated += parsed.delta;
            params.onDelta(accumulated);
          }
          if (parsed.provider) {
            provider = parsed.provider;
          }
        } catch {
          // Ігноруємо пошкоджений фрагмент події
        }
      }
    }
  }

  notifyAiProvider(provider);
  return {
    translatedText: accumulated.trim(),
    provider,
  };
}

export async function analyzeWithSmartGrow(params: {
  userPrompt: string;
  recognizedTextContext: string;
  targetLanguage: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{
  response: string;
  structured?: SmartGrowStructuredResponse;
  provider?: string;
}> {
  const res = await authFetch('/api/ai/smartgrow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    response?: string;
    structured?: SmartGrowStructuredResponse;
    error?: string;
    provider?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Помилка запиту до асистента.');
  }
  notifyAiProvider(data.provider);
  return {
    response: data.response || 'Відповідь відсутня.',
    structured: data.structured,
    provider: data.provider,
  };
}

export async function recognizeAndTranslateImage(params: {
  imageBase64: string;
  mimeType?: string;
  sourceLang: string;
  targetLang: string;
}): Promise<OcrResult> {
  const res = await authFetch('/api/ai/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as OcrResult;
  notifyAiProvider(data.provider);
  return data;
}

export async function processLectureAudio(params: {
  audioBlob?: Blob;
  transcriptHint?: string;
  sourceLang: string;
  targetLang: string;
}): Promise<LectureResult> {
  if (params.audioBlob) {
    const mimeType = params.audioBlob.type.split(';')[0] || 'audio/webm';
    const res = await authFetch('/api/ai/lecture/upload', {
      method: 'POST',
      headers: {
        'Content-Type': mimeType,
        'x-source-lang': params.sourceLang,
        'x-target-lang': params.targetLang,
      },
      body: params.audioBlob,
    });
    const data = (await res.json()) as LectureResult & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Помилка завантаження аудіолекції.');
    }
    notifyAiProvider(data.provider);
    return data;
  }

  const res = await authFetch('/api/ai/lecture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcriptHint: params.transcriptHint,
      sourceLang: params.sourceLang,
      targetLang: params.targetLang,
    }),
  });
  const data = (await res.json()) as LectureResult;
  notifyAiProvider(data.provider);
  return data;
}

export async function transcribeVoiceAudio(
  audioBlob: Blob,
  sourceLang: string
): Promise<{ transcript: string; message?: string; provider?: string }> {
  const mimeType = audioBlob.type.split(';')[0] || 'audio/webm';
  const res = await authFetch('/api/ai/transcribe-voice', {
    method: 'POST',
    headers: {
      'Content-Type': mimeType,
      'x-source-lang': sourceLang,
    },
    body: audioBlob,
  });
  const data = (await res.json()) as {
    transcript: string;
    message?: string;
    provider?: string;
  };
  notifyAiProvider(data.provider);
  return data;
}

export async function generateVideoSubtitles(params: {
  blob: Blob;
  mimeType: string;
  fileName: string;
  sourceLang: string;
  targetLang: string;
  isDemo?: boolean;
}): Promise<VideoSubtitlesResult> {
  const res = await authFetch('/api/ai/video-subtitles', {
    method: 'POST',
    headers: {
      'Content-Type': params.mimeType || 'video/mp4',
      'x-source-lang': params.sourceLang,
      'x-target-lang': params.targetLang,
      'x-file-name': encodeURIComponent(params.fileName),
      ...(params.isDemo ? { 'x-demo-video': '1' } : {}),
    },
    body: params.blob,
  });

  const data = (await res.json()) as VideoSubtitlesResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Помилка розпізнавання субтитрів відео.');
  }
  notifyAiProvider(data.provider);
  return data;
}

export interface GeminiTtsResult {
  audioBase64?: string;
  mimeType?: string;
  provider: string;
  model?: string;
  voiceName?: string;
  fallbackReason?: 'no_key' | 'quota_or_error';
}

export async function synthesizeGeminiSpeech(params: {
  text: string;
  lang: string;
  voiceName?: string;
  tone?: string;
  signal?: AbortSignal;
}): Promise<GeminiTtsResult> {
  const res = await authFetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      text: params.text,
      lang: params.lang,
      voiceName: params.voiceName,
      tone: params.tone,
    }),
  });
  const data = (await res.json()) as GeminiTtsResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Помилка синтезу мовлення.');
  }
  notifyAiProvider(data.provider);
  return data;
}

export function trackTabView(tab: string): void {
  try {
    void fetch('/api/metrics/tab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tab }),
      keepalive: true,
    });
  } catch {
    // Безшумно ігноруємо в офлайні
  }
}
