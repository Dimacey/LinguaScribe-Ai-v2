import { useState } from 'react';
import { translateText } from '../services/api';
import { speakWithPauses } from '../services/tts';
import LanguageModal from './LanguageModal';
import LanguageSelectorButtons from './LanguageSelectorButtons';
import SmartGrowPopup from './SmartGrowPopup';

export default function TranslateScreen() {
  const [text, setText] = useState('');
  const [translated, setTranslated] = useState('');
  const [fromLang, setFromLang] = useState('en');
  const [toLang, setToLang] = useState('uk');
  const [isFromModalVisible, setIsFromModalVisible] = useState(false);
  const [isToModalVisible, setIsToModalVisible] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);

  const [isSmartGrowVisible, setIsSmartGrowVisible] = useState(false);
  const [aiContextText, setAiContextText] = useState('');

  const handleTranslate = async () => {
    if (!text.trim()) {
      setTranslated('');
      return;
    }
    setIsTranslating(true);
    setTranslated('Зачекайте, перекладаємо...');
    try {
      const result = await translateText(text, fromLang, toLang);
      setTranslated(typeof result === 'string' ? result : 'Помилка перекладу');
    } catch (error) {
      console.error('Translation error:', error);
      setTranslated('Помилка перекладу');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSpeak = () => {
    if (translated.trim()) {
      void speakWithPauses(translated, toLang);
    }
  };

  const handleSwapLanguages = () => {
    const tempFrom = fromLang;
    const tempTo = toLang;
    setFromLang(tempTo);
    setToLang(tempFrom);
    setText(translated);
    setTranslated(text);
  };

  return (
    <>
      <div className="screen-scroll">
        <h1 className="screen-heading">🌐 Перекладач</h1>

        <textarea
          className="text-area-input"
          placeholder="Введіть текст"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />

        <LanguageSelectorButtons
          fromLang={fromLang}
          toLang={toLang}
          onFromPress={() => setIsFromModalVisible(true)}
          onToPress={() => setIsToModalVisible(true)}
          onSwapPress={handleSwapLanguages}
        />

        <button
          type="button"
          className="btn btn-translate"
          onClick={handleTranslate}
          disabled={isTranslating}
        >
          {isTranslating ? '⏳ Перекладаємо...' : '🔄 Перекласти'}
        </button>

        <div className="section-header">Переклад:</div>
        <div className="text-display-box">{translated}</div>
      </div>

      {translated !== '' && (
        <div className="bottom-actions-stack">
          <button
            type="button"
            className="btn btn-smartgrow"
            onClick={() => {
              setAiContextText(
                `Оригінальний текст: "${text}"\nПереклад: "${translated}"`
              );
              setIsSmartGrowVisible(true);
            }}
          >
            💡 AI-помічник
          </button>

          <button
            type="button"
            className="btn btn-speak"
            onClick={handleSpeak}
          >
            🔊 Озвучити
          </button>
        </div>
      )}

      <LanguageModal
        visible={isFromModalVisible}
        onClose={() => setIsFromModalVisible(false)}
        onSelect={setFromLang}
        currentLangCode={fromLang}
        modalTitle="Виберіть мову оригіналу"
      />

      <LanguageModal
        visible={isToModalVisible}
        onClose={() => setIsToModalVisible(false)}
        onSelect={setToLang}
        currentLangCode={toLang}
        modalTitle="Виберіть мову перекладу"
      />

      <SmartGrowPopup
        visible={isSmartGrowVisible}
        onClose={() => setIsSmartGrowVisible(false)}
        inputText={aiContextText}
        language={toLang}
      />
    </>
  );
}
