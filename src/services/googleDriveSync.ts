import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  validateAndParseBackup,
  type LinguaBackupPayload,
} from '../utils/backup';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export const DRIVE_FOLDER_NAME = 'LinguaScribe AI';
export const DRIVE_BACKUP_FILE_NAME = 'linguascribe-backup.json';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveAuthSnapshot {
  user: {
    uid: string;
    email: string | null;
    displayName: string | null;
  } | null;
  hasAccessToken: boolean;
  folderName: string;
}

export interface DriveBackupMetadata {
  exists: boolean;
  folderId: string | null;
  folderUrl: string;
  fileId: string | null;
  modifiedTime: string | null;
  size: number | null;
}

let cachedAccessToken: string | null = null;
let currentAuthUser: User | null = null;
let isSigningIn = false;
let authListenerInitialized = false;
const listeners = new Set<(snapshot: DriveAuthSnapshot) => void>();

function getFirebaseAuthInstance(): Auth {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

function buildDriveProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function getSnapshot(): DriveAuthSnapshot {
  return {
    user: currentAuthUser
      ? {
          uid: currentAuthUser.uid,
          email: currentAuthUser.email,
          displayName: currentAuthUser.displayName,
        }
      : null,
    hasAccessToken: Boolean(cachedAccessToken),
    folderName: DRIVE_FOLDER_NAME,
  };
}

function notifyListeners(): void {
  const snap = getSnapshot();
  listeners.forEach((cb) => cb(snap));
}

export function initDriveAuth(): DriveAuthSnapshot {
  if (!authListenerInitialized) {
    authListenerInitialized = true;
    try {
      const auth = getFirebaseAuthInstance();
      onAuthStateChanged(auth, (user) => {
        currentAuthUser = user;
        if (!user) {
          cachedAccessToken = null;
        } else if (!cachedAccessToken && !isSigningIn) {
          cachedAccessToken = null;
        }
        notifyListeners();
      });
    } catch {
      // Ігноруємо помилку ініціалізації в середовищі без браузерного DOM
    }
  }
  return getSnapshot();
}

export function subscribeDriveAuth(
  listener: (snapshot: DriveAuthSnapshot) => void
): () => void {
  initDriveAuth();
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getDriveAuthSnapshot(): DriveAuthSnapshot {
  return getSnapshot();
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user') {
    return 'Вхід через Google скасовано користувачем.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Браузер заблокував спливаюче вікно входу. Дозвольте спливаючі вікна для цього сайту й повторіть спробу.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Поточний домен ще не дозволений у налаштуваннях Firebase Authentication для цього проєкту.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Попередній запит входу ще виконується.';
  }
  return 'Не вдалося увійти через Google. Перевірте підключення до мережі та повторіть спробу.';
}

export async function signInWithGoogleDrive(): Promise<DriveAuthSnapshot> {
  const auth = getFirebaseAuthInstance();
  const provider = buildDriveProvider();

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Не вдалося отримати токен доступу Google Drive. Спробуйте ще раз і підтвердіть дозвіл.'
      );
    }
    currentAuthUser = result.user;
    cachedAccessToken = credential.accessToken;
    notifyListeners();
    return getSnapshot();
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.startsWith('Не вдалося отримати токен')
    ) {
      throw err;
    }
    throw new Error(mapFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  try {
    const auth = getFirebaseAuthInstance();
    await auth.signOut();
  } finally {
    cachedAccessToken = null;
    currentAuthUser = null;
    notifyListeners();
  }
}

function requireAccessToken(): string {
  if (!cachedAccessToken) {
    throw new Error(
      'Сесія Google Drive не активна в поточній вкладці. Натисніть «Увійти через Google», щоб авторизуватися.'
    );
  }
  return cachedAccessToken;
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = requireAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    cachedAccessToken = null;
    notifyListeners();
    throw new Error(
      'Термін дії токена Google Drive завершився. Натисніть «Увійти через Google», щоб оновити доступ.'
    );
  }

  return response;
}

interface DriveFileRecord {
  id: string;
  name?: string;
  modifiedTime?: string;
  size?: string;
}

async function findFolderId(): Promise<string | null> {
  const query = `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id, name)',
    spaces: 'drive',
    pageSize: '5',
  });

  const res = await driveFetch(`${DRIVE_FILES_API}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Помилка пошуку теки на Google Drive (${res.status}).`);
  }

  const data = (await res.json()) as { files?: DriveFileRecord[] };
  return data.files?.[0]?.id ?? null;
}

async function ensureFolderId(): Promise<string> {
  const existing = await findFolderId();
  if (existing) return existing;

  const res = await driveFetch(`${DRIVE_FILES_API}?fields=id,name`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!res.ok) {
    throw new Error(
      `Не вдалося створити теку «${DRIVE_FOLDER_NAME}» на Google Drive (${res.status}).`
    );
  }

  const created = (await res.json()) as DriveFileRecord;
  return created.id;
}

async function findBackupFileInFolder(
  folderId: string
): Promise<DriveFileRecord | null> {
  const query = `name = '${DRIVE_BACKUP_FILE_NAME}' and '${folderId}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id, name, modifiedTime, size)',
    spaces: 'drive',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
  });

  const res = await driveFetch(`${DRIVE_FILES_API}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(
      `Помилка перевірки файлу бекапу на Google Drive (${res.status}).`
    );
  }

  const data = (await res.json()) as { files?: DriveFileRecord[] };
  return data.files?.[0] ?? null;
}

function buildFolderUrl(folderId: string | null): string {
  return folderId
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`
    : 'https://drive.google.com/drive/my-drive';
}

export async function inspectDriveBackupStatus(): Promise<DriveBackupMetadata> {
  const folderId = await findFolderId();
  if (!folderId) {
    return {
      exists: false,
      folderId: null,
      folderUrl: buildFolderUrl(null),
      fileId: null,
      modifiedTime: null,
      size: null,
    };
  }

  const file = await findBackupFileInFolder(folderId);
  return {
    exists: Boolean(file),
    folderId,
    folderUrl: buildFolderUrl(folderId),
    fileId: file?.id ?? null,
    modifiedTime: file?.modifiedTime ?? null,
    size: file?.size ? Number(file.size) : null,
  };
}

export async function saveBackupToGoogleDrive(
  payload: LinguaBackupPayload
): Promise<DriveBackupMetadata> {
  const folderId = await ensureFolderId();
  const existingFile = await findBackupFileInFolder(folderId);

  const metadata = existingFile
    ? {
        name: DRIVE_BACKUP_FILE_NAME,
        mimeType: 'application/json',
      }
    : {
        name: DRIVE_BACKUP_FILE_NAME,
        mimeType: 'application/json',
        parents: [folderId],
      };

  const boundary = `linguascribe_${Date.now().toString(36)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingFile
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFile.id)}?uploadType=multipart&fields=id,name,modifiedTime,size`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size`;

  const res = await driveFetch(uploadUrl, {
    method: existingFile ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(
      `Не вдалося зберегти резервну копію на Google Drive (${res.status}).`
    );
  }

  const saved = (await res.json()) as DriveFileRecord;
  return {
    exists: true,
    folderId,
    folderUrl: buildFolderUrl(folderId),
    fileId: saved.id,
    modifiedTime: saved.modifiedTime ?? new Date().toISOString(),
    size: saved.size ? Number(saved.size) : null,
  };
}

export async function loadBackupFromGoogleDrive(): Promise<{
  payload: LinguaBackupPayload;
  metadata: DriveBackupMetadata;
}> {
  const status = await inspectDriveBackupStatus();
  if (!status.exists || !status.fileId) {
    throw new Error(
      `У теці «${DRIVE_FOLDER_NAME}» ще немає збереженої резервної копії.`
    );
  }

  const res = await driveFetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(status.fileId)}?alt=media`
  );
  if (!res.ok) {
    throw new Error(
      `Не вдалося завантажити файл із Google Drive (${res.status}).`
    );
  }

  const rawText = await res.text();
  const payload = validateAndParseBackup(rawText);
  return { payload, metadata: status };
}
