export type DeveloperTokenAction =
  | { type: 'none' }
  | { type: 'set'; token: string }
  | { type: 'clear' };

const DEV_TOKEN_KEYS = ['dev-token', 'dev_token'];

export function parseDeveloperTokenFromHash(hash: string): DeveloperTokenAction {
  if (!hash || !hash.startsWith('#')) {
    return { type: 'none' };
  }

  const raw = hash.slice(1).trim();
  if (!raw) {
    return { type: 'none' };
  }

  const params = new URLSearchParams(raw);
  for (const key of DEV_TOKEN_KEYS) {
    if (!params.has(key)) continue;
    const value = (params.get(key) || '').trim();
    if (!value || value === 'clear' || value === 'off' || value === '0') {
      return { type: 'clear' };
    }
    return { type: 'set', token: value };
  }

  return { type: 'none' };
}

export function buildCleanPathAfterTokenStrip(
  pathname: string,
  search: string,
  hash: string
): string {
  const safePath = pathname || '/';
  const safeSearch = search || '';

  if (!hash || !hash.startsWith('#')) {
    return `${safePath}${safeSearch}${hash || ''}`;
  }

  const raw = hash.slice(1);
  const params = new URLSearchParams(raw);
  let removed = false;
  for (const key of DEV_TOKEN_KEYS) {
    if (params.has(key)) {
      params.delete(key);
      removed = true;
    }
  }

  if (!removed) {
    return `${safePath}${safeSearch}${hash}`;
  }

  const remaining = params.toString();
  return remaining
    ? `${safePath}${safeSearch}#${remaining}`
    : `${safePath}${safeSearch}`;
}

export interface ByokPromptPolicyInput {
  guestStrictMode?: boolean;
  devAutoUnlock?: boolean;
  hasStoredKey: boolean;
  isDeveloperAuthorized?: boolean;
  lastProvider?: string;
}

export function shouldShowByokPrompt(input: ByokPromptPolicyInput): boolean {
  if (input.hasStoredKey || input.isDeveloperAuthorized) {
    return false;
  }
  if (input.lastProvider === 'guest_strict_offline' && !input.devAutoUnlock) {
    return true;
  }
  if (input.guestStrictMode === true && input.devAutoUnlock === false) {
    return true;
  }
  return false;
}
