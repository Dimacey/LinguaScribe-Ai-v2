import { useEffect, useState } from 'react';
import { Loader2, Sparkles, Square, Volume2 } from 'lucide-react';
import {
  getTtsSnapshot,
  setTtsEngineMode,
  speakWithPauses,
  stopSpeaking,
  subscribeTtsSnapshot,
  updateTtsPreferences,
  type TtsStatusSnapshot,
} from '../services/tts';

interface SpeakControlsProps {
  text: string;
  lang: string;
  label?: string;
  disabled?: boolean;
  variant?: 'teal' | 'indigo' | 'subtle';
  showSpeedSelector?: boolean;
  tone?: string;
}

export function SpeakControls({
  text,
  lang,
  label = 'Озвучити',
  disabled = false,
  variant = 'teal',
  showSpeedSelector = false,
  tone,
}: SpeakControlsProps) {
  const [snapshot, setSnapshot] = useState<TtsStatusSnapshot>(() =>
    getTtsSnapshot()
  );

  useEffect(() => {
    return subscribeTtsSnapshot(setSnapshot);
  }, []);

  const baseClasses =
    variant === 'teal'
      ? 'bg-teal-700 text-white hover:bg-teal-800'
      : variant === 'indigo'
        ? 'bg-indigo-700 text-white hover:bg-indigo-800'
        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

  const isGeminiActive = snapshot.activeEngine === 'gemini';

  return (
    <div className="inline-flex flex-wrap items-center gap-1 shrink-0">
      {snapshot.speaking ? (
        <button
          type="button"
          onClick={stopSpeaking}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition-colors cursor-pointer whitespace-nowrap"
          aria-label="Зупинити озвучення"
        >
          {snapshot.loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Square className="h-3.5 w-3.5 fill-current" />
          )}
          <span>{snapshot.loading ? 'Синтез… (Стоп)' : 'Стоп'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() =>
            void speakWithPauses(text, lang, snapshot.preferences.rate, { tone })
          }
          disabled={disabled || !text.trim()}
          aria-label={label || 'Озвучити'}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap ${baseClasses}`}
        >
          <Volume2 className="h-3.5 w-3.5" />
          {label ? <span>{label}</span> : null}
        </button>
      )}

      {showSpeedSelector && (
        <>
          <select
            aria-label="Швидкість озвучення"
            value={String(snapshot.preferences.rate)}
            onChange={(e) =>
              updateTtsPreferences({ rate: Number(e.target.value) })
            }
            disabled={disabled}
            className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 font-mono text-xs text-slate-700 focus:border-indigo-500 focus:outline-none cursor-pointer"
          >
            <option value="0.8">0.8×</option>
            <option value="0.95">1.0×</option>
            <option value="1.2">1.2×</option>
          </select>

          {snapshot.canUseGemini && (
            <button
              type="button"
              onClick={() =>
                setTtsEngineMode(isGeminiActive ? 'browser' : 'gemini')
              }
              title={
                isGeminiActive
                  ? 'Увімкнено живий голос Gemini HD (витрачає квоту API). Натисніть, щоб перейти на безкоштовний голос браузера.'
                  : 'Увімкнено безкоштовний голос браузера (0 витрат). Натисніть, щоб увімкнути живий голос Gemini HD.'
              }
              aria-pressed={isGeminiActive}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isGeminiActive
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>{isGeminiActive ? 'Gemini HD' : 'Браузер · 0₴'}</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
