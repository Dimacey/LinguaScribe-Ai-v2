import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  BookPlus,
  Check,
  Copy,
  Mic,
  MicOff,
  Printer,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import { useMediaPermissions } from '../hooks/useMediaPermissions';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import {
  transcribeVoiceAudio,
  translateWithStream,
} from '../services/studioApi';
import type { TranslatorDraft } from '../types/studio';
import type { FlashcardItem, TranslationRecord } from '../utils/backup';
import { MAX_TEXT_CHARS } from '../utils/textProcessing';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SmartGrowModal } from './SmartGrowModal';
import { SpeakControls } from './SpeakControls';

interface TranslatorStudioProps {
  draft: TranslatorDraft;
  onDraftChange: (updater: (prev: TranslatorDraft) => TranslatorDraft) => void;
  onSaveDefaultPreferences: (
    fromLang: string,
    toLang: string,
    tone: string
  ) => void;
  onSaveRecord: (
    record: Omit<TranslationRecord, 'id' | 'createdAt'>
  ) => void;
  onAddFlashcards: (
    cards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>
  ) => void;
  onOpenPrintPreview: (doc: PrintableDocumentData) => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult:
    | ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop?: () => void;
}

const TONE_OPTIONS = [
  { id: 'neutral', label: 'Нейтральний' },
  { id: 'formal', label: 'Діловий' },
  { id: 'casual', label: 'Розмовний' },
  { id: 'academic', label: 'Академічний' },
];

const QUICK_EXAMPLES = [
  {
    label: 'Ділове привітання',
    from: 'en',
    to: 'uk',
    text: 'Thank you very much. Today we will discuss neural networks and practical language tools for students.',
  },
  {
    label: 'Навчальна фраза',
    from: 'uk',
    to: 'en',
    text: 'Доброго ранку. Сьогодні ми вивчаємо мовні технології та способи швидкого запам’ятовування нових слів.',
  },
];

export function TranslatorStudio({
  draft,
  onDraftChange,
  onSaveDefaultPreferences,
  onSaveRecord,
  onAddFlashcards,
  onOpenPrintPreview,
}: TranslatorStudioProps) {
  const { sourceLang, targetLang, tone, sourceText, translatedText } = draft;

  const [isTranslating, setIsTranslating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [prefsSavedNotice, setPrefsSavedNotice] = useState(false);
  const [cardDraftOpen, setCardDraftOpen] = useState(false);
  const [cardTerm, setCardTerm] = useState('');
  const [cardTranslation, setCardTranslation] = useState('');
  const [cardExample, setCardExample] = useState('');
  const [cardSavedNotice, setCardSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSmartGrowOpen, setIsSmartGrowOpen] = useState(false);

  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [voiceModeHint, setVoiceModeHint] = useState('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const {
    micState,
    statusNote: micStatusNote,
    setStatusNote: setMicStatusNote,
    requestMicAccess,
    revokeMicAccess,
  } = useMediaPermissions();

  useEffect(() => {
    return () => {
      if (recognitionRef.current?.stop) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ігноруємо помилку зупинки
        }
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.stop();
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleTranslate = async (
    overrideText?: string,
    overrideFrom?: string,
    overrideTo?: string,
    overrideTone?: string
  ) => {
    const textToUse = overrideText ?? sourceText;
    const fromToUse = overrideFrom ?? sourceLang;
    const toToUse = overrideTo ?? targetLang;
    const toneToUse = overrideTone ?? tone;

    if (!textToUse.trim()) {
      onDraftChange((prev) => ({ ...prev, translatedText: '' }));
      return;
    }

    if (textToUse.length > MAX_TEXT_CHARS) {
      setErrorMsg(
        `Перевищено ліміт тексту (${MAX_TEXT_CHARS} символів). Скоротіть фрагмент перед перекладом.`
      );
      return;
    }

    setErrorMsg('');
    setIsTranslating(true);
    setSavedNotice(false);
    onDraftChange((prev) => ({ ...prev, translatedText: '' }));

    try {
      const result = await translateWithStream({
        text: textToUse,
        fromLang: fromToUse,
        toLang: toToUse,
        tone: toneToUse,
        onDelta: (partial) => {
          onDraftChange((prev) => ({ ...prev, translatedText: partial }));
        },
      });
      const output = result.translatedText || '';
      onDraftChange((prev) => ({ ...prev, translatedText: output }));

      if (output.trim()) {
        onSaveRecord({
          mode: 'translate',
          sourceLang: fromToUse,
          targetLang: toToUse,
          tone: toneToUse,
          sourceText: textToUse.trim(),
          translatedText: output.trim(),
          favorite: false,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Помилка під час перекладу.'
      );
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSwapLanguages = () => {
    if (sourceLang === 'auto') return;
    onDraftChange((prev) => ({
      ...prev,
      sourceLang: prev.targetLang,
      targetLang: prev.sourceLang,
      sourceText: prev.translatedText.trim()
        ? prev.translatedText
        : prev.sourceText,
      translatedText: prev.translatedText.trim() ? prev.sourceText : '',
    }));
  };

  const handleCopy = async () => {
    if (!translatedText.trim()) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ігноруємо, якщо буфер обміну обмежений
    }
  };

  const handleSaveFavorite = () => {
    if (!sourceText.trim() || !translatedText.trim()) return;
    onSaveRecord({
      mode: 'translate',
      sourceLang,
      targetLang,
      tone,
      sourceText: sourceText.trim(),
      translatedText: translatedText.trim(),
      favorite: true,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleOpenCardCreator = () => {
    setCardTerm(sourceText.trim().slice(0, 120));
    setCardTranslation(translatedText.trim().slice(0, 160));
    setCardExample(sourceText.trim().slice(0, 200));
    setCardSavedNotice(false);
    setCardDraftOpen((prev) => !prev);
  };

  const handleSaveCardFromTranslation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardTerm.trim() || !cardTranslation.trim()) return;
    onAddFlashcards([
      {
        term: cardTerm.trim(),
        translation: cardTranslation.trim(),
        example: cardExample.trim(),
        sourceLang: sourceLang === 'auto' ? 'en' : sourceLang,
        targetLang,
      },
    ]);
    setCardSavedNotice(true);
    setCardDraftOpen(false);
    setTimeout(() => setCardSavedNotice(false), 2500);
  };

  const stopVoiceInput = () => {
    setIsVoiceActive(false);
    if (recognitionRef.current?.stop) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ігноруємо
      }
      recognitionRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
  };

  const handleToggleVoiceInput = async () => {
    if (isVoiceActive) {
      stopVoiceInput();
      return;
    }

    setErrorMsg('');
    setVoiceModeHint('');

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec && micState !== 'revoked') {
      const recognition = new SpeechRec();
      const langCode = sourceLang === 'auto' ? 'uk' : sourceLang;
      recognition.lang = langCode === 'uk' ? 'uk-UA' : langCode;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;
      setIsVoiceActive(true);
      setVoiceModeHint('Слухаємо диктування… Натисніть «Стоп», щоб завершити.');

      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript || '';
        if (spoken.trim()) {
          const nextText = sourceText.trim()
            ? `${sourceText.trim()} ${spoken.trim()}`
            : spoken.trim();
          onDraftChange((prev) => ({ ...prev, sourceText: nextText }));
          void handleTranslate(nextText, sourceLang, targetLang, tone);
        }
      };
      recognition.onerror = () => {
        setIsVoiceActive(false);
        setVoiceModeHint('');
        setMicStatusNote(
          'Не вдалося розпізнати голос через браузер. Перевірте дозвіл мікрофона або спробуйте ще раз.'
        );
      };
      recognition.onend = () => {
        setIsVoiceActive(false);
        setVoiceModeHint('');
        recognitionRef.current = null;
      };
      recognition.start();
      return;
    }

    const stream = await requestMicAccess();
    if (!stream) return;

    try {
      micStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setVoiceModeHint('Розпізнаємо записаний голос…');
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        try {
          const res = await transcribeVoiceAudio(
            blob,
            sourceLang === 'auto' ? 'uk' : sourceLang
          );
          if (res.transcript.trim()) {
            const nextText = sourceText.trim()
              ? `${sourceText.trim()} ${res.transcript.trim()}`
              : res.transcript.trim();
            onDraftChange((prev) => ({ ...prev, sourceText: nextText }));
            await handleTranslate(nextText, sourceLang, targetLang, tone);
          } else if (res.message) {
            setMicStatusNote(res.message);
          }
        } catch {
          setErrorMsg('Не вдалося розпізнати голосовий фрагмент.');
        } finally {
          setVoiceModeHint('');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsVoiceActive(true);
      setVoiceModeHint(
        'Йде запис голосового введення… Натисніть «Стоп» для перекладу.'
      );
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setErrorMsg('Поточний браузер не підтримує аудіозапис.');
    }
  };

  const handleGrantMic = async () => {
    const stream = await requestMicAccess();
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };

  const handleRevokeMic = () => {
    stopVoiceInput();
    revokeMicAccess(micStreamRef.current);
    micStreamRef.current = null;
  };

  const isOverLimit = sourceText.length > MAX_TEXT_CHARS;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Перекладач тексту та голосу
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Потоковий переклад із вибором тональності, голосовим введенням,
            озвученням та розбором лексики
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {QUICK_EXAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                onDraftChange((prev) => ({
                  ...prev,
                  sourceLang: sample.from,
                  targetLang: sample.to,
                  sourceText: sample.text,
                }));
                void handleTranslate(sample.text, sample.from, sample.to, tone);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Зразок: {sample.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      {/* Панель вибору мов, тональності та доступу до мікрофона */}
      <div className="atelier-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1">
            <label
              htmlFor="tr-source-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова оригіналу
            </label>
            <select
              id="tr-source-lang"
              value={sourceLang}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  sourceLang: e.target.value,
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="auto">Автовизначення</option>
              {ALL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-center sm:pt-5">
            <button
              type="button"
              onClick={handleSwapLanguages}
              disabled={sourceLang === 'auto'}
              aria-label="Поміняти мови місцями"
              title="Поміняти мови місцями"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1">
            <label
              htmlFor="tr-target-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова перекладу
            </label>
            <select
              id="tr-target-lang"
              value={targetLang}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  targetLang: e.target.value,
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {ALL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Тональність перекладу"
            >
              {TONE_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onDraftChange((prev) => ({ ...prev, tone: item.id }))
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    tone === item.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                onSaveDefaultPreferences(sourceLang, targetLang, tone);
                setPrefsSavedNotice(true);
                setTimeout(() => setPrefsSavedNotice(false), 2200);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
              title="Зберегти обрані мови та тональність як стартові"
            >
              <Save className="h-3.5 w-3.5 text-teal-700" />
              <span>
                {prefsSavedNotice ? 'Базові збережено' : 'Зберегти як базові'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleTranslate()}
            disabled={isTranslating || !sourceText.trim() || isOverLimit}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isTranslating ? 'Перекладаємо…' : 'Перекласти'}
          </button>
        </div>

        {/* Явне керування доступом до мікрофона */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
            <span>
              Мікрофон:{' '}
              <strong className="text-slate-900">
                {micState === 'granted'
                  ? 'Доступ надано'
                  : micState === 'revoked'
                    ? 'Доступ скасовано'
                    : micState === 'denied'
                      ? 'Заблоковано браузером'
                      : micState === 'unavailable'
                        ? 'Недоступний'
                        : 'Очікує дозволу'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleGrantMic()}
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>Надати доступ</span>
            </button>
            <button
              type="button"
              onClick={handleRevokeMic}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <MicOff className="h-3.5 w-3.5" />
              <span>Скасувати доступ</span>
            </button>
          </div>
        </div>

        {(micStatusNote || voiceModeHint) && (
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {voiceModeHint || micStatusNote}
          </div>
        )}
      </div>

      {/* Двопанельна робоча область */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="atelier-card overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-2 px-5 py-3 bg-slate-50/70 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-600">
              Оригінал · {getLanguageName(sourceLang)}
            </span>
            <span
              className={`font-mono text-xs tabular-nums ${
                isOverLimit ? 'text-rose-600 font-semibold' : 'text-slate-400'
              }`}
            >
              {sourceText.length} / {MAX_TEXT_CHARS}
            </span>
          </div>

          <div className="p-5 flex-1 flex flex-col">
            <textarea
              aria-label="Текст для перекладу"
              value={sourceText}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  sourceText: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleTranslate();
                }
              }}
              placeholder="Введіть текст або натисніть «Голосом» для диктування (Ctrl+Enter для перекладу)…"
              rows={7}
              className="flex-1 w-full resize-none border-0 bg-transparent text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />

            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleVoiceInput()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isVoiceActive
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                  }`}
                >
                  {isVoiceActive ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Стоп голос</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" />
                      <span>Голосом</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onDraftChange((prev) => ({
                      ...prev,
                      sourceText: '',
                      translatedText: '',
                    }))
                  }
                  disabled={!sourceText}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  Очистити
                </button>
              </div>

              <SpeakControls
                text={sourceText}
                lang={sourceLang === 'auto' ? 'en' : sourceLang}
                label="Озвучити оригінал"
                variant="subtle"
              />
            </div>
          </div>
        </div>

        <div className="atelier-card overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-2 px-5 py-3 bg-slate-50/70 border-b border-slate-100">
            <span className="text-xs font-semibold text-teal-700">
              Переклад · {getLanguageName(targetLang)}
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {translatedText.length} симв.
            </span>
          </div>

          <div className="p-5 flex-1 flex flex-col">
            <div
              aria-live="polite"
              className="flex-1 min-h-[168px] text-base leading-relaxed text-slate-900 whitespace-pre-wrap break-words"
            >
              {translatedText ? (
                translatedText
              ) : isTranslating ? (
                <span className="text-slate-400">
                  Потоковий переклад виконується…
                </span>
              ) : (
                <span className="text-slate-400">
                  Тут з’явиться переклад, готовий до озвучення, карток слів і
                  збереження.
                </span>
              )}
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
              <SpeakControls
                text={translatedText}
                lang={targetLang}
                disabled={isTranslating}
                showSpeedSelector
                tone={tone}
              />

              <button
                type="button"
                onClick={() => setIsSmartGrowOpen(true)}
                disabled={!translatedText.trim() || isTranslating}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>SmartGrow AI</span>
              </button>

              <button
                type="button"
                onClick={handleOpenCardCreator}
                disabled={!translatedText.trim() || isTranslating}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <BookPlus className="h-3.5 w-3.5 text-teal-700" />
                <span>{cardSavedNotice ? 'Картку додано' : 'Створити картку'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!translatedText.trim()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-teal-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Скопійовано' : 'Копіювати'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveFavorite}
                disabled={!translatedText.trim()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{savedNotice ? 'Збережено' : 'У вибране'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onOpenPrintPreview({
                    title: 'Переклад документа',
                    subtitle: `${getLanguageName(sourceLang)} → ${getLanguageName(targetLang)}`,
                    sections: [
                      {
                        heading: `Оригінал (${getLanguageName(sourceLang)})`,
                        body: sourceText,
                      },
                      {
                        heading: `Переклад (${getLanguageName(targetLang)})`,
                        body: translatedText,
                      },
                    ],
                  })
                }
                disabled={!translatedText.trim()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>A4 / PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {cardDraftOpen && (
        <form
          onSubmit={handleSaveCardFromTranslation}
          className="atelier-card p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Нова картка слів із поточного перекладу
            </h2>
            <button
              type="button"
              onClick={() => setCardDraftOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Скасувати
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={cardTerm}
              onChange={(e) => setCardTerm(e.target.value)}
              placeholder="Термін або фраза"
              aria-label="Термін картки"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              required
              value={cardTranslation}
              onChange={(e) => setCardTranslation(e.target.value)}
              placeholder="Переклад"
              aria-label="Переклад картки"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              value={cardExample}
              onChange={(e) => setCardExample(e.target.value)}
              placeholder="Приклад контексту (необов’язково)"
              aria-label="Приклад вживання"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer"
            >
              Зберегти картку у словник
            </button>
          </div>
        </form>
      )}

      <SmartGrowModal
        visible={isSmartGrowOpen}
        onClose={() => setIsSmartGrowOpen(false)}
        contextText={`Оригінальний текст: "${sourceText}"\nПереклад: "${translatedText}"`}
        targetLanguage={targetLang}
      />
    </div>
  );
}
