import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookPlus,
  Clock,
  Download,
  Film,
  FileVideo,
  Printer,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import { generateVideoSubtitles } from '../services/studioApi';
import type { VideoDraft, VideoSubtitleProject } from '../types/studio';
import type { FlashcardItem, TranslationRecord } from '../utils/backup';
import {
  findActiveCueIndex,
  formatVttTimestamp,
  generateSrt,
  generateWebVtt,
  type SubtitleDisplayMode,
} from '../utils/subtitles';
import {
  createDemoVideoFile,
  prepareVideoPayloadForUpload,
} from '../utils/videoAudioExtractor';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SmartGrowModal } from './SmartGrowModal';
import { SpeakControls } from './SpeakControls';

interface VideoSubtitlesStudioProps {
  draft: VideoDraft;
  onDraftChange: (updater: (prev: VideoDraft) => VideoDraft) => void;
  onSaveRecord: (
    record: Omit<TranslationRecord, 'id' | 'createdAt'>
  ) => void;
  onAddFlashcards: (
    cards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>
  ) => void;
  onOpenPrintPreview: (doc: PrintableDocumentData) => void;
}

const DISPLAY_MODE_OPTIONS: Array<{
  id: SubtitleDisplayMode;
  label: string;
}> = [
  { id: 'bilingual', label: 'Двомовні' },
  { id: 'translated', label: 'Переклад' },
  { id: 'source', label: 'Оригінал' },
];

export function VideoSubtitlesStudio({
  draft,
  onDraftChange,
  onSaveRecord,
  onAddFlashcards,
  onOpenPrintPreview,
}: VideoSubtitlesStudioProps) {
  const {
    sourceLang,
    targetLang,
    displayMode = 'bilingual',
    activeProjectId,
    recentProjects,
  } = draft;

  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [videoObjectUrls, setVideoObjectUrls] = useState<
    Record<string, string>
  >({});
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cardsNotice, setCardsNotice] = useState(false);
  const [isSmartGrowOpen, setIsSmartGrowOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const objectUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    objectUrlsRef.current = videoObjectUrls;
  }, [videoObjectUrls]);

  useEffect(() => {
    return () => {
      Object.values(objectUrlsRef.current).forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ігноруємо помилку звільнення URL
        }
      });
    };
  }, []);

  const activeProject: VideoSubtitleProject | null = useMemo(() => {
    if (recentProjects.length === 0) return null;
    return (
      recentProjects.find((p) => p.id === activeProjectId) ||
      recentProjects[0] ||
      null
    );
  }, [recentProjects, activeProjectId]);

  const activeVideoUrl = activeProject
    ? videoObjectUrls[activeProject.id] || ''
    : '';

  const vttContent = useMemo(() => {
    if (!activeProject || activeProject.cues.length === 0) return '';
    return generateWebVtt(activeProject.cues, displayMode);
  }, [activeProject, displayMode]);

  const vttTrackUrl = useMemo(() => {
    if (!vttContent) return '';
    const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [vttContent]);

  useEffect(() => {
    return () => {
      if (vttTrackUrl) {
        try {
          URL.revokeObjectURL(vttTrackUrl);
        } catch {
          // Ігноруємо помилку очищення треку
        }
      }
    };
  }, [vttTrackUrl]);

  const activeCueIndex = useMemo(() => {
    if (!activeProject) return -1;
    return findActiveCueIndex(activeProject.cues, currentTimeMs);
  }, [activeProject, currentTimeMs]);

  const activeCue =
    activeProject && activeCueIndex >= 0
      ? activeProject.cues[activeCueIndex]
      : null;

  const fullSourceText = useMemo(
    () =>
      activeProject
        ? activeProject.cues
            .map((c) => c.text)
            .filter(Boolean)
            .join('\n')
        : '',
    [activeProject]
  );

  const fullTranslatedText = useMemo(
    () =>
      activeProject
        ? activeProject.cues
            .map((c) => c.translatedText || c.text)
            .filter(Boolean)
            .join('\n')
        : '',
    [activeProject]
  );

  const processVideoFile = async (file: File, isDemo = false) => {
    setErrorMsg('');
    setSavedNotice(false);
    setCardsNotice(false);
    setIsProcessing(true);
    setStatusMessage(
      file.size > 24 * 1024 * 1024
        ? 'Стискаємо аудіодоріжку для швидкої обробки…'
        : 'Розпізнаємо мовлення й формуємо двомовні субтитри…'
    );

    const projectId = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const localVideoUrl = URL.createObjectURL(file);

    try {
      const prepared = await prepareVideoPayloadForUpload(file);
      if (prepared.extractedAudioOnly) {
        setStatusMessage(
          'Аудіодоріжку вилучено. Генеруємо таймкоди та переклад…'
        );
      }

      const result = await generateVideoSubtitles({
        blob: prepared.blob,
        mimeType: prepared.mimeType,
        fileName: file.name,
        sourceLang,
        targetLang,
        isDemo,
      });

      const nextProject: VideoSubtitleProject = {
        id: projectId,
        fileName: file.name,
        sourceLang:
          sourceLang === 'auto'
            ? result.detectedLanguage || 'auto'
            : sourceLang,
        targetLang,
        status:
          result.provider === 'gemini'
            ? 'ready'
            : result.provider === 'demo' ||
                result.provider === 'guest_strict_offline'
              ? 'demo'
              : 'ready',
        provider: result.provider,
        cues: result.cues,
        createdAt: new Date().toISOString(),
      };

      setVideoObjectUrls((prev) => ({ ...prev, [projectId]: localVideoUrl }));
      setCurrentTimeMs(0);

      onDraftChange((prev) => ({
        ...prev,
        activeProjectId: projectId,
        recentProjects: [nextProject, ...prev.recentProjects].slice(0, 12),
      }));

      if (result.cues.length > 0) {
        onSaveRecord({
          mode: 'video',
          sourceLang: nextProject.sourceLang,
          targetLang: nextProject.targetLang,
          tone: 'neutral',
          sourceText: result.cues.map((c) => c.text).join(' '),
          translatedText: result.cues
            .map((c) => c.translatedText || c.text)
            .join(' '),
          summary: `Субтитри відео: ${file.name} (${result.cues.length} реплік)`,
          favorite: false,
        });
      }
      setStatusMessage('');
    } catch (err) {
      URL.revokeObjectURL(localVideoUrl);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Не вдалося опрацювати відео для створення субтитрів.'
      );
      setStatusMessage('');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunDemoVideo = async () => {
    setErrorMsg('');
    setIsProcessing(true);
    setStatusMessage('Готуємо демонстраційний відеоролик із субтитрами…');
    try {
      const demoFile = await createDemoVideoFile();
      if (demoFile) {
        await processVideoFile(demoFile, true);
        return;
      }

      const result = await generateVideoSubtitles({
        blob: new Blob([], { type: 'video/webm' }),
        mimeType: 'video/webm',
        fileName: 'linguascribe-demo-clip.webm',
        sourceLang,
        targetLang,
        isDemo: true,
      });

      const projectId = `vid-${Date.now()}`;
      const nextProject: VideoSubtitleProject = {
        id: projectId,
        fileName: 'linguascribe-demo-clip.webm',
        sourceLang: sourceLang === 'auto' ? 'en' : sourceLang,
        targetLang,
        status: 'demo',
        provider: result.provider,
        cues: result.cues,
        createdAt: new Date().toISOString(),
      };
      setCurrentTimeMs(0);
      onDraftChange((prev) => ({
        ...prev,
        activeProjectId: projectId,
        recentProjects: [nextProject, ...prev.recentProjects].slice(0, 12),
      }));
      if (result.cues.length > 0) {
        onSaveRecord({
          mode: 'video',
          sourceLang: nextProject.sourceLang,
          targetLang: nextProject.targetLang,
          tone: 'neutral',
          sourceText: result.cues.map((c) => c.text).join(' '),
          translatedText: result.cues
            .map((c) => c.translatedText || c.text)
            .join(' '),
          summary: `Субтитри відео: linguascribe-demo-clip.webm (${result.cues.length} реплік)`,
          favorite: false,
        });
      }
      setStatusMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Не вдалося створити тестовий ролик.'
      );
      setStatusMessage('');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processVideoFile(file);
  };

  const handleReattachVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProject) return;
    const prevUrl = videoObjectUrls[activeProject.id];
    if (prevUrl) {
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {
        // Ігноруємо
      }
    }
    const nextUrl = URL.createObjectURL(file);
    setVideoObjectUrls((prev) => ({ ...prev, [activeProject.id]: nextUrl }));
    setCurrentTimeMs(0);
  };

  const handleSeekToCue = (startMs: number) => {
    setCurrentTimeMs(startMs);
    if (videoRef.current) {
      videoRef.current.currentTime = startMs / 1000;
      void videoRef.current.play().catch(() => undefined);
    }
  };

  const handleDownloadSubtitleFile = (format: 'vtt' | 'srt') => {
    if (!activeProject || activeProject.cues.length === 0) return;
    const content =
      format === 'vtt'
        ? generateWebVtt(activeProject.cues, displayMode)
        : generateSrt(activeProject.cues, displayMode);
    const mime =
      format === 'vtt'
        ? 'text/vtt;charset=utf-8'
        : 'application/x-subrip;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const baseName = activeProject.fileName.replace(/\.[^/.]+$/, '');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${baseName || 'subtitles'}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteProject = (id: string) => {
    const existingUrl = videoObjectUrls[id];
    if (existingUrl) {
      try {
        URL.revokeObjectURL(existingUrl);
      } catch {
        // Ігноруємо
      }
    }
    setVideoObjectUrls((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onDraftChange((prev) => {
      const remaining = prev.recentProjects.filter((p) => p.id !== id);
      return {
        ...prev,
        activeProjectId:
          prev.activeProjectId === id
            ? remaining[0]?.id || null
            : prev.activeProjectId,
        recentProjects: remaining,
      };
    });
  };

  const handleSaveCuesAsCards = () => {
    if (!activeProject || activeProject.cues.length === 0) return;
    const cards = activeProject.cues
      .filter((c) => c.text.trim() && (c.translatedText || c.text).trim())
      .slice(0, 8)
      .map((c) => ({
        term: c.text.trim().slice(0, 120),
        translation: (c.translatedText || c.text).trim().slice(0, 120),
        example: `[${formatVttTimestamp(c.startMs)}] ${activeProject.fileName}`,
        sourceLang: activeProject.sourceLang,
        targetLang: activeProject.targetLang,
      }));
    onAddFlashcards(cards);
    setCardsNotice(true);
    setTimeout(() => setCardsNotice(false), 2500);
  };

  const handleSaveToFavorites = () => {
    if (!activeProject || activeProject.cues.length === 0) return;
    onSaveRecord({
      mode: 'video',
      sourceLang: activeProject.sourceLang,
      targetLang: activeProject.targetLang,
      tone: 'neutral',
      sourceText: fullSourceText,
      translatedText: fullTranslatedText,
      summary: `Відео: ${activeProject.fileName}`,
      favorite: true,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Відео та субтитри
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Автоматична транскрибація відео з таймкодами, двомовний переклад
            субтитрів та експорт у .VTT і .SRT
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRunDemoVideo()}
          disabled={isProcessing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <Film className="h-3.5 w-3.5 text-indigo-600" />
          <span>Тестовий відеоролик</span>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ліва колонка: завантаження, мови, історія останніх відео */}
        <div className="lg:col-span-5 space-y-5">
          <div className="atelier-card p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="video-source-lang"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Мова у відео
                </label>
                <select
                  id="video-source-lang"
                  value={sourceLang}
                  onChange={(e) =>
                    onDraftChange((prev) => ({
                      ...prev,
                      sourceLang: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="auto">Автовизначення</option>
                  {ALL_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="video-target-lang"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Мова перекладу
                </label>
                <select
                  id="video-target-lang"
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

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              className="hidden"
              onChange={handleFileInputChange}
            />
            <input
              ref={reattachInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              className="hidden"
              onChange={handleReattachVideo}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void processVideoFile(dropped);
                }
              }}
              disabled={isProcessing}
              className={`w-full rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors cursor-pointer disabled:opacity-60 ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/80'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/40'
              }`}
            >
              <Upload className="h-7 w-7 text-indigo-600 mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-slate-900">
                {isProcessing
                  ? statusMessage || 'Опрацьовуємо відео…'
                  : 'Перетягніть відео сюди або оберіть файл'}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                MP4, WebM, MOV · до 24 МБ напряму (більші — автоматичне
                стиснення аудіо)
              </p>
            </button>
          </div>

          <div className="atelier-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Останні відео ({recentProjects.length})
              </h2>
              <span className="text-xs text-slate-500">
                Збережені таймкоди
              </span>
            </div>

            {recentProjects.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Завантажте відео або запустіть тестовий відеоролик, щоб
                побачити субтитри та історію.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {recentProjects.map((project) => {
                  const isSelected = activeProject?.id === project.id;
                  return (
                    <div
                      key={project.id}
                      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTimeMs(0);
                          onDraftChange((prev) => ({
                            ...prev,
                            activeProjectId: project.id,
                          }));
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <FileVideo className="h-4 w-4 text-indigo-600 shrink-0" />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {project.fileName}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono">
                            {project.cues.length} реплік
                          </span>
                          <span>·</span>
                          <span>
                            {getLanguageName(project.sourceLang)} →{' '}
                            {getLanguageName(project.targetLang)}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                              project.status === 'ready'
                                ? 'bg-teal-100 text-teal-800'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {project.status === 'ready' ? 'READY' : 'DEMO'}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteProject(project.id)}
                        aria-label={`Видалити ${project.fileName}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Права колонка: відеоплеєр, субтитри та клікабельні таймкоди */}
        <div className="lg:col-span-7 space-y-5">
          <div className="atelier-card overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Subtitles className="h-4 w-4 text-indigo-600 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                  {activeProject
                    ? activeProject.fileName
                    : 'Плеєр відео та субтитрів'}
                </span>
              </div>

              <div
                role="group"
                aria-label="Режим відображення субтитрів"
                className="flex flex-wrap items-center gap-1"
              >
                {DISPLAY_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onDraftChange((prev) => ({
                        ...prev,
                        displayMode: opt.id,
                      }))
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      displayMode === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-4">
              {activeVideoUrl ? (
                <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video">
                  <video
                    key={activeProject?.id || 'video-player'}
                    ref={videoRef}
                    src={activeVideoUrl}
                    controls
                    playsInline
                    onLoadedMetadata={(e) => {
                      const tracks = e.currentTarget.textTracks;
                      for (let i = 0; i < tracks.length; i += 1) {
                        tracks[i].mode = 'hidden';
                      }
                    }}
                    onTimeUpdate={(e) =>
                      setCurrentTimeMs(
                        Math.round(e.currentTarget.currentTime * 1000)
                      )
                    }
                    className="w-full h-full object-contain"
                  >
                    {vttTrackUrl && (
                      <track
                        kind="subtitles"
                        src={vttTrackUrl}
                        srcLang={targetLang}
                        label="Субтитри LinguaScribe AI"
                        default
                      />
                    )}
                  </video>

                  {activeCue && (
                    <div className="pointer-events-none absolute inset-x-4 bottom-14 flex justify-center">
                      <div className="max-w-lg rounded-lg bg-slate-950/85 px-3.5 py-2 text-center shadow-lg backdrop-blur-xs leading-snug">
                        {(displayMode === 'source' ||
                          displayMode === 'bilingual') &&
                          activeCue.text && (
                            <div className="text-xs sm:text-sm font-medium text-white">
                              {activeCue.text}
                            </div>
                          )}
                        {(displayMode === 'translated' ||
                          displayMode === 'bilingual') &&
                          activeCue.translatedText &&
                          activeCue.translatedText !== activeCue.text && (
                            <div className="text-xs sm:text-sm font-semibold text-teal-300 mt-0.5">
                              {activeCue.translatedText}
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-950 aspect-video flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                  <Film className="h-9 w-9 text-slate-400" />
                  <p className="text-sm font-medium text-slate-200">
                    {activeProject
                      ? 'Локальний відеофайл не зберігається після перезавантаження'
                      : 'Оберіть відеофайл або запустіть тестовий відеоролик'}
                  </p>
                  <p className="text-xs text-slate-400 max-w-md">
                    {activeProject
                      ? 'Субтитри, таймкоди й експорт .VTT / .SRT уже готові нижче. За потреби прикріпіть відеофайл повторно.'
                      : 'Завантажене відео відтворюватиметься тут із миттєвим накладенням субтитрів і перекладом.'}
                  </p>
                  {activeProject && (
                    <button
                      type="button"
                      onClick={() => reattachInputRef.current?.click()}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                    >
                      Прикріпити відеофайл до цих субтитрів
                    </button>
                  )}
                </div>
              )}

              {activeProject && activeProject.cues.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadSubtitleFile('vtt')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Завантажити .VTT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSubtitleFile('srt')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Завантажити .SRT</span>
                  </button>

                  <SpeakControls
                    text={
                      displayMode === 'source'
                        ? fullSourceText
                        : fullTranslatedText
                    }
                    lang={
                      displayMode === 'source'
                        ? activeProject.sourceLang
                        : activeProject.targetLang
                    }
                    showSpeedSelector
                  />

                  <button
                    type="button"
                    onClick={handleSaveCuesAsCards}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <BookPlus className="h-3.5 w-3.5 text-indigo-600" />
                    <span>{cardsNotice ? 'Картки додано' : 'У картки слів'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveToFavorites}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>{savedNotice ? 'Збережено' : 'У вибране'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSmartGrowOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>SmartGrow AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenPrintPreview({
                        title: `Субтитри відео: ${activeProject.fileName}`,
                        subtitle: `${getLanguageName(activeProject.sourceLang)} → ${getLanguageName(activeProject.targetLang)}`,
                        sections: [
                          {
                            heading: 'Таймкоди та репліки',
                            body: activeProject.cues
                              .map(
                                (c) =>
                                  `[${formatVttTimestamp(c.startMs)} → ${formatVttTimestamp(c.endMs)}]\n${c.text}\n${c.translatedText || ''}`
                              )
                              .join('\n\n'),
                          },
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

          <div className="atelier-card overflow-hidden">
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Транскрипт і таймкоди
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {activeProject ? `${activeProject.cues.length} сегм.` : '0 сегм.'}
              </span>
            </div>

            <div className="p-4 space-y-2 max-h-[380px] overflow-y-auto">
              {!activeProject || activeProject.cues.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Тут з’являться клікабельні таймкоди субтитрів з оригінальним
                  текстом і перекладом.
                </p>
              ) : (
                activeProject.cues.map((cue, idx) => {
                  const isActive = idx === activeCueIndex;
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      onClick={() => handleSeekToCue(cue.startMs)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer flex items-start gap-3 ${
                        isActive
                          ? 'border-indigo-500 bg-indigo-50/80'
                          : 'border-slate-200/80 bg-white hover:border-indigo-300 hover:bg-slate-50'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-indigo-700 shrink-0 tabular-nums">
                        <Clock className="h-3 w-3" />
                        <span>{formatVttTimestamp(cue.startMs)}</span>
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {(displayMode === 'source' ||
                          displayMode === 'bilingual') && (
                          <div className="text-sm font-medium text-slate-900">
                            {cue.text}
                          </div>
                        )}
                        {(displayMode === 'translated' ||
                          displayMode === 'bilingual') &&
                          cue.translatedText && (
                            <div className="text-sm text-teal-800">
                              {cue.translatedText}
                            </div>
                          )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <SmartGrowModal
        visible={isSmartGrowOpen}
        onClose={() => setIsSmartGrowOpen(false)}
        contextText={`Субтитри відео "${activeProject?.fileName || ''}":\n${fullSourceText}\n\nПереклад:\n${fullTranslatedText}`}
        targetLanguage={activeProject?.targetLang || targetLang}
      />
    </div>
  );
}
