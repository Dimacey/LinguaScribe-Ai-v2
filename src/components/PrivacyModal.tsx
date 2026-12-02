import { Shield, X } from 'lucide-react';

interface PrivacyModalProps {
  visible: boolean;
  onClose: () => void;
}

export function PrivacyModal({ visible, onClose }: PrivacyModalProps) {
  if (!visible) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="privacy-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Приватність і безпека даних
              </h2>
              <p className="text-xs text-slate-500">
                Прозорі правила обробки тексту, голосу, фото й ключів
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити довідку про приватність"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="mt-4 space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc list-inside">
          <li>
            <strong>Локальне зберігання:</strong> історія перекладів, картки слів,
            незавершені чернетки та базові мови зберігаються лише у вашому
            браузері.
          </li>
          <li>
            <strong>Ключ Gemini (BYOK):</strong> може зберігатися постійно або
            лише до закриття вкладки (`sessionStorage`) і ніколи не зберігається
            у базі даних сервера.
          </li>
          <li>
            <strong>Камера й мікрофон:</strong> ви можете надати та миттєво
            скасувати активний доступ усередині будь-якої студії; аудіо та фото
            передаються на обробку лише під час виконання вашої дії.
          </li>
          <li>
            <strong>Резервна копія на Google Drive:</strong> за вашим бажанням
            дані зберігаються лише у видимій теці «LinguaScribe AI» (
            <span className="font-mono text-xs">drive.file</span>); токен
            доступу не записується в <code>localStorage</code> і зберігається
            лише в оперативній пам’яті вкладки.
          </li>
          <li>
            <strong>Аналітика без cookie:</strong> рахується лише сумарна
            кількість переходів між вкладками без збереження персональних даних.
          </li>
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Зрозуміло
        </button>
      </div>
    </div>
  );
}
