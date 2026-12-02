import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  FileSpreadsheet,
  GraduationCap,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import {
  cardsToCsv,
  type FlashcardItem,
  type TranslationRecord,
} from '../utils/backup';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SmartGrowModal } from './SmartGrowModal';
import { SpeakControls } from './SpeakControls';

interface LibraryStudioProps {
  history: TranslationRecord[];
  flashcards: FlashcardItem[];
  onToggleFavorite: (id: string) => void;
  onDeleteRecord: (id: string) => void;
  onOpenInTranslator: (record: TranslationRecord) => void;
  onAddFlashcard: (
    card: Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>
  ) => void;
  onUpdateFlashcard: (
    id: string,
    patch: Partial<Pick<FlashcardItem, 'term' | 'translation' | 'example'>>
  ) => void;
  onToggleCardMastered: (id: string) => void;
  onDeleteCard: (id: string) => void;
  onOpenPrintPreview: (doc: PrintableDocumentData) => void;
}

type HistoryFilter =
  | 'all'
  | 'favorites'
  | 'translate'
  | 'lecture'
  | 'camera'
  | 'dialogue'
  | 'video';

const MODE_LABELS: Record<TranslationRecord['mode'], string> = {
  translate: 'Переклад',
  lecture: 'Лекція',
  camera: 'Камера OCR',
  dialogue: 'Діалог',
  video: 'Відео / Субтитри',
};

export function LibraryStudio({
  history,
  flashcards,
  onToggleFavorite,
  onDeleteRecord,
  onOpenInTranslator,
  onAddFlashcard,
  onUpdateFlashcard,
  onToggleCardMastered,
  onDeleteCard,
  onOpenPrintPreview,
}: LibraryStudioProps) {
  const [subTab, setSubTab] = useState<'history' | 'flashcards'>('history');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [flippedCardIds, setFlippedCardIds] = useState<Record<string, boolean>>(
    {}
  );

  // SmartGrow прямо з запису Історії
  const [smartGrowRecord, setSmartGrowRecord] =
    useState<TranslationRecord | null>(null);

  // Додавання та редагування карток слів
  const [showNewCardForm, setShowNewCardForm] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newTranslation, setNewTranslation] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newSourceLang, setNewSourceLang] = useState('en');
  const [newTargetLang, setNewTargetLang] = useState('uk');

  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [editExample, setEditExample] = useState('');

  // Режим швидкого тесту
  const [quizActive, setQuizActive] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === 'favorites' && !item.favorite) return false;
      if (
        filter !== 'all' &&
        filter !== 'favorites' &&
        item.mode !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.sourceText.toLowerCase().includes(q) ||
        item.translatedText.toLowerCase().includes(q)
      );
    });
  }, [history, filter, searchQuery]);

  const quizDeck = useMemo(() => {
    const unmastered = flashcards.filter((c) => !c.mastered);
    return unmastered.length > 0 ? unmastered : flashcards;
  }, [flashcards]);

  const currentQuizCard =
    quizActive && quizDeck.length > 0
      ? quizDeck[quizIndex % quizDeck.length]
      : null;

  const masteredCount = flashcards.filter((c) => c.mastered).length;

  const handleExportCsv = () => {
    const csv = cardsToCsv(flashcards);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `linguascribe-flashcards-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim() || !newTranslation.trim()) return;
    onAddFlashcard({
      term: newTerm.trim(),
      translation: newTranslation.trim(),
      example: newExample.trim(),
      sourceLang: newSourceLang,
      targetLang: newTargetLang,
    });
    setNewTerm('');
    setNewTranslation('');
    setNewExample('');
    setShowNewCardForm(false);
  };

  const startEditingCard = (card: FlashcardItem) => {
    setEditingCardId(card.id);
    setEditTerm(card.term);
    setEditTranslation(card.translation);
    setEditExample(card.example);
  };

  const handleSaveCardEdit = (id: string) => {
    if (!editTerm.trim() || !editTranslation.trim()) return;
    onUpdateFlashcard(id, {
      term: editTerm.trim(),
      translation: editTranslation.trim(),
      example: editExample.trim(),
    });
    setEditingCardId(null);
  };

  const startQuiz = () => {
    setQuizActive(true);
    setQuizIndex(0);
    setQuizRevealed(false);
    setQuizCorrectCount(0);
    setQuizAnsweredCount(0);
  };

  const answerQuiz = (known: boolean) => {
    if (!currentQuizCard) return;
    if (known && !currentQuizCard.mastered) {
      onToggleCardMastered(currentQuizCard.id);
    }
    setQuizAnsweredCount((c) => c + 1);
    if (known) setQuizCorrectCount((c) => c + 1);
    setQuizRevealed(false);
    setQuizIndex((i) => i + 1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Словник, історія та картки
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Пошук збережених перекладів, повернення в перекладач, створення й
            тестування карток слів
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Історія ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('flashcards')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'flashcards'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Картки слів ({flashcards.length})
          </button>
        </div>
      </div>

      {subTab === 'history' ? (
        <div className="space-y-4">
          <div className="atelier-card p-4 space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Пошук за оригіналом або перекладом…"
                aria-label="Пошук в історії"
                className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'Усі'],
                  ['favorites', 'Вибране'],
                  ['translate', 'Переклади'],
                  ['lecture', 'Лекції'],
                  ['camera', 'Камера'],
                  ['dialogue', 'Діалоги'],
                  ['video', 'Відео'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filter === id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="atelier-card p-10 text-center text-sm text-slate-500">
              Записів за обраним фільтром поки немає. Перекладіть текст або
              запустіть демо-лекцію.
            </div>
          ) : (
            <div className="atelier-card divide-y divide-slate-100">
              {filteredHistory.map((item) => (
                <div key={item.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-indigo-700">
                        {MODE_LABELS[item.mode]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {getLanguageName(item.sourceLang)} →{' '}
                        {getLanguageName(item.targetLang)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAt).toLocaleDateString('uk-UA')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenInTranslator(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer whitespace-nowrap"
                        title="Відкрити цей текст у перекладачі"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        <span>У перекладач</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSmartGrowRecord(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>SmartGrow</span>
                      </button>

                      <SpeakControls
                        text={item.translatedText}
                        lang={item.targetLang}
                        variant="subtle"
                      />

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(item.id)}
                        aria-label={
                          item.favorite
                            ? 'Прибрати з вибраного'
                            : 'Додати у вибране'
                        }
                        className={`rounded-lg p-1.5 cursor-pointer ${
                          item.favorite
                            ? 'text-amber-500 bg-amber-50'
                            : 'text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <Bookmark className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPrintPreview({
                            title: `Запис · ${MODE_LABELS[item.mode]}`,
                            subtitle: `${getLanguageName(item.sourceLang)} → ${getLanguageName(item.targetLang)}`,
                            sections: [
                              { heading: 'Оригінал', body: item.sourceText },
                              {
                                heading: 'Переклад',
                                body: item.translatedText,
                              },
                              ...(item.summary
                                ? [{ heading: 'Резюме', body: item.summary }]
                                : []),
                            ],
                          })
                        }
                        aria-label="Друкувати запис у A4"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(item.id)}
                        aria-label="Видалити запис"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 break-words">
                    {item.sourceText}
                  </p>
                  <p className="text-base font-medium text-slate-900 break-words">
                    {item.translatedText}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="atelier-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-700">
              Вивчено карток:{' '}
              <span className="font-mono font-semibold text-teal-700 tabular-nums">
                {masteredCount} / {flashcards.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewCardForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Нова картка</span>
              </button>

              {flashcards.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      quizActive ? setQuizActive(false) : startQuiz()
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      quizActive
                        ? 'bg-slate-900 text-white'
                        : 'bg-teal-700 text-white hover:bg-teal-800'
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>{quizActive ? 'Завершити тест' : 'Швидкий тест'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" />
                    <span>Експорт CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenPrintPreview({
                        title: 'Навчальний словник карток',
                        subtitle: `Всього карток: ${flashcards.length}`,
                        sections: flashcards.map((c) => ({
                          heading: `${c.term} (${getLanguageName(c.sourceLang)} → ${getLanguageName(c.targetLang)})`,
                          body: `${c.translation}${c.example ? `\nПриклад: ${c.example}` : ''}`,
                        })),
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>A4 / PDF</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {showNewCardForm && (
            <form
              onSubmit={handleCreateCard}
              className="atelier-card p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Додати нову картку слів
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNewCardForm(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Скасувати
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  aria-label="Мова терміна"
                  value={newSourceLang}
                  onChange={(e) => setNewSourceLang(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {ALL_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Мова перекладу картки"
                  value={newTargetLang}
                  onChange={(e) => setNewTargetLang(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {ALL_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={newTerm}
                  onChange={(e) => setNewTerm(e.target.value)}
                  placeholder="Слово або термін"
                  aria-label="Нове слово"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newTranslation}
                  onChange={(e) => setNewTranslation(e.target.value)}
                  placeholder="Переклад"
                  aria-label="Переклад нового слова"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={newExample}
                onChange={(e) => setNewExample(e.target.value)}
                placeholder="Приклад речення (необов’язково)"
                aria-label="Приклад речення"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Створити картку
                </button>
              </div>
            </form>
          )}

          {quizActive && currentQuizCard && (
            <div className="atelier-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-indigo-700">
                  Швидкий тест повторення ·{' '}
                  {getLanguageName(currentQuizCard.sourceLang)} →{' '}
                  {getLanguageName(currentQuizCard.targetLang)}
                </span>
                <span className="font-mono tabular-nums">
                  Правильно: {quizCorrectCount} / {quizAnsweredCount}
                </span>
              </div>

              <div className="py-4 text-center space-y-2">
                <div className="text-2xl font-semibold text-slate-900">
                  {currentQuizCard.term}
                </div>
                {quizRevealed && (
                  <div className="space-y-1 pt-2">
                    <div className="text-lg font-medium text-teal-700">
                      {currentQuizCard.translation}
                    </div>
                    {currentQuizCard.example && (
                      <p className="text-xs text-slate-600">
                        {currentQuizCard.example}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <SpeakControls
                  text={currentQuizCard.term}
                  lang={currentQuizCard.sourceLang}
                  variant="subtle"
                />
                {!quizRevealed ? (
                  <button
                    type="button"
                    onClick={() => setQuizRevealed(true)}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    Показати переклад
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => answerQuiz(false)}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Ще повторити
                    </button>
                    <button
                      type="button"
                      onClick={() => answerQuiz(true)}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Пам’ятаю (вивчено)
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {flashcards.length === 0 ? (
            <div className="atelier-card p-10 text-center text-sm text-slate-500">
              Карток слів поки немає. Створіть власну картку кнопкою «Нова
              картка» або збережіть слова після аналізу лекції чи перекладу.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {flashcards.map((card) => {
                const flipped = Boolean(flippedCardIds[card.id]);
                const isEditing = editingCardId === card.id;

                return (
                  <div
                    key={card.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
                      card.mastered
                        ? 'border-teal-200 bg-teal-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={editTerm}
                          onChange={(e) => setEditTerm(e.target.value)}
                          aria-label="Редагувати слово"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                        />
                        <input
                          type="text"
                          value={editTranslation}
                          onChange={(e) => setEditTranslation(e.target.value)}
                          aria-label="Редагувати переклад"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                        />
                        <input
                          type="text"
                          value={editExample}
                          onChange={(e) => setEditExample(e.target.value)}
                          placeholder="Приклад"
                          aria-label="Редагувати приклад"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                        />
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 cursor-pointer"
                          >
                            Скасувати
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveCardEdit(card.id)}
                            className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                          >
                            Зберегти
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span>
                              {getLanguageName(card.sourceLang)} →{' '}
                              {getLanguageName(card.targetLang)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditingCard(card)}
                                aria-label={`Редагувати картку ${card.term}`}
                                className="rounded p-1 text-slate-400 hover:text-indigo-700 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCard(card.id)}
                                aria-label={`Видалити картку ${card.term}`}
                                className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-4 min-h-[76px]">
                            <div className="text-lg font-semibold text-slate-900">
                              {flipped ? card.translation : card.term}
                            </div>
                            {flipped && card.example && (
                              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                                {card.example}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setFlippedCardIds((prev) => ({
                                ...prev,
                                [card.id]: !prev[card.id],
                              }))
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                            <span>{flipped ? 'Слово' : 'Переклад'}</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <SpeakControls
                              text={flipped ? card.translation : card.term}
                              lang={flipped ? card.targetLang : card.sourceLang}
                              label=""
                              variant="subtle"
                            />
                            <button
                              type="button"
                              onClick={() => onToggleCardMastered(card.id)}
                              aria-label={`Позначити картку ${card.term} як вивчену`}
                              className={`rounded-lg p-1.5 cursor-pointer ${
                                card.mastered
                                  ? 'text-teal-700 bg-teal-100'
                                  : 'text-slate-400 hover:bg-slate-100'
                              }`}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <SmartGrowModal
        visible={Boolean(smartGrowRecord)}
        onClose={() => setSmartGrowRecord(null)}
        contextText={
          smartGrowRecord
            ? `Оригінальний текст: "${smartGrowRecord.sourceText}"\nПереклад: "${smartGrowRecord.translatedText}"`
            : ''
        }
        targetLanguage={smartGrowRecord?.targetLang || 'uk'}
      />
    </div>
  );
}
