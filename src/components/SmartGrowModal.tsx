import { useState, useEffect, useCallback, useRef } from 'react';
import { BookOpen, Lightbulb, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { analyzeWithSmartGrow } from '../services/studioApi';
import {
  parseSmartGrowFallbackText,
  type SmartGrowStructuredResponse,
} from '../utils/smartGrowFormat';

interface SmartGrowModalProps {
  visible: boolean;
  onClose: () => void;
  contextText: string;
  targetLanguage: string;
}

interface ChatEntry {
  role: 'assistant' | 'user';
  text: string;
  structured?: SmartGrowStructuredResponse;
}

export function SmartGrowModal({
  visible,
  onClose,
  contextText,
  targetLanguage,
}: SmartGrowModalProps) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const lastContextRef = useRef<string>('');

  const runPrompt = useCallback(
    async (
      promptToUse: string,
      isInitial: boolean,
      currentHistory: ChatEntry[]
    ) => {
      if (!promptToUse.trim()) {
        setErrorMsg('Будь ласка, введіть запитання.');
        return;
      }

      setErrorMsg('');
      setLoading(true);
      if (!isInitial) {
        setMessages((prev) => [...prev, { role: 'user', text: promptToUse }]);
        setQuestion('');
      }

      try {
        const result = await analyzeWithSmartGrow({
          userPrompt: promptToUse,
          recognizedTextContext: contextText,
          targetLanguage,
          history: isInitial
            ? []
            : currentHistory.map((m) => ({ role: m.role, text: m.text })),
        });
        const structured =
          result.structured ?? parseSmartGrowFallbackText(result.response);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: result.response, structured },
        ]);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Помилка запиту до асистента.'
        );
      } finally {
        setLoading(false);
      }
    },
    [contextText, targetLanguage]
  );

  const startInitialAnalysis = useCallback(() => {
    const initialPrompt = `Розкрий наведений текст для читача, який вивчає мову (${targetLanguage}):
- ключові слова та доречні живі синоніми;
- стилістичні нюанси або фразеологізми, якщо вони є;
- практичні граматичні деталі, на які варто звернути увагу.

Пояснюй живою літературною українською мовою без шаблонних вступів і без символів розмітки.`;
    setMessages([]);
    void runPrompt(initialPrompt, true, []);
  }, [runPrompt, targetLanguage]);

  useEffect(() => {
    if (!visible || !contextText.trim()) return;
    const contextKey = `${targetLanguage}::${contextText}`;
    if (lastContextRef.current !== contextKey) {
      lastContextRef.current = contextKey;
      startInitialAnalysis();
    }
  }, [visible, contextText, targetLanguage, startInitialAnalysis]);

  if (!visible) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={!loading ? onClose : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="smartgrow-modal-title"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xl flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="smartgrow-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                SmartGrow Асистент
              </h2>
              <p className="text-xs text-slate-500">
                Багатоходовий розбір лексики, ідіом і граматики зі збереженням
                контексту
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={startInitialAnalysis}
              disabled={loading}
              title="Почати аналіз заново"
              aria-label="Скинути чат асистента"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Закрити асистента"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto space-y-4 pr-1">
          {messages.length === 0 && loading && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              Аналізуємо текст і підбираємо ключові слова…
            </div>
          )}

          {messages.map((msg, idx) => {
            if (msg.role === 'user') {
              return (
                <div
                  key={idx}
                  className="rounded-xl p-3.5 text-sm leading-relaxed bg-indigo-600 text-white ml-8 sm:ml-14"
                >
                  {msg.text}
                </div>
              );
            }

            const structured =
              msg.structured ?? parseSmartGrowFallbackText(msg.text);

            return (
              <div key={idx} className="space-y-2.5">
                <div className="flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-900">
                  <BookOpen className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>{structured.sectionTitle}</span>
                </div>

                <div className="space-y-2.5">
                  {structured.cards.map((card) => (
                    <article
                      key={`${idx}-${card.index}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/55 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 font-mono text-xs font-semibold text-indigo-700 shrink-0 tabular-nums">
                            {card.index}
                          </span>
                          <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                            {card.title}
                          </h3>
                        </div>
                        {card.badge && (
                          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0">
                            {card.badge}
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-700 leading-relaxed">
                        {card.body}
                      </p>

                      {card.insightText && (
                        <div className="rounded-lg border border-slate-200 border-l-4 border-l-teal-600 bg-white px-3 py-2 text-xs text-slate-700 leading-relaxed flex items-start gap-2">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <div>
                            <strong className="text-slate-900">
                              {card.insightLabel || 'Мовне пояснення'}:
                            </strong>{' '}
                            <span>{card.insightText}</span>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <form
          className="mt-4 pt-3 border-t border-slate-200 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void runPrompt(question, false, messages);
          }}
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Уточніть про слово, синонім або правило…"
            disabled={loading}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? 'Обробка…' : 'Запитати'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
