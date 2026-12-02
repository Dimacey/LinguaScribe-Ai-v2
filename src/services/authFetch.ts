import {
  buildCleanPathAfterTokenStrip,
  parseDeveloperTokenFromHash,
} from '../utils/developerAccess';

const GEMINI_KEY_STORAGE_KEY = 'linguascribe_gemini_api_key';
const GEMINI_KEY_PERSISTENCE_KEY = 'linguascribe_gemini_key_mode';
const DEVELOPER_TOKEN_STORAGE_KEY = 'linguascribe_developer_token';

export type KeyPersistenceMode = 'local' | 'session';

export function getStoredGeminiKeyPersistence(): KeyPersistenceMode {
  try {
    const mode = localStorage.getItem(GEMINI_KEY_PERSISTENCE_KEY);
    if (mode === 'session') return 'session';
    return 'local';
  } catch {
    return 'local';
  }
}

export function getStoredGeminiApiKey(): string {
  try {
    const sessionVal = sessionStorage.getItem(GEMINI_KEY_STORAGE_KEY);
    if (sessionVal) return sessionVal;
    return localStorage.getItem(GEMINI_KEY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(
  key: string,
  mode: KeyPersistenceMode = getStoredGeminiKeyPersistence()
): void {
  const trimmed = key.trim();
  try {
    localStorage.setItem(GEMINI_KEY_PERSISTENCE_KEY, mode);
    if (!trimmed) {
      localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      return;
    }

    if (mode === 'session') {
      sessionStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
      localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
    } else {
      localStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
      sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
    }
  } catch {
    // Ігноруємо обмеження приватного режиму сховища
  }
}

export function clearStoredGeminiApiKey(): void {
  try {
    localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
    sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
  } catch {
    // Безшумно ігноруємо
  }
}

export function getStoredDeveloperToken(): string {
  try {
    return sessionStorage.getItem(DEVELOPER_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredDeveloperToken(token: string): void {
  const trimmed = token.trim();
  try {
    if (!trimmed) {
      sessionStorage.removeItem(DEVELOPER_TOKEN_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(DEVELOPER_TOKEN_STORAGE_KEY, trimmed);
  } catch {
    // Ігноруємо обмеження сховища
  }
}

export function clearStoredDeveloperToken(): void {
  try {
    sessionStorage.removeItem(DEVELOPER_TOKEN_STORAGE_KEY);
  } catch {
    // Безшумно ігноруємо
  }
}

export function syncDeveloperTokenFromLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const action = parseDeveloperTokenFromHash(window.location.hash);
  if (action.type === 'none') return false;

  if (action.type === 'set') {
    setStoredDeveloperToken(action.token);
  } else {
    clearStoredDeveloperToken();
  }

  try {
    const cleanUrl = buildCleanPathAfterTokenStrip(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    // Безшумно ігноруємо, якщо history API обмежено
  }
  return true;
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  const storedKey = getStoredGeminiApiKey().trim();
  if (storedKey && !headers.has('x-gemini-api-key')) {
    headers.set('x-gemini-api-key', storedKey);
  }
  const devToken = getStoredDeveloperToken().trim();
  if (devToken && !headers.has('x-developer-access-token')) {
    headers.set('x-developer-access-token', devToken);
  }
  return fetch(input, {
    ...init,
    headers,
  });
}
