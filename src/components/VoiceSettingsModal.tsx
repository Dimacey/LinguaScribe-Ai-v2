import { Check, KeyRound, Sparkles, Volume2, X } from 'lucide-react';
import {
  GEMINI_TTS_VOICES,
  type GeminiTtsVoice,
  type TtsEngineMode,
} from '../utils/ttsPreferences';
import type { TtsStatusSnapshot } from '../services/tts';

interface VoiceSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  ttsSnapshot: TtsStatusSnapshot;
  onSelectMode: (mode: TtsEngineMode) => void;
  onSelectVoice: (voice: GeminiTtsVoice) => void;
  onOpenApiKeyModal: () => void;
  onTestVoice: () => void;
}

export function VoiceSettingsModal({
  visible,
  onClose,
  ttsSnapshot,
  onSelectMode,
  onSelectVoice,
  onOpenApiKeyModal,
  onTestVoice,
}: VoiceSettingsModalProps) {
  if (!visible) return null;

  const { activeEngine, canUseGemini, preferences, notice } = ttsSnapshot;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="voice-settings-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Volume2 className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="voice-settings-title"
                className="text-lg font-semibold text-slate-900"
              >
                Налаштування озвучення
              </h2>
              <p className="text-xs text-slate-500">
                Живе нейромережеве мовлення Gemini HD або безкоштовний голос
                браузера
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити налаштування озвучення"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Режим синтезу мовлення
          </div>

          <button
            type="button"
            onClick={() => {
              if (!canUseGemini) {
                onClose();
                onOpenApiKeyModal();
                return;
              }
              onSelectMode('gemini');
            }}
            className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
              activeEngine === 'gemini'
                ? 'border-indigo-600 bg-indigo-50/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span>Живий голос Gemini HD</span>
              </div>
              {activeEngine === 'gemini' ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  <Check className="h-3 w-3" />
                  <span>Увімкнено</span>
                </span>
              ) : !canUseGemini ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  <KeyRound className="h-3 w-3" />
                  <span>Потрібен ключ Gemini</span>
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Природна інтонація, живі паузи та чітка вимова для всіх мов.
              Потребує ключа Gemini (BYOK) або середовища розробника та
              витрачає квоту вашого API-ключа (повторне прослуховування тієї
              самої фрази кешується без витрат).
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('browser')}
            className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
              activeEngine === 'browser'
                ? 'border-teal-600 bg-teal-50/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <Volume2 className="h-4 w-4 text-teal-700" />
                <span>Безкоштовний голос браузера (Офлайн)</span>
              </div>
              {activeEngine === 'browser' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                  <Check className="h-3 w-3" />
                  <span>Активний</span>
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Працює миттєво, без підключення до мережі й із 0 витрат токенів
              Gemini. Якість звучання залежить від встановлених системних
              голосів пристрою.
            </p>
          </button>
        </div>

        <div className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Тембр голосу Gemini
            </span>
            <button
              type="button"
              onClick={onTestVoice}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Прослухати приклад
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {GEMINI_TTS_VOICES.map((voice) => {
              const selected = preferences.voice === voice.id;
              return (
                <button
                  key={voice.id}
                  type="button"
                  onClick={() => onSelectVoice(voice.id)}
                  className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">
                    {voice.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                    {voice.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {notice && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {notice}
          </div>
        )}
      </div>
    </div>
  );
}
