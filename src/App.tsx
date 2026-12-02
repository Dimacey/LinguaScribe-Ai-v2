import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Camera,
  Database,
  Film,
  History,
  KeyRound,
  Languages,
  MessagesSquare,
  Mic,
  Shield,
  Volume2,
  X,
} from 'lucide-react';
import ClassicApp from './classic/ClassicApp';
import { ApiKeyModal } from './components/ApiKeyModal';
import { CameraOcrStudio } from './components/CameraOcrStudio';
import { DataBackupModal } from './components/DataBackupModal';
import { DialogueStudio } from './components/DialogueStudio';
import { LectureStudio } from './components/LectureStudio';
import { LibraryStudio } from './components/LibraryStudio';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  PrintPreviewModal,
  type PrintableDocumentData,
} from './components/PrintPreviewModal';
import { PrivacyModal } from './components/PrivacyModal';
import { TranslatorStudio } from './components/TranslatorStudio';
import { VideoSubtitlesStudio } from './components/VideoSubtitlesStudio';
import { VoiceSettingsModal } from './components/VoiceSettingsModal';
import {
  clearStoredDeveloperToken,
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  syncDeveloperTokenFromLocation,
} from './services/authFetch';
import {
  fetchAiPolicy,
  fetchHealthStatus,
  subscribeAiProvider,
  trackTabView,
  type AiPolicyInfo,
  type HealthStatus,
} from './services/studioApi';
import {
  clearTtsNotice,
  getTtsSnapshot,
  setTtsEngineMode,
  setTtsGeminiAvailability,
  speakWithPauses,
  stopSpeaking,
  subscribeTtsSnapshot,
  updateTtsPreferences,
  type TtsStatusSnapshot,
} from './services/tts';
import {
  subscribeDriveAuth,
  type DriveAuthSnapshot,
} from './services/googleDriveSync';
import { shouldShowByokPrompt } from './utils/developerAccess';
import type {
  CameraDraft,
  DialogueDraft,
  LectureDraft,
  StudioDrafts,
  StudioTab,
  TranslatorDraft,
  VideoDraft,
} from './types/studio';
import type {
  FlashcardItem,
  LinguaBackupPayload,
  TranslationRecord,
} from './utils/backup';
import { mergeBackupPayloads } from './utils/backupMerge';

type AppVersion = 'v2' | 'v1';

const STORAGE_KEY = 'linguascribe_v2_state';
const ONBOARDING_KEY = 'linguascribe_onboarding_seen_v1';

interface StoredStudioState {
  activeTab: StudioTab;
  preferences: {
    defaultFromLang: string;
    defaultToLang: string;
    defaultTone: string;
  };
  history: TranslationRecord[];
  flashcards: FlashcardItem[];
  drafts: StudioDrafts;
}

function createDefaultDrafts(
  fromLang = 'en',
  toLang = 'uk',
  tone = 'neutral'
): StudioDrafts {
  const safeLectureFrom = fromLang === 'auto' ? 'uk' : fromLang;
  const safeDialogueA = fromLang === 'auto' ? 'uk' : fromLang;
  const safeDialogueB = toLang === safeDialogueA ? 'en' : toLang;

  return {
    translator: {
      sourceLang: fromLang,
      targetLang: toLang,
      tone,
      sourceText: '',
      translatedText: '',
    },
    lecture: {
      sourceLang: safeLectureFrom,
      targetLang: toLang,
      transcript: '',
      translatedText: '',
      summary: '',
      generatedCards: [],
      cardsSaved: false,
    },
    camera: {
      sourceLang: 'auto',
      targetLang: toLang,
      viewportPreset: '16:9',
      facingMode: 'environment',
      selectedDeviceId: '',
      capturedPhotoUrl: null,
      recognizedText: '',
      translatedText: '',
    },
    dialogue: {
      langA: safeDialogueA,
      langB: safeDialogueB,
      autoSpeak: true,
      turns: [],
    },
    video: {
      sourceLang: 'auto',
      targetLang: toLang,
      displayMode: 'bilingual',
      activeProjectId: null,
      recentProjects: [],
    },
  };
}

function createDefaultState(): StoredStudioState {
  return {
    activeTab: 'translate',
    preferences: {
      defaultFromLang: 'en',
      defaultToLang: 'uk',
      defaultTone: 'neutral',
    },
    history: [],
    flashcards: [],
    drafts: createDefaultDrafts('en', 'uk', 'neutral'),
  };
}

function loadStudioState(): StoredStudioState {
  const fallback = createDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredStudioState>;
    const prefs = {
      defaultFromLang: parsed.preferences?.defaultFromLang || 'en',
      defaultToLang: parsed.preferences?.defaultToLang || 'uk',
      defaultTone: parsed.preferences?.defaultTone || 'neutral',
    };
    const baseDrafts = createDefaultDrafts(
      prefs.defaultFromLang,
      prefs.defaultToLang,
      prefs.defaultTone
    );

    const parsedTab = parsed.activeTab;
    const activeTab: StudioTab =
      parsedTab === 'lecture' ||
      parsedTab === 'camera' ||
      parsedTab === 'dialogue' ||
      parsedTab === 'video' ||
      parsedTab === 'library'
        ? parsedTab
        : 'translate';

    return {
      activeTab,
      preferences: prefs,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
      drafts: {
        translator: {
          ...baseDrafts.translator,
          ...(parsed.drafts?.translator || {}),
        },
        lecture: {
          ...baseDrafts.lecture,
          ...(parsed.drafts?.lecture || {}),
          generatedCards: Array.isArray(parsed.drafts?.lecture?.generatedCards)
            ? parsed.drafts.lecture.generatedCards
            : [],
        },
        camera: {
          ...baseDrafts.camera,
          ...(parsed.drafts?.camera || {}),
        },
        dialogue: {
          ...baseDrafts.dialogue,
          ...(parsed.drafts?.dialogue || {}),
          turns: Array.isArray(parsed.drafts?.dialogue?.turns)
            ? parsed.drafts.dialogue.turns
            : [],
        },
        video: {
          ...baseDrafts.video,
          ...(parsed.drafts?.video || {}),
          recentProjects: Array.isArray(parsed.drafts?.video?.recentProjects)
            ? parsed.drafts.video.recentProjects
            : [],
        },
      },
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [appVersion, setAppVersion] = useState<AppVersion>('v2');
  const [studioState, setStudioState] = useState<StoredStudioState>(() =>
    loadStudioState()
  );

  const [aiPolicy, setAiPolicy] = useState<AiPolicyInfo | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [lastAiProvider, setLastAiProvider] = useState<string | undefined>(
    undefined
  );
  const [byokBannerDismissed, setByokBannerDismissed] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [ttsSnapshot, setTtsSnapshot] = useState<TtsStatusSnapshot>(() =>
    getTtsSnapshot()
  );
  const [driveAuth, setDriveAuth] = useState<DriveAuthSnapshot | null>(null);
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(studioState));
    } catch {
      try {
        const trimmed: StoredStudioState = {
          ...studioState,
          drafts: {
            ...studioState.drafts,
            camera: {
              ...studioState.drafts.camera,
              capturedPhotoUrl: null,
            },
          },
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Ігноруємо помилку переповнення сховища
      }
    }
  }, [studioState]);

  useEffect(() => {
    const refreshPolicy = () => {
      syncDeveloperTokenFromLocation();
      void fetchAiPolicy()
        .then((policy) => setAiPolicy(policy))
        .catch(() => undefined);
      void fetchHealthStatus()
        .then((health) => setHealthStatus(health))
        .catch(() => undefined);
    };

    refreshPolicy();
    window.addEventListener('hashchange', refreshPolicy);
    const unsubscribeProvider = subscribeAiProvider((provider) => {
      setLastAiProvider(provider);
      if (provider === 'guest_strict_offline') {
        setByokBannerDismissed(false);
      }
    });
    const unsubscribeTts = subscribeTtsSnapshot(setTtsSnapshot);
    const unsubscribeDrive = subscribeDriveAuth(setDriveAuth);
    return () => {
      window.removeEventListener('hashchange', refreshPolicy);
      unsubscribeProvider();
      unsubscribeTts();
      unsubscribeDrive();
    };
  }, []);

  useEffect(() => {
    setTtsGeminiAvailability(Boolean(aiPolicy?.geminiEnabled));
  }, [aiPolicy?.geminiEnabled]);

  const dismissOnboarding = useCallback(() => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // Ігноруємо
    }
  }, []);

  useEffect(() => {
    if (appVersion === 'v1') {
      trackTabView('classic-v1');
    } else {
      trackTabView(studioState.activeTab);
    }
  }, [appVersion, studioState.activeTab]);

  const setActiveTab = useCallback((tab: StudioTab) => {
    setStudioState((prev) => ({ ...prev, activeTab: tab }));
  }, []);

  const updateTranslatorDraft = useCallback(
    (updater: (prev: TranslatorDraft) => TranslatorDraft) => {
      setStudioState((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          translator: updater(prev.drafts.translator),
        },
      }));
    },
    []
  );

  const updateLectureDraft = useCallback(
    (updater: (prev: LectureDraft) => LectureDraft) => {
      setStudioState((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          lecture: updater(prev.drafts.lecture),
        },
      }));
    },
    []
  );

  const updateCameraDraft = useCallback(
    (updater: (prev: CameraDraft) => CameraDraft) => {
      setStudioState((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          camera: updater(prev.drafts.camera),
        },
      }));
    },
    []
  );

  const updateDialogueDraft = useCallback(
    (updater: (prev: DialogueDraft) => DialogueDraft) => {
      setStudioState((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          dialogue: updater(prev.drafts.dialogue),
        },
      }));
    },
    []
  );

  const updateVideoDraft = useCallback(
    (updater: (prev: VideoDraft) => VideoDraft) => {
      setStudioState((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          video: updater(prev.drafts.video),
        },
      }));
    },
    []
  );

  const handleSaveDefaultPreferences = useCallback(
    (defaultFromLang: string, defaultToLang: string, defaultTone: string) => {
      setStudioState((prev) => ({
        ...prev,
        preferences: {
          defaultFromLang,
          defaultToLang,
          defaultTone,
        },
      }));
    },
    []
  );

  const handleSaveRecord = useCallback(
    (record: Omit<TranslationRecord, 'id' | 'createdAt'>) => {
      const next: TranslationRecord = {
        ...record,
        id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      setStudioState((prev) => ({
        ...prev,
        history: [next, ...prev.history].slice(0, 200),
      }));
    },
    []
  );

  const handleAddFlashcards = useCallback(
    (cards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>) => {
      if (cards.length === 0) return;
      setStudioState((prev) => {
        const existingTerms = new Set(
          prev.flashcards.map((c) => c.term.trim().toLowerCase())
        );
        const fresh: FlashcardItem[] = cards
          .filter((c) => !existingTerms.has(c.term.trim().toLowerCase()))
          .map((c, idx) => ({
            ...c,
            id: `card-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            mastered: false,
            createdAt: new Date().toISOString(),
          }));
        return {
          ...prev,
          flashcards: [...fresh, ...prev.flashcards].slice(0, 400),
        };
      });
    },
    []
  );

  const handleUpdateFlashcard = useCallback(
    (
      id: string,
      patch: Partial<Pick<FlashcardItem, 'term' | 'translation' | 'example'>>
    ) => {
      setStudioState((prev) => ({
        ...prev,
        flashcards: prev.flashcards.map((card) =>
          card.id === id ? { ...card, ...patch } : card
        ),
      }));
    },
    []
  );

  const handleToggleFavorite = useCallback((id: string) => {
    setStudioState((prev) => ({
      ...prev,
      history: prev.history.map((item) =>
        item.id === id ? { ...item, favorite: !item.favorite } : item
      ),
    }));
  }, []);

  const handleDeleteRecord = useCallback((id: string) => {
    setStudioState((prev) => ({
      ...prev,
      history: prev.history.filter((item) => item.id !== id),
    }));
  }, []);

  const handleToggleCardMastered = useCallback((id: string) => {
    setStudioState((prev) => ({
      ...prev,
      flashcards: prev.flashcards.map((card) =>
        card.id === id ? { ...card, mastered: !card.mastered } : card
      ),
    }));
  }, []);

  const handleDeleteCard = useCallback((id: string) => {
    setStudioState((prev) => ({
      ...prev,
      flashcards: prev.flashcards.filter((card) => card.id !== id),
    }));
  }, []);

  const handleOpenInTranslator = useCallback((record: TranslationRecord) => {
    setStudioState((prev) => ({
      ...prev,
      activeTab: 'translate',
      drafts: {
        ...prev.drafts,
        translator: {
          sourceLang: record.sourceLang || 'auto',
          targetLang: record.targetLang || 'uk',
          tone: record.tone || 'neutral',
          sourceText: record.sourceText,
          translatedText: record.translatedText,
        },
      },
    }));
  }, []);

  const handleRestoreBackup = useCallback(
    (payload: LinguaBackupPayload, mode: 'merge' | 'replace') => {
      setStudioState((prev) => {
        const nextData = mergeBackupPayloads(
          {
            preferences: prev.preferences,
            history: prev.history,
            flashcards: prev.flashcards,
          },
          payload,
          mode
        );

        if (mode === 'replace') {
          return {
            activeTab: prev.activeTab,
            preferences: nextData.preferences,
            history: nextData.history,
            flashcards: nextData.flashcards,
            drafts: createDefaultDrafts(
              nextData.preferences.defaultFromLang,
              nextData.preferences.defaultToLang,
              nextData.preferences.defaultTone
            ),
          };
        }

        return {
          ...prev,
          preferences: nextData.preferences,
          history: nextData.history,
          flashcards: nextData.flashcards,
        };
      });
    },
    []
  );

  const handleClearAllLocalData = useCallback(() => {
    stopSpeaking();
    clearStoredGeminiApiKey();
    clearStoredDeveloperToken();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ігноруємо
    }
    setStudioState(createDefaultState());
    setLastAiProvider(undefined);
    void fetchAiPolicy()
      .then((policy) => setAiPolicy(policy))
      .catch(() => undefined);
    void fetchHealthStatus()
      .then((health) => setHealthStatus(health))
      .catch(() => undefined);
  }, []);

  const currentBackup = useMemo<LinguaBackupPayload>(
    () => ({
      version: 2,
      exportedAt: new Date().toISOString(),
      preferences: studioState.preferences,
      history: studioState.history,
      flashcards: studioState.flashcards,
    }),
    [studioState.preferences, studioState.history, studioState.flashcards]
  );

  const navItems: Array<{
    id: StudioTab;
    label: string;
    icon: typeof Languages;
    count?: number;
  }> = [
    { id: 'translate', label: 'Перекладач', icon: Languages },
    { id: 'lecture', label: 'Лекція', icon: Mic },
    { id: 'camera', label: 'Камера', icon: Camera },
    { id: 'dialogue', label: 'Діалог', icon: MessagesSquare },
    { id: 'video', label: 'Відео', icon: Film },
    {
      id: 'library',
      label: 'Словник',
      icon: BookMarked,
      count: studioState.history.length + studioState.flashcards.length,
    },
  ];

  const showByokBanner =
    !byokBannerDismissed &&
    shouldShowByokPrompt({
      guestStrictMode:
        healthStatus?.guestStrictMode ?? aiPolicy?.guestStrictMode,
      devAutoUnlock: healthStatus?.devAutoUnlock ?? aiPolicy?.devAutoUnlock,
      hasStoredKey: Boolean(getStoredGeminiApiKey().trim()),
      isDeveloperAuthorized:
        aiPolicy?.mode === 'developer' || aiPolicy?.mode === 'dev-server',
      lastProvider: lastAiProvider,
    });

  const keyLabel =
    aiPolicy?.mode === 'byok'
      ? 'BYOK активний'
      : aiPolicy?.mode === 'dev-server' || aiPolicy?.mode === 'developer'
        ? 'Gemini (Dev)'
        : 'Ключ Gemini';

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa] text-slate-900">
      <header className="no-print sm:sticky sm:top-0 z-30 bg-slate-950 text-white border-b border-slate-800 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Ліва зона: логотип та назва */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/icon.svg"
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg shrink-0"
            />
            <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-white whitespace-nowrap">
              LinguaScribe AI
            </span>
          </div>

          {/* Права зона: версія, бекап, ключ Gemini, PWA */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div
              role="group"
              aria-label="Вибір версії інтерфейсу"
              className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setAppVersion('v2')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  appVersion === 'v2'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Версія 2
              </button>
              <button
                type="button"
                onClick={() => setAppVersion('v1')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  appVersion === 'v1'
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Класична v1
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsBackupModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                driveAuth?.hasAccessToken
                  ? 'border-teal-500/50 bg-teal-500/20 text-teal-100 hover:bg-teal-500/30'
                  : 'border-slate-700/80 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
              title="Експорт JSON і синхронізація з Google Drive"
            >
              <Database className="h-3.5 w-3.5 text-teal-400" />
              <span>
                {driveAuth?.hasAccessToken ? 'Бекап · Drive' : 'Бекап'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsVoiceModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ttsSnapshot.activeEngine === 'gemini'
                  ? 'border-teal-500/50 bg-teal-500/20 text-teal-100 hover:bg-teal-500/30'
                  : 'border-slate-700/80 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
              title="Налаштування озвучення (Gemini HD або голос браузера)"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>
                {ttsSnapshot.activeEngine === 'gemini'
                  ? 'Голос: Gemini HD'
                  : 'Голос: Браузер'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsKeyModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                aiPolicy?.geminiEnabled
                  ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/30'
                  : 'border-slate-700/80 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
              title="Налаштування API-ключа Gemini (BYOK)"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{keyLabel}</span>
            </button>

            <PWAInstallButton />
          </div>
        </div>

        {/* Панель вкладок версії v2 */}
        {appVersion === 'v2' && (
          <nav
            aria-label="Основні розділи LinguaScribe AI v2"
            className="border-t border-slate-800/90 bg-slate-900/95"
          >
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = studioState.activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span>{item.label}</span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive ? 'text-indigo-100' : 'text-slate-400'
                        }`}
                      >
                        · {item.count}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className="ml-auto hidden md:inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-teal-300 whitespace-nowrap cursor-pointer"
              >
                <History className="h-3.5 w-3.5" />
                <span>
                  Збережено записів:{' '}
                  <strong className="font-mono text-slate-200 tabular-nums">
                    {studioState.history.length}
                  </strong>
                </span>
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 w-full">
        {appVersion === 'v2' && showByokBanner && (
          <div className="no-print border-b border-amber-200 bg-amber-50/90 text-amber-950">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                Працює гостьовий автономний режим (Guest Strict Mode). Для
                повного хмарного розпізнавання й перекладу підключіть власний
                ключ Gemini (BYOK).
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsKeyModalOpen(true)}
                  className="rounded-md bg-amber-900 px-2.5 py-1 font-semibold text-white hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                >
                  Ввести ключ
                </button>
                <button
                  type="button"
                  onClick={() => setByokBannerDismissed(true)}
                  className="rounded-md px-2 py-1 text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Приховати
                </button>
              </div>
            </div>
          </div>
        )}

        {appVersion === 'v2' && ttsSnapshot.notice && (
          <div className="no-print border-b border-indigo-200 bg-indigo-50 text-indigo-950">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>{ttsSnapshot.notice}</span>
              <button
                type="button"
                onClick={clearTtsNotice}
                className="rounded-md px-2 py-0.5 font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                Зрозуміло
              </button>
            </div>
          </div>
        )}

        {appVersion === 'v2' && !onboardingDismissed && (
          <div className="no-print max-w-6xl mx-auto px-3 sm:px-6 pt-4">
            <div className="rounded-2xl border border-indigo-200/80 bg-white px-4 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs text-slate-700 max-w-3xl">
                <div className="font-semibold text-slate-900">
                  Оберіть зручний режим роботи LinguaScribe AI
                </div>
                <p className="leading-relaxed">
                  Можна працювати безкоштовно з локальним збереженням і голосом
                  браузера, підключити хмарне збереження у видиму теку{' '}
                  <strong>«LinguaScribe AI»</strong> на Google Drive або додати
                  ключ Gemini (BYOK) для живого озвучення{' '}
                  <strong className="text-indigo-700">Gemini HD</strong> (витрачає
                  вашу квоту).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Почати локально
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissOnboarding();
                    setIsBackupModalOpen(true);
                  }}
                  className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
                >
                  Google Drive
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissOnboarding();
                    setIsVoiceModalOpen(true);
                  }}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                >
                  Режим голосу
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissOnboarding();
                    setIsKeyModalOpen(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Ключ Gemini
                </button>
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  aria-label="Закрити підказку вибору режиму"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {appVersion === 'v1' ? (
          <ClassicApp />
        ) : (
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8">
            {studioState.activeTab === 'translate' && (
              <TranslatorStudio
                draft={studioState.drafts.translator}
                onDraftChange={updateTranslatorDraft}
                onSaveDefaultPreferences={handleSaveDefaultPreferences}
                onSaveRecord={handleSaveRecord}
                onAddFlashcards={handleAddFlashcards}
                onOpenPrintPreview={setPrintDoc}
              />
            )}

            {studioState.activeTab === 'lecture' && (
              <LectureStudio
                draft={studioState.drafts.lecture}
                onDraftChange={updateLectureDraft}
                onSaveRecord={handleSaveRecord}
                onAddFlashcards={handleAddFlashcards}
                onOpenPrintPreview={setPrintDoc}
              />
            )}

            {studioState.activeTab === 'camera' && (
              <CameraOcrStudio
                draft={studioState.drafts.camera}
                onDraftChange={updateCameraDraft}
                onSaveRecord={handleSaveRecord}
                onOpenPrintPreview={setPrintDoc}
              />
            )}

            {studioState.activeTab === 'dialogue' && (
              <DialogueStudio
                draft={studioState.drafts.dialogue}
                onDraftChange={updateDialogueDraft}
                onSaveRecord={handleSaveRecord}
                onOpenPrintPreview={setPrintDoc}
              />
            )}

            {studioState.activeTab === 'video' && (
              <VideoSubtitlesStudio
                draft={studioState.drafts.video}
                onDraftChange={updateVideoDraft}
                onSaveRecord={handleSaveRecord}
                onAddFlashcards={handleAddFlashcards}
                onOpenPrintPreview={setPrintDoc}
              />
            )}

            {studioState.activeTab === 'library' && (
              <LibraryStudio
                history={studioState.history}
                flashcards={studioState.flashcards}
                onToggleFavorite={handleToggleFavorite}
                onDeleteRecord={handleDeleteRecord}
                onOpenInTranslator={handleOpenInTranslator}
                onAddFlashcard={(card) => handleAddFlashcards([card])}
                onUpdateFlashcard={handleUpdateFlashcard}
                onToggleCardMastered={handleToggleCardMastered}
                onDeleteCard={handleDeleteCard}
                onOpenPrintPreview={setPrintDoc}
              />
            )}
          </div>
        )}
      </main>

      {appVersion === 'v2' && (
        <footer className="no-print border-t border-slate-200/80 bg-white/80">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              LinguaScribe AI · Локальне зберігання без обов’язкової реєстрації
            </span>
            <button
              type="button"
              onClick={() => setIsPrivacyModalOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer"
            >
              <Shield className="h-3.5 w-3.5 text-teal-700" />
              <span>Приватність і безпека</span>
            </button>
          </div>
        </footer>
      )}

      <OfflineIndicator />

      <ApiKeyModal
        visible={isKeyModalOpen}
        onClose={() => setIsKeyModalOpen(false)}
        onPolicyChange={setAiPolicy}
      />

      <VoiceSettingsModal
        visible={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        ttsSnapshot={ttsSnapshot}
        onSelectMode={(mode) => setTtsEngineMode(mode)}
        onSelectVoice={(voice) => updateTtsPreferences({ voice })}
        onOpenApiKeyModal={() => setIsKeyModalOpen(true)}
        onTestVoice={() =>
          void speakWithPauses(
            'Вітаємо у мовній студії LinguaScribe AI. Це перевірка природного звучання голосу.',
            'uk'
          )
        }
      />

      <DataBackupModal
        visible={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        currentBackup={currentBackup}
        onRestoreBackup={handleRestoreBackup}
        onClearAllLocalData={handleClearAllLocalData}
      />

      <PrintPreviewModal
        visible={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        documentData={printDoc}
      />

      <PrivacyModal
        visible={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
      />
    </div>
  );
}
