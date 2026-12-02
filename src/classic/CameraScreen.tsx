import { useState, useEffect, useRef } from 'react';
import { translateText, recognizeTextFromImage } from '../services/api';
import { speakWithPauses } from '../services/tts';
import { ALL_LANGUAGES } from '../languages';
import LanguageModal from './LanguageModal';
import LanguageSelectorButtons from './LanguageSelectorButtons';
import SmartGrowPopup from './SmartGrowPopup';

export default function CameraScreen() {
  const [cameraError, setCameraError] = useState('');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [recognizedText, setRecognizedText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('uk');
  const [isSourceModalVisible, setIsSourceModalVisible] = useState(false);
  const [isTargetModalVisible, setIsTargetModalVisible] = useState(false);
  const [isSmartGrowVisible, setIsSmartGrowVisible] = useState(false);
  const [smartGrowText, setSmartGrowText] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (capturedPhotoUrl) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    async function initCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Камера недоступна у цьому браузері. Використовуйте кнопку "🖼️ З галереї" для завантаження фото.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        setCameraError('');
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Доступ до камери не надано або пристрій відсутній. Ви можете вибрати зображення з галереї нижче.'
          );
        }
      }
    }

    void initCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [capturedPhotoUrl]);

  const cleanTextForDisplay = (text: string): string => {
    if (typeof text !== 'string') return '';
    return text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\u00A0/g, ' ')
      .trim();
  };

  const resizeImageToJpegBase64 = (
    source: HTMLVideoElement | HTMLImageElement,
    width: number,
    height: number
  ): { dataUrl: string; base64: string } => {
    const maxWidth = 1280;
    const scale = width > maxWidth ? maxWidth / width : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не вдалося створити контекст canvas.');
    }
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1] || '';
    return { dataUrl, base64 };
  };

  const processBase64Image = async (dataUrl: string, base64: string) => {
    setIsLoading(true);
    setErrorMsg('');
    setCapturedPhotoUrl(dataUrl);
    try {
      const recognizedRaw = await recognizeTextFromImage(base64, 'image/jpeg');
      const recognizedCleaned = cleanTextForDisplay(recognizedRaw);
      setRecognizedText(recognizedCleaned);

      if (
        recognizedCleaned.trim() &&
        recognizedCleaned !== '❌ Не вдалося розпізнати текст' &&
        !recognizedCleaned.startsWith('❌ Помилка')
      ) {
        const translatedRaw = await translateText(
          recognizedCleaned,
          sourceLanguage,
          targetLanguage
        );
        setTranslatedText(cleanTextForDisplay(translatedRaw));
      } else {
        setTranslatedText(
          '❌ Текст не розпізнано або виникла помилка перекладу'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Невідома помилка';
      setErrorMsg(`Не вдалося обробити зображення: ${msg}`);
      setRecognizedText('Помилка розпізнавання тексту.');
      setTranslatedText('Помилка перекладу.');
    } finally {
      setIsLoading(false);
    }
  };

  const takePicture = async () => {
    if (!videoRef.current || !videoRef.current.videoWidth) {
      setErrorMsg('Камера ще не готова або недоступна.');
      return;
    }
    try {
      const { dataUrl, base64 } = resizeImageToJpegBase64(
        videoRef.current,
        videoRef.current.videoWidth,
        videoRef.current.videoHeight
      );
      await processBase64Image(dataUrl, base64);
    } catch {
      setErrorMsg('Не вдалося зробити фото.');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const { dataUrl, base64 } = resizeImageToJpegBase64(
            img,
            img.naturalWidth,
            img.naturalHeight
          );
          void processBase64Image(dataUrl, base64);
        } catch {
          setErrorMsg('Не вдалося обробити вибране зображення.');
        }
      };
      img.onerror = () => setErrorMsg('Некоректний файл зображення.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const clearResults = () => {
    setCapturedPhotoUrl(null);
    setRecognizedText('');
    setTranslatedText('');
    setErrorMsg('');
  };

  const speakTranslated = () => {
    if (translatedText.trim()) {
      void speakWithPauses(translatedText, targetLanguage);
    } else {
      setErrorMsg('Немає перекладу для озвучування.');
    }
  };

  const handleSwapLanguages = async () => {
    const tempSource = sourceLanguage;
    const tempTarget = targetLanguage;
    setSourceLanguage(tempTarget);
    setTargetLanguage(tempSource);

    if (recognizedText.trim()) {
      setIsLoading(true);
      try {
        const newTranslated = await translateText(
          recognizedText,
          tempTarget,
          tempSource
        );
        setTranslatedText(cleanTextForDisplay(newTranslated));
      } finally {
        setIsLoading(false);
      }
    }
  };

  return (
    <>
      <div className="screen-scroll">
        {errorMsg && (
          <div className="status-banner">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="status-banner-close"
              onClick={() => setErrorMsg('')}
            >
              ×
            </button>
          </div>
        )}

        <LanguageSelectorButtons
          fromLang={sourceLanguage}
          toLang={targetLanguage}
          onFromPress={() => setIsSourceModalVisible(true)}
          onToPress={() => setIsTargetModalVisible(true)}
          onSwapPress={() => void handleSwapLanguages()}
        />

        {capturedPhotoUrl ? (
          <div>
            <img
              src={capturedPhotoUrl}
              alt="Зроблене фото"
              className="captured-image"
            />

            <div className="section-header">Розпізнаний текст:</div>
            <div className="text-display-box">
              {isLoading ? '⏳ Розпізнаємо текст...' : recognizedText || '...'}
            </div>

            <div className="section-header">Переклад:</div>
            <div className="text-display-box">
              {isLoading ? '⏳ Перекладаємо...' : translatedText || '...'}
            </div>

            {translatedText.trim() && (
              <button
                type="button"
                className="btn btn-smartgrow"
                style={{ marginTop: 12 }}
                onClick={() => {
                  setSmartGrowText(
                    `Розпізнаний текст: "${recognizedText}"\nПереклад: "${translatedText}"`
                  );
                  setIsSmartGrowVisible(true);
                }}
                disabled={isLoading}
              >
                💡 AI-помічник
              </button>
            )}

            <button
              type="button"
              className="btn btn-clear-red"
              onClick={clearResults}
              disabled={isLoading}
            >
              🗑️ Очистити
            </button>

            {translatedText.trim() && (
              <button
                type="button"
                className="btn btn-speak"
                style={{ marginTop: 12 }}
                onClick={speakTranslated}
                disabled={isLoading}
              >
                🔊 Озвучити переклад
              </button>
            )}
          </div>
        ) : (
          <div className="camera-viewport">
            {cameraError ? (
              <div className="camera-fallback">{cameraError}</div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="camera-video"
              />
            )}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <div className="bottom-actions-stack">
        <div className="button-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn btn-capture"
            onClick={capturedPhotoUrl ? clearResults : takePicture}
            disabled={isLoading || (!capturedPhotoUrl && Boolean(cameraError))}
          >
            {isLoading
              ? '⏳'
              : capturedPhotoUrl
                ? '📷 Зробити ще'
                : '📸 Зробити фото'}
          </button>

          {!capturedPhotoUrl && (
            <button
              type="button"
              className="btn btn-gallery"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
            >
              🖼️ З галереї
            </button>
          )}
        </div>
      </div>

      <SmartGrowPopup
        visible={isSmartGrowVisible}
        onClose={() => setIsSmartGrowVisible(false)}
        inputText={smartGrowText}
        language={targetLanguage}
      />

      <LanguageModal
        visible={isSourceModalVisible}
        onClose={() => setIsSourceModalVisible(false)}
        onSelect={(langCode) => {
          setSourceLanguage(langCode);
          let nextTarget = targetLanguage;
          if (langCode === targetLanguage) {
            nextTarget =
              ALL_LANGUAGES.find((lang) => lang.code !== langCode)?.code ||
              'uk';
            setTargetLanguage(nextTarget);
          }
          if (recognizedText) {
            setIsLoading(true);
            void translateText(recognizedText, langCode, nextTarget)
              .then((res) => setTranslatedText(cleanTextForDisplay(res)))
              .finally(() => setIsLoading(false));
          }
        }}
        currentLangCode={sourceLanguage}
        modalTitle="Виберіть мову оригіналу"
      />

      <LanguageModal
        visible={isTargetModalVisible}
        onClose={() => setIsTargetModalVisible(false)}
        onSelect={(langCode) => {
          setTargetLanguage(langCode);
          let nextSource = sourceLanguage;
          if (langCode === sourceLanguage) {
            nextSource =
              ALL_LANGUAGES.find((lang) => lang.code !== langCode)?.code ||
              'en';
            setSourceLanguage(nextSource);
          }
          if (recognizedText) {
            setIsLoading(true);
            void translateText(recognizedText, nextSource, langCode)
              .then((res) => setTranslatedText(cleanTextForDisplay(res)))
              .finally(() => setIsLoading(false));
          }
        }}
        currentLangCode={targetLanguage}
        modalTitle="Виберіть мову перекладу"
      />
    </>
  );
}
