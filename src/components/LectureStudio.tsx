import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Mic,
  MicOff,
  Pause,
  Play,
  Printer,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMediaPermissions } from '../hooks/useMediaPermissions';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import { processLectureAudio } from '../services/studioApi';
import type { LectureDraft } from '../types/studio';
import type { FlashcardItem, TranslationRecord } from '../utils/backup';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SmartGrowModal } from './SmartGrowModal';
import { SpeakControls } from './SpeakControls';

interface LectureStudioProps {
  draft: LectureDraft;
  onDraftChange: (updater: (prev: LectureDraft) => LectureDraft) => void;
  onSaveRecord: (
    record: Omit<TranslationRecord, 'id' | 'createdAt'>
  ) => void;
  onAddFlashcards: (
    cards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>
  ) => void;
  onOpenPrintPreview: (doc: PrintableDocumentData) => void;
}

const MAX_AUDIO_UPLOAD_BYTES = 55 * 1024 * 1024;

export function LectureStudio({
  draft,
  onDraftChange,
  onSaveRecord,
  onAddFlashcards,
  onOpenPrintPreview,
}: LectureStudioProps) {
  const {
    sourceLang,
    targetLang,
    transcript,
    translatedText,
    summary,
    generatedCards,
    cardsSaved,
  } = draft;

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSmartGrowOpen, setIsSmartGrowOpen] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  const {
    micState,
    statusNote: micStatusNote,
    requestMicAccess,
    revokeMicAccess,
  } = useMediaPermissions();

  useEffect(() => {
    if (!isRecording || isPaused) return;
    const timer = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording, isPaused]);

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        cancelledRef.current = true;
        mediaRecorderRef.current.stop();
      }
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [audioUrl]);

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const rem = (sec % 60).toString().padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const runAnalysis = async (params: {
    audioBlob?: Blob;
    transcriptHint?: string;
  }) => {
    if (params.audioBlob && params.audioBlob.size > MAX_AUDIO_UPLOAD_BYTES) {
      setErrorMsg(
        'Аудіофайл перевищує 55 МБ. Стисніть запис або розділіть лекцію на менші фрагменти.'
      );
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');
    onDraftChange((prev) => ({ ...prev, cardsSaved: false }));

    try {
      if (params.audioBlob) {
        const nextUrl = URL.createObjectURL(params.audioBlob);
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      }

      const result = await processLectureAudio({
        audioBlob: params.audioBlob,
        transcriptHint: params.transcriptHint,
        sourceLang,
        targetLang,
      });

      onDraftChange((prev) => ({
        ...prev,
        transcript: result.transcript,
        translatedText: result.translatedText,
        summary: result.summary,
        generatedCards: result.flashcards || [],
        cardsSaved: false,
      }));

      if (result.transcript && result.translatedText) {
        onSaveRecord({
          mode: 'lecture',
          sourceLang,
          targetLang,
          tone: 'academic',
          sourceText: result.transcript,
          translatedText: result.translatedText,
          summary: result.summary,
          favorite: false,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Помилка обробки лекції.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg('');
    cancelledRef.current = false;
    const stream = await requestMicAccess();
    if (!stream) return;

    try {
      activeStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      setRecordingSeconds(0);
      setIsPaused(false);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        activeStreamRef.current = null;
        if (cancelledRef.current) {
          cancelledRef.current = false;
          return;
        }
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        void runAnalysis({ audioBlob: blob });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setErrorMsg(
        err instanceof Error
          ? `Не вдалося запустити запис: ${err.message}`
          : 'Помилка запуску запису.'
      );
    }
  };

  const togglePauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    if (recorder.state === 'recording') {
      recorder.pause();
      setIsPaused(true);
    } else if (recorder.state === 'paused') {
      recorder.resume();
      setIsPaused(false);
    }
  };

  const stopRecording = () => {
    setIsRecording(false);
    setIsPaused(false);
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
  };

  const handleGrantMic = async () => {
    const stream = await requestMicAccess();
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };

  const handleRevokeMic = () => {
    if (isRecording) {
      cancelledRef.current = true;
      stopRecording();
    }
    revokeMicAccess(activeStreamRef.current);
    activeStreamRef.current = null;
  };

  const handleTogglePlay = () => {
    if (!audioUrl) return;
    if (isPlaying && audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
      return;
    }
    const audio = new Audio(audioUrl);
    audio.onended = () => setIsPlaying(false);
    audioElRef.current = audio;
    void audio.play();
    setIsPlaying(true);
  };

  const handleClear = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setErrorMsg('');
    onDraftChange((prev) => ({
      ...prev,
      transcript: '',
      translatedText: '',
      summary: '',
      generatedCards: [],
      cardsSaved: false,
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Лекції та конспекти
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Запис із паузою, пряме завантаження аудіо до 55 МБ, переклад, резюме
            та автоматичні картки слів
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            void runAnalysis({
              transcriptHint:
                'Today we will discuss neural networks and practical language tools for students. Clear notes and spaced repetition flashcards improve memory retention.',
            })
          }
          disabled={isRecording || isProcessing}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          Запустити демо-лекцію
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      <div className="atelier-card p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="lec-source-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова виступу
            </label>
            <select
              id="lec-source-lang"
              value={sourceLang}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  sourceLang: e.target.value,
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {ALL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="lec-target-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова конспекту та перекладу
            </label>
            <select
              id="lec-target-lang"
              value={targetLang}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  targetLang: e.target.value,
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {ALL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={isRecording ? stopRecording : () => void startRecording()}
            disabled={isProcessing}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-teal-700 hover:bg-teal-800'
            } disabled:opacity-50`}
          >
            {isRecording ? (
              <>
                <Square className="h-4 w-4" />
                <span className="font-mono tabular-nums">
                  Завершити ({formatDuration(recordingSeconds)})
                </span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>{isProcessing ? 'Аналізуємо…' : 'Почати запис'}</span>
              </>
            )}
          </button>

          {isRecording && (
            <button
              type="button"
              onClick={togglePauseRecording}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isPaused ? (
                <>
                  <Play className="h-4 w-4" />
                  <span>Продовжити</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4" />
                  <span>Пауза</span>
                </>
              )}
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void runAnalysis({ audioBlob: file });
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRecording || isProcessing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Завантажити аудіо</span>
          </button>

          {audioUrl && (
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={isRecording}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              <span>{isPlaying ? 'Пауза' : 'Прослухати'}</span>
            </button>
          )}

          {(transcript || summary) && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:text-rose-700 cursor-pointer whitespace-nowrap ml-auto"
            >
              <Trash2 className="h-4 w-4" />
              <span>Очистити</span>
            </button>
          )}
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
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>Надати доступ</span>
            </button>
            <button
              type="button"
              onClick={handleRevokeMic}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-rose-700 cursor-pointer whitespace-nowrap"
            >
              <MicOff className="h-3.5 w-3.5" />
              <span>Скасувати доступ</span>
            </button>
          </div>
        </div>

        {micStatusNote && (
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {micStatusNote}
          </div>
        )}
      </div>

      {/* Результати транскрибації та резюме */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="atelier-card overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-xs font-semibold text-slate-600">
            Розпізнаний текст · {getLanguageName(sourceLang)}
          </div>
          <div className="p-5 flex-1 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap min-h-[140px]">
            {isProcessing
              ? 'Обробляємо аудіопотік…'
              : transcript ||
                'Текст лекції з’явиться після запису або завантаження файлу.'}
          </div>
        </div>

        <div className="atelier-card overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-xs font-semibold text-teal-700">
            Переклад · {getLanguageName(targetLang)}
          </div>
          <div className="p-5 flex-1 flex flex-col">
            <div className="flex-1 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap min-h-[140px]">
              {translatedText || 'Переклад повного тексту буде тут.'}
            </div>
            {translatedText && (
              <div className="mt-4 pt-3 border-t border-slate-100">
                <SpeakControls
                  text={translatedText}
                  lang={targetLang}
                  label="Озвучити переклад"
                  showSpeedSelector
                />
              </div>
            )}
          </div>
        </div>

        <div className="atelier-card overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-xs font-semibold text-indigo-700">
            Ключове резюме · {getLanguageName(targetLang)}
          </div>
          <div className="p-5 flex-1 flex flex-col">
            <div className="flex-1 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap min-h-[140px]">
              {summary || 'Стислі тези конспекту з’являться автоматично.'}
            </div>
            {summary && summary !== 'Без резюме.' && (
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                <SpeakControls
                  text={summary}
                  lang={targetLang}
                  label="Озвучити резюме"
                  variant="indigo"
                />
                <button
                  type="button"
                  onClick={() => setIsSmartGrowOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>SmartGrow</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenPrintPreview({
                      title: 'Конспект лекції',
                      subtitle: `${getLanguageName(sourceLang)} → ${getLanguageName(targetLang)}`,
                      sections: [
                        { heading: 'Стенограма', body: transcript },
                        { heading: 'Переклад', body: translatedText },
                        { heading: 'Резюме', body: summary },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>A4 / PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Автоматично виділені картки слів */}
      {generatedCards.length > 0 && (
        <div className="atelier-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-teal-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Картки слів із цієї лекції
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                onAddFlashcards(generatedCards);
                onDraftChange((prev) => ({ ...prev, cardsSaved: true }));
              }}
              disabled={cardsSaved}
              className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {cardsSaved ? 'Додано до тренажера' : 'Зберегти картки у словник'}
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 sm:divide-y-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
            {generatedCards.map((card, idx) => (
              <div
                key={`${card.term}-${idx}`}
                className="py-2.5 sm:p-3.5 sm:bg-slate-50/80 sm:rounded-xl"
              >
                <div className="text-sm font-semibold text-slate-900">
                  {card.term}
                </div>
                <div className="mt-1 text-xs font-medium text-teal-700">
                  {card.translation}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <SmartGrowModal
        visible={isSmartGrowOpen}
        onClose={() => setIsSmartGrowOpen(false)}
        contextText={`Розпізнаний текст:\n${transcript}\n\nПереклад:\n${translatedText}\n\nРезюме:\n${summary}`}
        targetLanguage={targetLang}
      />
    </div>
  );
}
