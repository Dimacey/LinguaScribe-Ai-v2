import { useState, useEffect, useCallback } from 'react';
import { fetchSmartGrowResponse } from '../services/api';

interface SmartGrowPopupProps {
  visible: boolean;
  onClose: () => void;
  inputText: string;
  language: string;
}

export default function SmartGrowPopup({
  visible,
  onClose,
  inputText,
  language,
}: SmartGrowPopupProps) {
  const [question, setQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [initialAnalysisDone, setInitialAnalysisDone] = useState(false);

  const askAI = useCallback(
    async (promptToUse: string, isInitial = false) => {
      if (!promptToUse.trim()) {
        setErrorMsg('Будь ласка, введіть запитання.');
        return;
      }

      setErrorMsg('');
      setLoading(true);
      if (!isInitial) {
        setQuestion('');
      }
      setAiResponse('');

      try {
        const response = await fetchSmartGrowResponse(
          promptToUse,
          inputText,
          language
        );
        setAiResponse(response);
        if (isInitial) {
          setInitialAnalysisDone(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Невідома помилка';
        setErrorMsg(msg);
        setAiResponse('❌ Помилка при запиті до AI.');
      } finally {
        setLoading(false);
      }
    },
    [inputText, language]
  );

  useEffect(() => {
    if (visible && inputText && inputText.trim() !== '' && !initialAnalysisDone) {
      const initialPrompt = `Я перекладаю текст. 
Ось контекст: "${inputText}"
Будь ласка, проаналізуй його і надай мені наступну інформацію:
1.  **Ключові слова та синоніми**: Виділи 3-5 ключових слів з перекладеного тексту (${language} мовою) та запропонуй до них 1-2 синоніми або пов'язані фрази.
2.  **Ідіоми/Культурні нюанси**: Якщо в тексті є ідіоми, прислів'я або культурно-специфічні вирази, поясни їх значення або запропонуй аналогічні вирази в ${language} мові. Якщо таких немає, просто зазнач "Без специфічних ідіом".
3.  **Додаткові граматичні коментарі (необов'язково)**: Якщо є цікаві граматичні конструкції або особливості, коротко поясни їх. Якщо нічого особливого, пропусти цей пункт.

Сформуй відповідь українською мовою, використовуючи чіткі заголовки для кожного розділу.`;

      void askAI(initialPrompt, true);
    } else if (!visible) {
      setQuestion('');
      setAiResponse('');
      setErrorMsg('');
      setInitialAnalysisDone(false);
    }
  }, [visible, inputText, language, initialAnalysisDone, askAI]);

  if (!visible) return null;

  return (
    <div className="modal-overlay" onClick={!loading ? onClose : undefined}>
      <div className="modal-card popup" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">💡 SmartGrow Асистент</h2>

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

        <div className="popup-label">Відповідь:</div>
        <div className="popup-response-box">
          {loading && !aiResponse
            ? '⏳ Зачекайте, аналізуємо...'
            : aiResponse || 'Відповідь зʼявиться тут... (або введіть запитання)'}
        </div>

        {initialAnalysisDone && (
          <>
            <div className="popup-label">Запитайте ще:</div>
            <textarea
              className="popup-input"
              placeholder="Що означає це слово? Або попросіть пояснити, спростити..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={loading}
            />
            <button
              type="button"
              className="popup-ask-btn"
              onClick={() => void askAI(question, false)}
              disabled={loading}
            >
              {loading ? '⏳ Зачекайте...' : '📨 Запитати GPT'}
            </button>
          </>
        )}

        {!initialAnalysisDone && !loading && (
          <p className="hint-text">
            Дочекайтесь автоматичного аналізу або введіть своє запитання.
          </p>
        )}

        <button
          type="button"
          className="popup-close-btn"
          onClick={onClose}
          disabled={loading}
        >
          ✖️ Закрити
        </button>
      </div>
    </div>
  );
}
