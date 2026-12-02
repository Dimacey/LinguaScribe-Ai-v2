import { useRef, useState } from 'react';
import { Database, Download, Trash2, Upload, X } from 'lucide-react';
import {
  validateAndParseBackup,
  type LinguaBackupPayload,
} from '../utils/backup';

interface DataBackupModalProps {
  visible: boolean;
  onClose: () => void;
  currentBackup: LinguaBackupPayload;
  onRestoreBackup: (
    payload: LinguaBackupPayload,
    mode: 'merge' | 'replace'
  ) => void;
  onClearAllLocalData: () => void;
}

export function DataBackupModal({
  visible,
  onClose,
  currentBackup,
  onRestoreBackup,
  onClearAllLocalData,
}: DataBackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!visible) return null;

  const handleExportJson = () => {
    const json = JSON.stringify(currentBackup, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `linguascribe-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage({
      type: 'success',
      text: 'Резервну копію успішно збережено у файл JSON.',
    });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = validateAndParseBackup(String(reader.result || ''));
        onRestoreBackup(parsed, restoreMode);
        setStatusMessage({
          type: 'success',
          text: `Відновлено записів: ${parsed.history.length}, карток слів: ${parsed.flashcards.length}.`,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Не вдалося прочитати файл.';
        setStatusMessage({ type: 'error', text: message });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="backup-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                Резервна копія даних
              </h2>
              <p className="text-xs text-slate-500">
                Експорт, відновлення з JSON-файлу та керування локальним сховищем
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити вікно бекапу"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
          <div>
            <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {currentBackup.history.length}
            </div>
            <div className="text-xs text-slate-500">Записів в історії</div>
          </div>
          <div>
            <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {currentBackup.flashcards.length}
            </div>
            <div className="text-xs text-slate-500">Карток слів</div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="text-xs font-medium text-slate-700 mb-2">
              Режим відновлення з JSON-файлу:
            </div>
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  restoreMode === 'merge'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                Об’єднати з поточними
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  restoreMode === 'replace'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                Замінити все
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                <span>Завантажити .json</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-teal-700" />
                <span>Імпортувати .json</span>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Скинути всі локальні дані та ключ</span>
              </button>
            ) : (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                <p className="text-xs text-rose-900 font-medium">
                  Підтвердьте видалення історії, карток, чернеток і ключа Gemini
                  із цього браузера:
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllLocalData();
                      setConfirmReset(false);
                      setStatusMessage({
                        type: 'success',
                        text: 'Усі локальні дані та персональний ключ успішно видалено.',
                      });
                    }}
                    className="flex-1 rounded-lg bg-rose-600 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Так, очистити
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`mt-4 rounded-xl border p-3 text-xs ${
              statusMessage.type === 'success'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {statusMessage.text}
          </div>
        )}
      </div>
    </div>
  );
}
