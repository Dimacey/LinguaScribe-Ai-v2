import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Printer,
  Send,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { useMediaPermissions } from '../hooks/useMediaPermissions';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import {
  transcribeVoiceAudio,
  translateWithStudio,
} from '../services/studioApi';
import { speakWithPauses } from '../services/tts';
import type { DialogueDraft } from '../types/studio';
import type { DialogueTurnItem, TranslationRecord } from '../utils/backup';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SpeakControls } from './SpeakControls';

interface DialogueStudioProps {
  draft: DialogueDraft;
  onDraftChange: (updater: (prev: DialogueDraft) => DialogueDraft) => void;
  onSaveRecord: (
    record: Omit<TranslationRecord, 'id' | 'createdAt'>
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

export function DialogueStudio({
  draft,
  onDraftChange,
  onSaveRecord,
  onOpenPrintPreview,
}: DialogueStudioProps) {
  const { langA, langB, autoSpeak, turns } = draft;

  const [inputA, setInputA] = useState('');
  const [inputB, setInputB] = useState('');
  const [busySpeaker, setBusySpeaker] = useState<'A' | 'B' | null>(null);
  const [listeningSpeaker, setListeningSpeaker] = useState<'A' | 'B' | null>(
    null
  );
  const [notice, setNotice] = useState('');

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const {
    micState,
    statusNote: micStatusNote,
    requestMicAccess,
    revokeMicAccess,
  } = useMediaPermissions();

  useEffect(() => {
    return () => {
      if (recognitionRef.current?.stop) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ігноруємо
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

  const sendTurn = async (speaker: 'A' | 'B', rawText?: string) => {
    const text = (rawText ?? (speaker === 'A' ? inputA : inputB)).trim();
    if (!text) return;

    const sourceLang = speaker === 'A' ? langA : langB;
    const targetLang = speaker === 'A' ? langB : langA;

    setBusySpeaker(speaker);
    setNotice('');
    try {
      const res = await translateWithStudio({
        text,
        fromLang: sourceLang,
        toLang: targetLang,
        tone: 'casual',
      });
      const translated = res.translatedText || '';
      const turn: DialogueTurnItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker,
        sourceLang,
        targetLang,
        original: text,
        translated,
        timestamp: new Date().toLocaleTimeString('uk-UA', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      onDraftChange((prev) => ({
        ...prev,
        turns: [...prev.turns, turn],
      }));
      if (speaker === 'A') setInputA('');
      else setInputB('');

      onSaveRecord({
        mode: 'dialogue',
        sourceLang,
        targetLang,
        tone: 'casual',
        sourceText: text,
        translatedText: translated,
        favorite: false,
      });

      if (autoSpeak && translated) {
        void speakWithPauses(translated, targetLang, undefined, {
          voiceOverride: speaker === 'A' ? 'Puck' : 'Kore',
          tone: 'casual',
        });
      }
    } finally {
      setBusySpeaker(null);
    }
  };

  const stopVoiceCapture = () => {
    setListeningSpeaker(null);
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

  const handleVoiceDictate = async (speaker: 'A' | 'B') => {
    if (listeningSpeaker === speaker) {
      stopVoiceCapture();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    const langCode = speaker === 'A' ? langA : langB;

    if (SpeechRec && micState !== 'revoked') {
      const recognition = new SpeechRec();
      recognition.lang = langCode === 'uk' ? 'uk-UA' : langCode;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;

      setListeningSpeaker(speaker);
      setNotice(`Слухаємо Співрозмовника ${speaker}…`);

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript.trim()) {
          void sendTurn(speaker, transcript);
        }
      };
      recognition.onerror = () => {
        setListeningSpeaker(null);
        setNotice(
          'Не вдалося розпізнати голос. Перевірте доступ до мікрофона або введіть репліку текстом.'
        );
      };
      recognition.onend = () => {
        setListeningSpeaker(null);
        setNotice('');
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
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setNotice('Розпізнаємо репліку…');
        try {
          const res = await transcribeVoiceAudio(blob, langCode);
          if (res.transcript.trim()) {
            await sendTurn(speaker, res.transcript.trim());
          } else if (res.message) {
            setNotice(res.message);
          }
        } catch {
          setNotice('Не вдалося розпізнати голос.');
        } finally {
          setListeningSpeaker(null);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setListeningSpeaker(speaker);
      setNotice(
        `Запис репліки Співрозмовника ${speaker}… Натисніть ще раз, щоб надіслати.`
      );
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setNotice('Браузер не підтримує аудіозапис.');
    }
  };

  const handleGrantMic = async () => {
    const stream = await requestMicAccess();
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };

  const handleRevokeMic = () => {
    stopVoiceCapture();
    revokeMicAccess(micStreamRef.current);
    micStreamRef.current = null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Живий діалог
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Двосторонній переклад розмови між двома співрозмовниками зі
            збереженням історії сеансу
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  autoSpeak: e.target.checked,
                }))
              }
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>Автоозвучення перекладу</span>
          </label>

          {turns.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  onOpenPrintPreview({
                    title: 'Стенограма живого діалогу',
                    subtitle: `${getLanguageName(langA)} ↔ ${getLanguageName(langB)}`,
                    sections: turns.map((t) => ({
                      heading: `Співрозмовник ${t.speaker} · ${t.timestamp}`,
                      body: `${t.original}\n→ ${t.translated}`,
                    })),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>A4 / PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onDraftChange((prev) => ({ ...prev, turns: [] }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Очистити</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Панель доступу до мікрофона */}
      <div className="atelier-card px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600">
          <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
          <span>
            Мікрофон для диктування:{' '}
            <strong className="text-slate-900">
              {micState === 'granted'
                ? 'Доступ надано'
                : micState === 'revoked'
                  ? 'Доступ скасовано'
                  : micState === 'denied'
                    ? 'Заблоковано браузером'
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

      {(notice || micStatusNote) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          {notice || micStatusNote}
        </div>
      )}

      {/* Дві панелі співрозмовників */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          className="atelier-card p-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendTurn('A');
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-indigo-700">
              Співрозмовник А
            </span>
            <select
              aria-label="Мова співрозмовника А"
              value={langA}
              onChange={(e) =>
                onDraftChange((prev) => ({ ...prev, langA: e.target.value }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {ALL_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={inputA}
              onChange={(e) => setInputA(e.target.value)}
              placeholder={`Репліка (${getLanguageName(langA)})…`}
              disabled={busySpeaker === 'A'}
              className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleVoiceDictate('A')}
              disabled={
                (listeningSpeaker !== null && listeningSpeaker !== 'A') ||
                busySpeaker !== null
              }
              aria-label="Диктувати для співрозмовника А"
              className={`rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer shrink-0 ${
                listeningSpeaker === 'A'
                  ? 'border-rose-300 bg-rose-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {listeningSpeaker === 'A' ? (
                <Square className="h-4 w-4 fill-current" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
            <button
              type="submit"
              disabled={!inputA.trim() || busySpeaker !== null}
              aria-label="Надіслати репліку А"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Перекласти</span>
            </button>
          </div>
        </form>

        <form
          className="atelier-card p-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendTurn('B');
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-teal-700">
              Співрозмовник Б
            </span>
            <select
              aria-label="Мова співрозмовника Б"
              value={langB}
              onChange={(e) =>
                onDraftChange((prev) => ({ ...prev, langB: e.target.value }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {ALL_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={inputB}
              onChange={(e) => setInputB(e.target.value)}
              placeholder={`Репліка (${getLanguageName(langB)})…`}
              disabled={busySpeaker === 'B'}
              className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleVoiceDictate('B')}
              disabled={
                (listeningSpeaker !== null && listeningSpeaker !== 'B') ||
                busySpeaker !== null
              }
              aria-label="Диктувати для співрозмовника Б"
              className={`rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer shrink-0 ${
                listeningSpeaker === 'B'
                  ? 'border-rose-300 bg-rose-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {listeningSpeaker === 'B' ? (
                <Square className="h-4 w-4 fill-current" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
            <button
              type="submit"
              disabled={!inputB.trim() || busySpeaker !== null}
              aria-label="Надіслати репліку Б"
              className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Перекласти</span>
            </button>
          </div>
        </form>
      </div>

      {/* Стрічка реплік діалогу */}
      <div className="atelier-card p-5">
        {turns.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Надішліть репліку від Співрозмовника А або Б, щоб розпочати
            двосторонній діалог.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-wrap sm:flex-nowrap items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        turn.speaker === 'A'
                          ? 'text-indigo-700'
                          : 'text-teal-700'
                      }`}
                    >
                      Співрозмовник {turn.speaker}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {getLanguageName(turn.sourceLang)} →{' '}
                      {getLanguageName(turn.targetLang)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {turn.timestamp}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 break-words">
                    {turn.original}
                  </p>
                  <p className="text-base font-medium text-slate-900 break-words">
                    {turn.translated}
                  </p>
                </div>

                <SpeakControls
                  text={turn.translated}
                  lang={turn.targetLang}
                  variant="subtle"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
