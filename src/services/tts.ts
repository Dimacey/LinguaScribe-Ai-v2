import { synthesizeGeminiSpeech } from './studioApi';
import {
  chunkTextForTts,
  DEFAULT_TTS_PREFERENCES,
  resolveEffectiveTtsMode,
  sanitizeTtsPreferences,
  type GeminiTtsVoice,
  type TtsEngineMode,
  type TtsPreferences,
} from '../utils/ttsPreferences';

const TTS_PREFS_STORAGE_KEY = 'linguascribe_tts_prefs_v1';
const MAX_CACHED_CLIPS = 40;

const LANG_BCP47_MAP: Record<string, string> = {
  uk: 'uk-UA',
  en: 'en-US',
  pl: 'pl-PL',
  de: 'de-DE',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
  ru: 'ru-RU',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
};

export interface TtsStatusSnapshot {
  speaking: boolean;
  loading: boolean;
  activeEngine: TtsEngineMode;
  canUseGemini: boolean;
  shouldSuggestGemini: boolean;
  preferences: TtsPreferences;
  notice: string | null;
}

type SpeakingListener = (speaking: boolean) => void;
type SnapshotListener = (snapshot: TtsStatusSnapshot) => void;

const speakingListeners = new Set<SpeakingListener>();
const snapshotListeners = new Set<SnapshotListener>();
const audioCache = new Map<string, string>();

let activeRunId = 0;
let isCurrentlySpeaking = false;
let isCurrentlyLoading = false;
let geminiAvailable = false;
let lastTtsNotice: string | null = null;
let activeAbortController: AbortController | null = null;
let activeAudio: HTMLAudioElement | null = null;
let ttsPrefs: TtsPreferences = loadTtsPreferences();

function cleanText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function loadTtsPreferences(): TtsPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_TTS_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(TTS_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TTS_PREFERENCES };
    return sanitizeTtsPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_TTS_PREFERENCES };
  }
}

function saveTtsPreferences(prefs: TtsPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TTS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ігноруємо помилку сховища
  }
}

export function getTtsSnapshot(): TtsStatusSnapshot {
  const resolution = resolveEffectiveTtsMode({
    preferredMode: ttsPrefs.preferredMode,
    hasExplicitChoice: ttsPrefs.hasExplicitChoice,
    geminiAvailable,
  });
  return {
    speaking: isCurrentlySpeaking,
    loading: isCurrentlyLoading,
    activeEngine: resolution.engine,
    canUseGemini: resolution.canUseGemini,
    shouldSuggestGemini: resolution.shouldSuggestGemini,
    preferences: ttsPrefs,
    notice: lastTtsNotice,
  };
}

function emitState(): void {
  const snapshot = getTtsSnapshot();
  for (const listener of speakingListeners) {
    listener(isCurrentlySpeaking);
  }
  for (const listener of snapshotListeners) {
    listener(snapshot);
  }
}

export function setTtsGeminiAvailability(available: boolean): void {
  if (geminiAvailable === available) return;
  geminiAvailable = available;
  if (available && lastTtsNotice?.includes('підключіть ключ')) {
    lastTtsNotice = null;
  }
  emitState();
}

export function getTtsPreferences(): TtsPreferences {
  return ttsPrefs;
}

export function updateTtsPreferences(
  patch: Partial<TtsPreferences>
): TtsPreferences {
  ttsPrefs = sanitizeTtsPreferences({
    ...ttsPrefs,
    ...patch,
  });
  saveTtsPreferences(ttsPrefs);
  lastTtsNotice = null;
  emitState();
  return ttsPrefs;
}

export function setTtsEngineMode(mode: TtsEngineMode): TtsPreferences {
  return updateTtsPreferences({
    preferredMode: mode,
    hasExplicitChoice: true,
  });
}

export function clearTtsNotice(): void {
  if (!lastTtsNotice) return;
  lastTtsNotice = null;
  emitState();
}

export function getTtsSpeakingState(): boolean {
  return isCurrentlySpeaking;
}

export function subscribeTtsState(listener: SpeakingListener): () => void {
  speakingListeners.add(listener);
  listener(isCurrentlySpeaking);
  return () => {
    speakingListeners.delete(listener);
  };
}

export function subscribeTtsSnapshot(listener: SnapshotListener): () => void {
  snapshotListeners.add(listener);
  listener(getTtsSnapshot());
  return () => {
    snapshotListeners.delete(listener);
  };
}

function setCachedAudioUrl(key: string, url: string): void {
  if (audioCache.has(key)) {
    audioCache.delete(key);
  } else if (audioCache.size >= MAX_CACHED_CLIPS) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = audioCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      audioCache.delete(oldestKey);
    }
  }
  audioCache.set(key, url);
}

function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function playAudioUrl(
  url: string,
  rate: number,
  runId: number
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (runId !== activeRunId) {
      resolve(false);
      return;
    }
    const audio = new Audio(url);
    audio.playbackRate = Math.min(1.5, Math.max(0.6, rate));
    activeAudio = audio;

    const finish = (ok: boolean) => {
      if (activeAudio === audio) {
        activeAudio = null;
      }
      audio.onended = null;
      audio.onerror = null;
      resolve(ok);
    };

    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);

    void audio.play().catch(() => {
      finish(false);
    });
  });
}

async function speakWithBrowserSynthesis(
  inputText: string,
  lang: string,
  rate: number,
  runId: number
): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  window.speechSynthesis.cancel();
  const cleaned = cleanText(inputText);
  const sentences = cleaned
    .split(/(?<=[.!?])\s*/)
    .filter((s) => s.trim() !== '');
  const targetLocale = LANG_BCP47_MAP[lang] || lang;

  for (let i = 0; i < sentences.length; i += 1) {
    if (runId !== activeRunId) break;
    const sentence = sentences[i].trim();
    if (!sentence) continue;

    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = targetLocale;
      utterance.rate = Math.min(1.5, Math.max(0.6, rate));
      utterance.pitch = 1;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });

    if (runId !== activeRunId) break;
    if (i < sentences.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 260));
    }
  }
}

export function stopSpeaking(): void {
  activeRunId += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ігноруємо
    }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  isCurrentlyLoading = false;
  isCurrentlySpeaking = false;
  emitState();
}

export async function speakWithPauses(
  inputText: string,
  lang = 'en',
  rate?: number,
  options?: {
    voiceOverride?: GeminiTtsVoice;
    tone?: string;
    forceEngine?: TtsEngineMode;
  }
): Promise<void> {
  if (typeof inputText !== 'string' || !inputText.trim()) {
    return;
  }

  stopSpeaking();

  const runId = activeRunId;
  const effectiveRate = rate ?? ttsPrefs.rate;
  const resolution = resolveEffectiveTtsMode({
    preferredMode: options?.forceEngine ?? ttsPrefs.preferredMode,
    hasExplicitChoice:
      options?.forceEngine !== undefined ? true : ttsPrefs.hasExplicitChoice,
    geminiAvailable,
  });

  lastTtsNotice = null;
  isCurrentlySpeaking = true;
  emitState();

  const cleaned = cleanText(inputText);

  try {
    if (resolution.engine === 'gemini') {
      const voiceName = options?.voiceOverride || ttsPrefs.voice;
      const tone = options?.tone || 'neutral';
      const chunks = chunkTextForTts(cleaned, 1200);

      for (let i = 0; i < chunks.length; i += 1) {
        if (runId !== activeRunId) break;
        const chunk = chunks[i];
        const cacheKey = `${lang}|${voiceName}|${tone}|${chunk}`;
        let audioUrl = audioCache.get(cacheKey);

        if (!audioUrl) {
          isCurrentlyLoading = true;
          emitState();

          const controller = new AbortController();
          activeAbortController = controller;

          let res;
          try {
            res = await synthesizeGeminiSpeech({
              text: chunk,
              lang,
              voiceName,
              tone,
              signal: controller.signal,
            });
          } finally {
            if (activeAbortController === controller) {
              activeAbortController = null;
            }
            if (runId === activeRunId) {
              isCurrentlyLoading = false;
              emitState();
            }
          }

          if (runId !== activeRunId) break;

          if (res.provider === 'gemini' && res.audioBase64) {
            audioUrl = base64ToBlobUrl(
              res.audioBase64,
              res.mimeType || 'audio/wav'
            );
            setCachedAudioUrl(cacheKey, audioUrl);
          } else {
            lastTtsNotice =
              res.provider === 'guest_strict_offline'
                ? 'Для живого голосу Gemini підключіть ключ API — озвучено голосом браузера.'
                : 'Ліміт Gemini TTS тимчасово недоступний — озвучено безкоштовним голосом браузера.';
            emitState();
            const remainingText = chunks.slice(i).join(' ');
            await speakWithBrowserSynthesis(
              remainingText,
              lang,
              effectiveRate,
              runId
            );
            return;
          }
        }

        if (runId !== activeRunId) break;
        const played = await playAudioUrl(audioUrl, effectiveRate, runId);
        if (!played) {
          if (runId !== activeRunId) break;
          const remainingText = chunks.slice(i).join(' ');
          await speakWithBrowserSynthesis(
            remainingText,
            lang,
            effectiveRate,
            runId
          );
          return;
        }

        if (runId !== activeRunId) break;
        if (i < chunks.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 180));
        }
      }
      return;
    }

    await speakWithBrowserSynthesis(cleaned, lang, effectiveRate, runId);
  } catch (err) {
    if (
      runId === activeRunId &&
      !(err instanceof DOMException && err.name === 'AbortError')
    ) {
      isCurrentlyLoading = false;
      lastTtsNotice =
        'Не вдалося завантажити голос Gemini — використано голос браузера.';
      emitState();
      await speakWithBrowserSynthesis(cleaned, lang, effectiveRate, runId);
    }
  } finally {
    if (runId === activeRunId) {
      isCurrentlyLoading = false;
      isCurrentlySpeaking = false;
      emitState();
    }
  }
}
