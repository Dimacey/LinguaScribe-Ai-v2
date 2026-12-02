import { useState, useRef, useEffect } from 'react';
import { translateText, transcribeAudio } from '../services/api';
import { speakWithPauses } from '../services/tts';
import { ALL_LANGUAGES, getLanguageName } from '../languages';
import LanguageModal from './LanguageModal';
import LanguageSelectorButtons from './LanguageSelectorButtons';
import SmartGrowPopup from './SmartGrowPopup';

export default function LectureRecordScreen() {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [translatedTranscript, setTranslatedTranscript] = useState('');
  const [summary, setSummary] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [sourceLanguage, setSourceLanguage] = useState('uk');
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [isSourceModalVisible, setIsSourceModalVisible] = useState(false);
  const [isTargetModalVisible, setIsTargetModalVisible] = useState(false);

  const [isSmartGrowVisible, setIsSmartGrowVisible] = useState(false);
  const [smartGrowContext, setSmartGrowContext] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const createSummary = (text: string): string => {
    if (!text || text.trim() === '') {
      return 'Без резюме.';
    }
    const sentences = text.split(/[.!?]\s*/);
    const summarySentences = sentences
      .slice(0, Math.min(sentences.length, 3))
      .filter((s) => s.trim() !== '');
    return summarySentences.length > 0
      ? summarySentences.join('. ') + '.'
      : 'Без резюме.';
  };

  const processAudioBlob = async (blob: Blob) => {
    setIsProcessing(true);
    setErrorMsg('');
    try {
      const objectUrl = URL.createObjectURL(blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });

      const recognizedText = await transcribeAudio(blob, sourceLanguage);
      setTranscript(recognizedText);

      const originalSummary = createSummary(recognizedText || '');

      const translatedFullText = await translateText(
        recognizedText ?? '',
        sourceLanguage,
        targetLanguage
      );
      setTranslatedTranscript(
        typeof translatedFullText === 'string'
          ? translatedFullText
          : 'Помилка перекладу.'
      );

      let finalSummary = originalSummary;
      if (
        sourceLanguage !== targetLanguage &&
        originalSummary &&
        originalSummary.trim() !== 'Без резюме.'
      ) {
        const translatedSum = await translateText(
          originalSummary,
          sourceLanguage,
          targetLanguage
        );
        finalSummary =
          typeof translatedSum === 'string'
            ? translatedSum
            : 'Помилка перекладу резюме.';
      }
      setSummary(finalSummary);

      setSmartGrowContext(
        `Розпізнаний текст (${getLanguageName(sourceLanguage)}):\n${recognizedText}\n\n` +
          `Переклад (${getLanguageName(targetLanguage)}):\n${translatedFullText}\n\n` +
          `Резюме (${getLanguageName(targetLanguage)}):\n${finalSummary}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Невідома помилка';
      setErrorMsg(`Помилка обробки аудіо: ${msg}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        'Ваш браузер не підтримує запис з мікрофона. Завантажте аудіофайл нижче.'
      );
      return;
    }

    try {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        setIsPlaying(false);
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        void processAudioBlob(audioBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setTranscript('');
      setTranslatedTranscript('');
      setSummary('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Доступ заборонено';
      setErrorMsg(`Не вдалося розпочати запис: ${msg}`);
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    setIsRecording(false);
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
  };

  const handleAudioFileUpload = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setTranscript('');
    setTranslatedTranscript('');
    setSummary('');
    void processAudioBlob(file);
    event.target.value = '';
  };

  const playRecording = () => {
    if (!audioUrl) {
      setErrorMsg('Спочатку запишіть або завантажте аудіо.');
      return;
    }

    if (audioElementRef.current) {
      audioElementRef.current.pause();
    }

    const audio = new Audio(audioUrl);
    audio.onended = () => setIsPlaying(false);
    audio.onerror = () => {
      setIsPlaying(false);
      setErrorMsg('Не вдалося відтворити запис.');
    };
    audioElementRef.current = audio;
    void audio.play();
    setIsPlaying(true);
  };

  const stopPlaying = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  };

  const speakTranslatedText = () => {
    if (translatedTranscript && translatedTranscript.trim() !== '') {
      void speakWithPauses(translatedTranscript, targetLanguage);
    } else {
      setErrorMsg('Немає перекладеного тексту для озвучування.');
    }
  };

  const speakSummaryText = () => {
    if (
      summary &&
      summary.trim() !== '' &&
      summary.trim() !== 'Без резюме.'
    ) {
      void speakWithPauses(summary, targetLanguage);
    } else {
      setErrorMsg('Немає резюме для озвучування.');
    }
  };

  const clearResults = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
      setIsPlaying(false);
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioUrl(null);
    setTranscript('');
    setTranslatedTranscript('');
    setSummary('');
    setSmartGrowContext('');
    setErrorMsg('');
  };

  const handleSwapLanguages = () => {
    const tempSourceLang = sourceLanguage;
    const tempTargetLang = targetLanguage;
    setSourceLanguage(tempTargetLang);
    setTargetLanguage(tempSourceLang);
  };

  return (
    <>
      <div className="screen-scroll">
        <h1 className="screen-heading-center">🎙 Запис Лекції</h1>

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
          onSwapPress={handleSwapLanguages}
        />

        <div className="button-row">
          <button
            type="button"
            className={`btn btn-record ${isRecording ? 'recording' : ''}`}
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isProcessing || isSourceModalVisible || isTargetModalVisible}
          >
            {isRecording
              ? '⏹ Зупинити запис'
              : isProcessing
                ? '⏳ Обробка...'
                : '⏺ Почати запис'}
          </button>

          <button
            type="button"
            className="btn btn-play"
            onClick={isPlaying ? stopPlaying : playRecording}
            disabled={
              !audioUrl ||
              isRecording ||
              isProcessing ||
              isSourceModalVisible ||
              isTargetModalVisible
            }
          >
            {isPlaying ? '⏸ Зупинити' : '▶️ Прослухати'}
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          style={{ display: 'none' }}
          onChange={handleAudioFileUpload}
        />
        <button
          type="button"
          className="btn btn-upload"
          onClick={() => fileInputRef.current?.click()}
          disabled={isRecording || isProcessing}
        >
          📁 Завантажити аудіофайл
        </button>

        {(transcript || translatedTranscript || summary) && (
          <button
            type="button"
            className="btn btn-smartgrow"
            style={{ marginBottom: 14 }}
            onClick={() => setIsSmartGrowVisible(true)}
            disabled={
              isRecording ||
              isPlaying ||
              isProcessing ||
              isSourceModalVisible ||
              isTargetModalVisible
            }
          >
            💡 AI-помічник
          </button>
        )}

        {audioUrl && (
          <button
            type="button"
            className="btn btn-clear-orange"
            onClick={clearResults}
            disabled={
              isRecording ||
              isProcessing ||
              isSourceModalVisible ||
              isTargetModalVisible
            }
          >
            🗑️ Очистити Результати
          </button>
        )}

        <div className="lecture-card">
          <div className="section-header">
            Розпізнаний текст ({getLanguageName(sourceLanguage)}):
          </div>
          <div className="text-display-box">
            {isProcessing
              ? '⏳ Розпізнаємо мовлення...'
              : transcript || 'Текст буде тут після запису...'}
          </div>

          <div className="section-header">
            Переклад ({getLanguageName(targetLanguage)}):
          </div>
          <div className="text-display-box">
            {translatedTranscript || 'Переклад буде тут...'}
          </div>

          <div className="section-header">
            Резюме ({getLanguageName(targetLanguage)}):
          </div>
          <div className="text-display-box">
            {summary || 'Резюме буде тут...'}
          </div>

          {summary &&
            summary.trim() !== '' &&
            summary.trim() !== 'Без резюме.' && (
              <button
                type="button"
                className="btn btn-summary-speak"
                onClick={speakSummaryText}
                disabled={isRecording || isPlaying || isProcessing}
              >
                🔊 Озвучити резюме
              </button>
            )}
        </div>
      </div>

      {translatedTranscript && translatedTranscript.trim() !== '' && (
        <div className="bottom-actions-stack">
          <button
            type="button"
            className="btn btn-speak"
            onClick={speakTranslatedText}
            disabled={isRecording || isPlaying || isProcessing}
          >
            🔊 Озвучити переклад
          </button>
        </div>
      )}

      <LanguageModal
        visible={isSourceModalVisible}
        onClose={() => setIsSourceModalVisible(false)}
        onSelect={(langCode) => {
          setSourceLanguage(langCode);
          if (langCode === targetLanguage) {
            const newTarget =
              ALL_LANGUAGES.find((lang) => lang.code !== langCode)?.code ||
              'en';
            setTargetLanguage(newTarget);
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
          if (langCode === sourceLanguage) {
            const newSource =
              ALL_LANGUAGES.find((lang) => lang.code !== langCode)?.code ||
              'uk';
            setSourceLanguage(newSource);
          }
        }}
        currentLangCode={targetLanguage}
        modalTitle="Виберіть мову перекладу"
      />

      <SmartGrowPopup
        visible={isSmartGrowVisible}
        onClose={() => setIsSmartGrowVisible(false)}
        inputText={smartGrowContext}
        language={targetLanguage}
      />
    </>
  );
}
