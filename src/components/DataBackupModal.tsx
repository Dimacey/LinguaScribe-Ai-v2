import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  validateAndParseBackup,
  type LinguaBackupPayload,
} from '../utils/backup';
import {
  DRIVE_BACKUP_FILE_NAME,
  DRIVE_FOLDER_NAME,
  inspectDriveBackupStatus,
  loadBackupFromGoogleDrive,
  saveBackupToGoogleDrive,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  type DriveAuthSnapshot,
  type DriveBackupMetadata,
} from '../services/googleDriveSync';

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

type DrivePendingAction = 'save' | 'restore' | null;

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
  const [driveAuth, setDriveAuth] = useState<DriveAuthSnapshot | null>(null);
  const [driveMeta, setDriveMeta] = useState<DriveBackupMetadata | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [drivePendingAction, setDrivePendingAction] =
    useState<DrivePendingAction>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeDriveAuth((snap) => {
      setDriveAuth(snap);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!visible || !driveAuth?.hasAccessToken) {
      if (!driveAuth?.hasAccessToken) setDriveMeta(null);
      return;
    }

    let cancelled = false;
    void inspectDriveBackupStatus()
      .then((meta) => {
        if (!cancelled) setDriveMeta(meta);
      })
      .catch(() => {
        // Статус підвантажиться при наступній дії користувача
      });

    return () => {
      cancelled = true;
    };
  }, [visible, driveAuth?.hasAccessToken]);

  if (!visible) return null;

  const isDriveConnected = Boolean(driveAuth?.user && driveAuth.hasAccessToken);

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

  const handleDriveSignIn = async () => {
    setDriveBusy(true);
    setStatusMessage(null);
    setDrivePendingAction(null);
    try {
      await signInWithGoogleDrive();
      const meta = await inspectDriveBackupStatus();
      setDriveMeta(meta);
      setStatusMessage({
        type: 'success',
        text: meta.exists
          ? `Google Drive підключено. Знайдено резервну копію у теці «${DRIVE_FOLDER_NAME}».`
          : `Google Drive підключено. Ви можете зберегти першу копію до теки «${DRIVE_FOLDER_NAME}».`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не вдалося підключити Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDriveSignOut = async () => {
    setDriveBusy(true);
    setDrivePendingAction(null);
    try {
      await signOutGoogleDrive();
      setDriveMeta(null);
      setStatusMessage({
        type: 'success',
        text: 'Сесію Google Drive завершено. Локальні дані у браузері збережено.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmDriveAction = async () => {
    if (!drivePendingAction) return;
    const action = drivePendingAction;
    setDrivePendingAction(null);
    setDriveBusy(true);
    setStatusMessage(null);

    try {
      if (action === 'save') {
        const savedMeta = await saveBackupToGoogleDrive(currentBackup);
        setDriveMeta(savedMeta);
        setStatusMessage({
          type: 'success',
          text: `Дані збережено у теці «${DRIVE_FOLDER_NAME}» (${DRIVE_BACKUP_FILE_NAME}).`,
        });
      } else {
        const { payload, metadata } = await loadBackupFromGoogleDrive();
        setDriveMeta(metadata);
        onRestoreBackup(payload, restoreMode);
        setStatusMessage({
          type: 'success',
          text: `Відновлено з Google Drive: записів ${payload.history.length}, карток ${payload.flashcards.length}.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Помилка синхронізації з Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const formatSyncDate = (iso: string | null) => {
    if (!iso) return null;
    try {
      return new Intl.DateTimeFormat('uk-UA', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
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
                Резервна копія та Google Drive
              </h2>
              <p className="text-xs text-slate-500">
                Локальний JSON-файл або синхронізація у теку «{DRIVE_FOLDER_NAME}»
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

        {/* Хмарна синхронізація з Google Drive */}
        <div className="mt-4 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-indigo-600 shrink-0" />
              <span className="text-sm font-semibold text-slate-900">
                Синхронізація з Google Drive
              </span>
            </div>
            {isDriveConnected && (
              <span className="inline-flex items-center rounded-md bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                Підключено
              </span>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Резервна копія зберігається у видимій теці{' '}
            <strong>«{DRIVE_FOLDER_NAME}»</strong> ({DRIVE_BACKUP_FILE_NAME}).
            Застосунок має доступ лише до створених ним файлів (
            <span className="font-mono">drive.file</span>), а токен авторизації
            зберігається тільки в оперативній пам’яті вкладки.
          </p>

          {!isDriveConnected ? (
            <div className="space-y-2">
              {driveAuth?.user && !driveAuth.hasAccessToken && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Ви увійшли як{' '}
                  <strong>{driveAuth.user.email || driveAuth.user.displayName}</strong>
                  , але після оновлення вкладки потрібно оновити дозвіл Google
                  Drive.
                </div>
              )}
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => void handleDriveSignIn()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                {driveBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>Увійти через Google (Google Drive)</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/80 bg-white px-3 py-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900">
                    {driveAuth?.user?.email ||
                      driveAuth?.user?.displayName ||
                      'Обліковий запис Google'}
                  </div>
                  <div className="text-slate-500">
                    {driveMeta?.exists
                      ? `Файл у Drive оновлено: ${formatSyncDate(driveMeta.modifiedTime)}`
                      : `Тека «${DRIVE_FOLDER_NAME}» ще без файлу бекапу`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {driveMeta?.folderId && (
                    <a
                      href={driveMeta.folderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-indigo-700 hover:bg-slate-100"
                    >
                      <span>Тека Drive</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() => void handleDriveSignOut()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    title="Вийти з облікового запису Google"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Вийти</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => setDrivePendingAction('save')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {driveBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  <span>Зберегти в Google Drive</span>
                </button>
                <button
                  type="button"
                  disabled={driveBusy || !driveMeta?.exists}
                  onClick={() => setDrivePendingAction('restore')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  <span>Завантажити з Drive</span>
                </button>
              </div>

              {drivePendingAction && (
                <div
                  role="alertdialog"
                  aria-label="Підтвердження операції з Google Drive"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"
                >
                  <p className="text-xs text-amber-950 font-medium leading-relaxed">
                    {drivePendingAction === 'save'
                      ? driveMeta?.exists
                        ? `Оновити файл «${DRIVE_BACKUP_FILE_NAME}» у теці «${DRIVE_FOLDER_NAME}» на вашому Google Drive? Попередня версія файлу буде замінена поточними даними (${currentBackup.history.length} записів, ${currentBackup.flashcards.length} карток).`
                        : `Створити теку «${DRIVE_FOLDER_NAME}» та зберегти в ній файл «${DRIVE_BACKUP_FILE_NAME}» на вашому Google Drive?`
                      : `Відновити дані з файлу «${DRIVE_BACKUP_FILE_NAME}» на Google Drive у вибраному режимі («${restoreMode === 'merge' ? 'Об’єднати з поточними' : 'Замінити все'}»)?`}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDrivePendingAction(null)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Скасувати
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmDriveAction()}
                      className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                    >
                      Підтвердити
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Режим відновлення (спільний для Google Drive та JSON-імпорту) */}
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="text-xs font-medium text-slate-700 mb-2">
              Режим відновлення (для Google Drive та JSON-файлу):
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
