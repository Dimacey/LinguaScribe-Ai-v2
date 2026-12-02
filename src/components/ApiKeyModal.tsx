import { useState, useEffect } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  getStoredGeminiKeyPersistence,
  setStoredGeminiApiKey,
  type KeyPersistenceMode,
} from '../services/authFetch';
import {
  fetchAiPolicy,
  pingGeminiKey,
  type AiPolicyInfo,
} from '../services/studioApi';

interface ApiKeyModalProps {
  visible: boolean;
  onClose: () => void;
  onPolicyChange?: (policy: AiPolicyInfo) => void;
}

export function ApiKeyModal({
  visible,
  onClose,
  onPolicyChange,
}: ApiKeyModalProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [persistence, setPersistence] = useState<KeyPersistenceMode>('local');
  const [policy, setPolicy] = useState<AiPolicyInfo | null>(null);
  const [pingStatus, setPingStatus] = useState<{
    type: 'idle' | 'success' | 'error';
    text: string;
  }>({ type: 'idle', text: '' });
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setApiKeyInput(getStoredGeminiApiKey());
    setPersistence(getStoredGeminiKeyPersistence());
    setPingStatus({ type: 'idle', text: '' });
    void fetchAiPolicy().then((info) => {
      setPolicy(info);
      onPolicyChange?.(info);
    });
  }, [visible, onPolicyChange]);

  if (!visible) return null;

  const handleSaveAndPing = async () => {
    const trimmed = apiKeyInput.trim();
    setIsChecking(true);
    setPingStatus({ type: 'idle', text: '' });
    try {
      const result = await pingGeminiKey(trimmed);
      if (result.ok) {
        setStoredGeminiApiKey(trimmed, persistence);
        setPingStatus({
          type: 'success',
          text:
            result.message ||
            (persistence === 'session'
              ? 'Ключ перевірено й збережено лише на поточну сесію.'
              : 'Ключ збережено локально й успішно перевірено.'),
        });
        const updated = await fetchAiPolicy();
        setPolicy(updated);
        onPolicyChange?.(updated);
      } else {
        setPingStatus({
          type: 'error',
          text: result.error || 'Не вдалося перевірити ключ Gemini.',
        });
      }
    } catch {
      setPingStatus({
        type: 'error',
        text: 'Помилка мережі під час перевірки ключа.',
      });
    } finally {
      setIsChecking(false);
    }
  };

  const handleClearKey = async () => {
    setApiKeyInput('');
    clearStoredGeminiApiKey();
    setPingStatus({
      type: 'idle',
      text: 'Персональний ключ видалено з браузера.',
    });
    const updated = await fetchAiPolicy();
    setPolicy(updated);
    onPolicyChange?.(updated);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="byok-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                Ключ Gemini (BYOK)
              </h2>
              <p className="text-xs text-slate-500">
                Зберігається виключно у вашому браузері без збереження на сервері
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити вікно ключа"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {policy && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
              <span>
                Поточний режим:{' '}
                {policy.mode === 'byok'
                  ? 'Персональний ключ (BYOK)'
                  : policy.mode === 'dev-server'
                    ? 'Середовище розробки (серверний ключ)'
                    : policy.mode === 'developer'
                      ? 'Авторизований доступ розробника'
                      : 'Гостьовий автономний режим'}
              </span>
            </div>
            <p className="mt-1 text-slate-600">{policy.reason}</p>
          </div>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="gemini-byok-input"
              className="block text-sm font-medium text-slate-800"
            >
              API-ключ Google Gemini
            </label>
            <input
              id="gemini-byok-input"
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              autoComplete="off"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-1.5">
              Режим зберігання ключа у браузері:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPersistence('local')}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  persistence === 'local'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Постійно (localStorage)
              </button>
              <button
                type="button"
                onClick={() => setPersistence('session')}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  persistence === 'session'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Лише до закриття вкладки
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Єдина модель Gemini забезпечує потоковий переклад, OCR фотографій,
            транскрибацію голосу і лекцій, картки слів та діалоги SmartGrow.
          </p>
        </div>

        {pingStatus.text && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs ${
              pingStatus.type === 'success'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : pingStatus.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {pingStatus.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
            )}
            <span>{pingStatus.text}</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleClearKey()}
            disabled={isChecking}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Очистити</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Закрити
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAndPing()}
              disabled={isChecking}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isChecking ? 'Перевірка…' : 'Перевірити і зберегти'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
