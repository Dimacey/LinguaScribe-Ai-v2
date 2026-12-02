import { createHash, timingSafeEqual } from 'node:crypto';

export type AiAccessMode =
  | 'byok'
  | 'developer'
  | 'dev-server'
  | 'offline-guest';

export type AiAccessPolicyCode =
  | 'byok'
  | 'developer_token'
  | 'ai_studio_dev_bypass'
  | 'guest_strict_blocked';

export interface AiAccessInput {
  nodeEnv: string | undefined;
  requestHost: string | undefined;
  forwardedHost?: string | undefined;
  originHeader?: string | undefined;
  appUrl?: string | undefined;
  guestStrictMode: string | undefined;
  userApiKey: string | undefined;
  developerTokenHeader: string | undefined;
  expectedDeveloperToken: string | undefined;
  serverApiKey: string | undefined;
}

export interface AiAccessDecision {
  allowed: boolean;
  mode: AiAccessMode;
  policyCode: AiAccessPolicyCode;
  devAutoUnlock: boolean;
  apiKey: string | null;
  reason: string;
}

const PRIVATE_DEV_HOST_REGEX =
  /^(localhost|127\.0\.0\.1|\[::1\]|ais-dev-[a-z0-9.-]+\.run\.app)(:\d+)?$/i;

const PUBLIC_PREVIEW_HOST_REGEX = /^ais-pre-[a-z0-9.-]+\.run\.app(:\d+)?$/i;

function extractHostnames(value: string | undefined): string[] {
  if (!value) return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  return trimmed
    .split(',')
    .map((part) => {
      const candidate = part.trim();
      if (!candidate) return '';
      try {
        if (candidate.includes('://')) {
          return new URL(candidate).host.toLowerCase();
        }
        return candidate.toLowerCase();
      } catch {
        return candidate.toLowerCase();
      }
    })
    .filter(Boolean);
}

export function isTrustedDevPreviewRequest(params: {
  nodeEnv: string | undefined;
  requestHost: string | undefined;
  forwardedHost?: string | undefined;
  originHeader?: string | undefined;
  appUrl?: string | undefined;
}): boolean {
  if (params.nodeEnv !== 'development') {
    return false;
  }

  const hostEntries = extractHostnames(params.requestHost);
  if (hostEntries.length === 0) {
    return false;
  }

  const candidateHosts = [
    ...hostEntries,
    ...extractHostnames(params.forwardedHost),
    ...extractHostnames(params.originHeader),
    ...extractHostnames(params.appUrl),
  ];

  for (const candidate of candidateHosts) {
    if (PUBLIC_PREVIEW_HOST_REGEX.test(candidate)) {
      return false;
    }
    if (!PRIVATE_DEV_HOST_REGEX.test(candidate)) {
      return false;
    }
  }

  return true;
}

function safeTokenEquals(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function resolveAiAccessPolicy(input: AiAccessInput): AiAccessDecision {
  const isTrustedDev = isTrustedDevPreviewRequest({
    nodeEnv: input.nodeEnv,
    requestHost: input.requestHost,
    forwardedHost: input.forwardedHost,
    originHeader: input.originHeader,
    appUrl: input.appUrl,
  });

  const userKey = input.userApiKey?.trim() ?? '';
  if (userKey.length > 0) {
    return {
      allowed: true,
      mode: 'byok',
      policyCode: 'byok',
      devAutoUnlock: isTrustedDev,
      apiKey: userKey,
      reason: 'Використовується власний ключ Gemini користувача (BYOK).',
    };
  }

  const devHeader = input.developerTokenHeader?.trim() ?? '';
  const expectedDev = input.expectedDeveloperToken?.trim() ?? '';
  const serverKey = input.serverApiKey?.trim() ?? '';
  const devTokenMatched = safeTokenEquals(devHeader, expectedDev);

  if (devTokenMatched && serverKey.length > 0) {
    return {
      allowed: true,
      mode: 'developer',
      policyCode: 'developer_token',
      devAutoUnlock: isTrustedDev,
      apiKey: serverKey,
      reason: 'Авторизовано за прихованим токеном розробника.',
    };
  }

  if (isTrustedDev && serverKey.length > 0) {
    return {
      allowed: true,
      mode: 'dev-server',
      policyCode: 'ai_studio_dev_bypass',
      devAutoUnlock: true,
      apiKey: serverKey,
      reason: 'Приватне середовище розробки AI Studio — серверний ключ розблоковано автоматично.',
    };
  }

  if ((isTrustedDev || devTokenMatched) && serverKey.length === 0) {
    return {
      allowed: false,
      mode: 'offline-guest',
      policyCode: 'guest_strict_blocked',
      devAutoUnlock: isTrustedDev,
      apiKey: null,
      reason:
        'Приватне середовище розробки активне, але змінна GEMINI_API_KEY на сервері ще не задана. Додайте GEMINI_API_KEY у налаштування середовища AI Studio або вставте ключ у вікні «Ключ Gemini (BYOK)».',
    };
  }

  return {
    allowed: false,
    mode: 'offline-guest',
    policyCode: 'guest_strict_blocked',
    devAutoUnlock: false,
    apiKey: null,
    reason:
      'Активний гостьовий режим без витрат токенів автора. Для живого Gemini підключіть власний ключ у шапці.',
  };
}
