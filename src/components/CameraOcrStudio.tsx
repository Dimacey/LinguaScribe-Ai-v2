import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ImagePlus,
  Monitor,
  Printer,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  SwitchCamera,
  Tablet,
} from 'lucide-react';
import { useMediaPermissions } from '../hooks/useMediaPermissions';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import {
  recognizeAndTranslateImage,
  translateWithStudio,
} from '../services/studioApi';
import type { CameraDraft } from '../types/studio';
import type { TranslationRecord } from '../utils/backup';
import {
  resolveCameraViewport,
  type CameraFacingMode,
  type CameraViewportPreset,
} from '../utils/cameraConstraints';
import type { PrintableDocumentData } from './PrintPreviewModal';
import { SmartGrowModal } from './SmartGrowModal';
import { SpeakControls } from './SpeakControls';

interface CameraOcrStudioProps {
  draft: CameraDraft;
  onDraftChange: (updater: (prev: CameraDraft) => CameraDraft) => void;
  onSaveRecord: (
    record: Omit<TranslationRecord, 'id' | 'createdAt'>
  ) => void;
  onOpenPrintPreview: (doc: PrintableDocumentData) => void;
}

const VIEWPORT_PRESET_OPTIONS: Array<{
  id: CameraViewportPreset;
  label: string;
  title: string;
  icon: typeof Monitor;
}> = [
  {
    id: '16:9',
    label: '16:9 FHD',
    title: 'Широкоформатний режим 16:9 для монітора та ноутбука (1920×1080)',
    icon: Monitor,
  },
  {
    id: '4:3',
    label: '4:3 Планшет',
    title: 'Формат 4:3 для планшетів і друкованих сторінок',
    icon: Tablet,
  },
  {
    id: '3:4',
    label: '3:4 Смартфон',
    title: 'Вертикальний портретний формат для смартфона та документів А4',
    icon: Smartphone,
  },
  {
    id: 'auto',
    label: 'Автопідбір',
    title: 'Автоматичний формат за розміром та орієнтацією вашого екрана',
    icon: Monitor,
  },
];

export function CameraOcrStudio({
  draft,
  onDraftChange,
  onSaveRecord,
  onOpenPrintPreview,
}: CameraOcrStudioProps) {
  const {
    sourceLang,
    targetLang,
    viewportPreset = '16:9',
    facingMode = 'environment',
    selectedDeviceId = '',
    capturedPhotoUrl,
    recognizedText,
    translatedText,
  } = draft;

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [liveResolution, setLiveResolution] = useState('');
  const [windowSize, setWindowSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSmartGrowOpen, setIsSmartGrowOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    cameraState,
    videoDevices,
    statusNote: cameraStatusNote,
    requestCameraAccess,
    revokeCameraAccess,
  } = useMediaPermissions();

  useEffect(() => {
    const onResize = () => {
      setWindowSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const resolvedViewport = useMemo(
    () =>
      resolveCameraViewport(
        viewportPreset,
        windowSize.width,
        windowSize.height
      ),
    [viewportPreset, windowSize.width, windowSize.height]
  );

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setLiveResolution('');
  };

  const startCameraWithSettings = async (params?: {
    nextFacingMode?: CameraFacingMode;
    nextDeviceId?: string;
    nextIdealWidth?: number;
    nextIdealHeight?: number;
  }) => {
    setErrorMsg('');
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    const stream = await requestCameraAccess({
      facingMode: params?.nextFacingMode ?? facingMode,
      deviceId:
        params?.nextDeviceId !== undefined
          ? params.nextDeviceId
          : selectedDeviceId,
      idealWidth: params?.nextIdealWidth ?? resolvedViewport.idealWidth,
      idealHeight: params?.nextIdealHeight ?? resolvedViewport.idealHeight,
    });
    if (!stream) {
      setIsCameraActive(false);
      setLiveResolution('');
      return;
    }

    streamRef.current = stream;
    setIsCameraActive(true);
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  };

  const handleGrantCamera = async () => {
    await startCameraWithSettings();
  };

  const handleRevokeCamera = () => {
    revokeCameraAccess(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setLiveResolution('');
  };

  const handleToggleFacingMode = async () => {
    const nextFacing: CameraFacingMode =
      facingMode === 'environment' ? 'user' : 'environment';
    onDraftChange((prev) => ({
      ...prev,
      facingMode: nextFacing,
      selectedDeviceId: '',
    }));
    if (isCameraActive) {
      await startCameraWithSettings({
        nextFacingMode: nextFacing,
        nextDeviceId: '',
      });
    }
  };

  const handleSelectDevice = async (deviceId: string) => {
    onDraftChange((prev) => ({ ...prev, selectedDeviceId: deviceId }));
    if (isCameraActive) {
      await startCameraWithSettings({ nextDeviceId: deviceId });
    }
  };

  const handleSelectPreset = async (preset: CameraViewportPreset) => {
    onDraftChange((prev) => ({ ...prev, viewportPreset: preset }));
    if (isCameraActive) {
      const nextSpec = resolveCameraViewport(
        preset,
        windowSize.width,
        windowSize.height
      );
      await startCameraWithSettings({
        nextIdealWidth: nextSpec.idealWidth,
        nextIdealHeight: nextSpec.idealHeight,
      });
    }
  };

  const resizeSourceToBase64 = (
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    width: number,
    height: number
  ) => {
    const maxWidth = 1600;
    const scale = width > maxWidth ? maxWidth / width : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Не вдалося ініціалізувати canvas.');
    ctx.drawImage(source, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return { dataUrl, base64: dataUrl.split(',')[1] || '' };
  };

  const runOcr = async (dataUrl: string, base64: string) => {
    stopCameraStream();
    onDraftChange((prev) => ({ ...prev, capturedPhotoUrl: dataUrl }));
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await recognizeAndTranslateImage({
        imageBase64: base64,
        mimeType: 'image/jpeg',
        sourceLang,
        targetLang,
      });
      let translated = res.translatedText;
      if (!translated && res.text && !res.text.startsWith('❌')) {
        const fallback = await translateWithStudio({
          text: res.text,
          fromLang: sourceLang,
          toLang: targetLang,
        });
        translated = fallback.translatedText;
      }

      onDraftChange((prev) => ({
        ...prev,
        recognizedText: res.text,
        translatedText: translated || '',
      }));

      if (res.text && translated) {
        onSaveRecord({
          mode: 'camera',
          sourceLang,
          targetLang,
          tone: 'neutral',
          sourceText: res.text,
          translatedText: translated,
          favorite: false,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Помилка розпізнавання фото.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || !videoRef.current.videoWidth) {
      setErrorMsg('Спочатку надайте доступ до камери й дочекайтеся зображення.');
      return;
    }
    const { dataUrl, base64 } = resizeSourceToBase64(
      videoRef.current,
      videoRef.current.videoWidth,
      videoRef.current.videoHeight
    );
    await runOcr(dataUrl, base64);
  };

  const handleDemoDocument = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 380;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 760, 380);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, 724, 344);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('LinguaScribe Field Note', 52, 92);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('Welcome to LinguaScribe AI.', 52, 156);
    ctx.fillText('Artificial intelligence helps students', 52, 206);
    ctx.fillText('translate printed documents in seconds.', 52, 256);

    const { dataUrl, base64 } = resizeSourceToBase64(canvas, 760, 380);
    void runOcr(dataUrl, base64);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const { dataUrl, base64 } = resizeSourceToBase64(
          img,
          img.naturalWidth,
          img.naturalHeight
        );
        void runOcr(dataUrl, base64);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const viewportFrameClass =
    resolvedViewport.aspect === '3:4'
      ? 'w-full max-w-sm mx-auto aspect-[3/4]'
      : resolvedViewport.aspect === '4:3'
        ? 'w-full max-w-xl mx-auto aspect-[4/3]'
        : 'w-full max-w-3xl mx-auto aspect-video';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Камера та OCR-сканер
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Розпізнавання та переклад тексту з вбудованих, USB- і мобільних
            камер або завантажених зображень
          </p>
        </div>

        <button
          type="button"
          onClick={handleDemoDocument}
          disabled={isLoading}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          Тестовий зразок фото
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
              htmlFor="ocr-source-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова на фото
            </label>
            <select
              id="ocr-source-lang"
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
              htmlFor="ocr-target-lang"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Мова перекладу
            </label>
            <select
              id="ocr-target-lang"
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

        {/* Явне керування доступом, об’єктивом і переліком USB/вбудованих камер */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
            <span>
              Камера:{' '}
              <strong className="text-slate-900">
                {isCameraActive
                  ? 'Активна в прев’ю'
                  : cameraState === 'revoked'
                    ? 'Доступ скасовано'
                    : cameraState === 'denied'
                      ? 'Заблокована браузером'
                      : cameraState === 'unavailable'
                        ? 'Недоступна'
                        : 'Вимкнена (без автозапиту)'}
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-300">
              ·
            </span>
            <span>
              Об’єктив:{' '}
              <strong className="text-slate-800">
                {facingMode === 'environment' ? 'Тилова' : 'Фронтальна'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleGrantCamera()}
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Надати доступ</span>
            </button>
            <button
              type="button"
              onClick={handleRevokeCamera}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-rose-700 cursor-pointer whitespace-nowrap"
            >
              <CameraOff className="h-3.5 w-3.5" />
              <span>Скасувати доступ</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleFacingMode()}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
              title="Перемкнути між тиловою та фронтальною камерами"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              <span>
                {facingMode === 'environment' ? 'На фронтальну' : 'На тилову'}
              </span>
            </button>
          </div>
        </div>

        {/* Формат вікна під пристрій + вибір конкретної USB/вбудованої камери */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">
              Розмір екрана:
            </span>
            <div
              role="group"
              aria-label="Формат вікна камери"
              className="flex flex-wrap items-center gap-1"
            >
              {VIEWPORT_PRESET_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = viewportPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void handleSelectPreset(opt.id)}
                    title={opt.title}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {videoDevices.length > 0 && (
              <select
                aria-label="Вибір підключеної камери"
                value={selectedDeviceId}
                onChange={(e) => void handleSelectDevice(e.target.value)}
                className="max-w-[240px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">
                  Авто ({facingMode === 'environment' ? 'Тилова' : 'Фронтальна'})
                </option>
                {videoDevices.map((cam) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {cam.label}
                  </option>
                ))}
              </select>
            )}

            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {liveResolution
                ? `${resolvedViewport.aspect} · ${liveResolution}`
                : resolvedViewport.deviceHint}
            </span>
          </div>
        </div>

        {cameraStatusNote && (
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {cameraStatusNote}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {!capturedPhotoUrl ? (
          <div className="space-y-4">
            <div
              data-testid="camera-viewport-frame"
              data-aspect={resolvedViewport.aspect}
              className={`${viewportFrameClass} rounded-xl bg-slate-950 overflow-hidden flex items-center justify-center relative transition-all duration-200`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => {
                  if (
                    videoRef.current?.videoWidth &&
                    videoRef.current?.videoHeight
                  ) {
                    setLiveResolution(
                      `${videoRef.current.videoWidth}×${videoRef.current.videoHeight}`
                    );
                  }
                }}
                className={`w-full h-full object-cover ${
                  isCameraActive ? 'block' : 'hidden'
                }`}
              />
              {!isCameraActive && (
                <div className="p-6 text-center max-w-md space-y-2">
                  <Camera className="h-8 w-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-200">
                    Камера запускається лише після вашого підтвердження
                  </p>
                  <p className="text-xs text-slate-400">
                    Формат вікна: {resolvedViewport.deviceHint}. Натисніть
                    «Надати доступ», завантажте фото з пристрою або запустіть
                    «Тестовий зразок фото».
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              {isCameraActive && (
                <button
                  type="button"
                  onClick={() => void handleCapture()}
                  disabled={isLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Camera className="h-4 w-4" />
                  <span>Зробити фото</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Завантажити зображення</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Зображення опрацьовано
              </span>
              <button
                type="button"
                onClick={() =>
                  onDraftChange((prev) => ({
                    ...prev,
                    capturedPhotoUrl: null,
                    recognizedText: '',
                    translatedText: '',
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Нове сканування</span>
              </button>
            </div>

            <img
              src={capturedPhotoUrl}
              alt="Завантажене зображення для OCR"
              referrerPolicy="no-referrer"
              className="w-full max-h-60 object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        )}
      </div>

      {capturedPhotoUrl && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <div className="atelier-card overflow-hidden flex flex-col">
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-xs font-semibold text-slate-600">
              Розпізнаний текст · {getLanguageName(sourceLang)}
            </div>
            <div className="p-5 flex-1 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap min-h-[120px]">
              {isLoading ? 'Зчитуємо текст із зображення…' : recognizedText || '—'}
            </div>
          </div>

          <div className="atelier-card overflow-hidden flex flex-col">
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-xs font-semibold text-teal-700">
              Переклад · {getLanguageName(targetLang)}
            </div>
            <div className="p-5 flex-1 flex flex-col">
              <div className="flex-1 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap min-h-[120px]">
                {isLoading ? 'Перекладаємо…' : translatedText || '—'}
              </div>

              {translatedText && !isLoading && (
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                  <SpeakControls
                    text={translatedText}
                    lang={targetLang}
                    showSpeedSelector
                  />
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
                        title: 'OCR-сканування та переклад',
                        subtitle: `${getLanguageName(sourceLang)} → ${getLanguageName(targetLang)}`,
                        sections: [
                          { heading: 'Розпізнаний текст', body: recognizedText },
                          { heading: 'Переклад', body: translatedText },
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
      )}

      <SmartGrowModal
        visible={isSmartGrowOpen}
        onClose={() => setIsSmartGrowOpen(false)}
        contextText={`Розпізнаний текст: "${recognizedText}"\nПереклад: "${translatedText}"`}
        targetLanguage={targetLang}
      />
    </div>
  );
}
