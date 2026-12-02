import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isTrustedDevPreviewRequest,
  resolveAiAccessPolicy,
} from './aiAccessPolicy';

test('дозволяє серверний GEMINI_API_KEY у development на localhost без BYOK', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'localhost:3000',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: 'secret-dev',
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, true);
  assert.equal(res.mode, 'dev-server');
  assert.equal(res.policyCode, 'ai_studio_dev_bypass');
  assert.equal(res.devAutoUnlock, true);
  assert.equal(res.apiKey, 'server-gemini-key');
});

test('дозволяє серверний GEMINI_API_KEY у development на приватному ais-dev-*.run.app без BYOK', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'ais-dev-abc123.europe-west2.run.app',
    forwardedHost: 'ais-dev-abc123.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: undefined,
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, true);
  assert.equal(res.mode, 'dev-server');
  assert.equal(res.policyCode, 'ai_studio_dev_bypass');
  assert.equal(res.devAutoUnlock, true);
  assert.equal(res.apiKey, 'server-gemini-key');
});

test('суворо блокує серверний ключ у development при підміні Host: localhost разом із x-forwarded-host: ais-pre-*.run.app', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'localhost:3000',
    forwardedHost: 'ais-pre-mkb2qu3x.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: undefined,
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.policyCode, 'guest_strict_blocked');
  assert.equal(res.devAutoUnlock, false);
  assert.equal(res.apiKey, null);
});

test('блокує серверний ключ, якщо x-forwarded-host містить ланцюжок проксі з ais-pre-*.run.app', () => {
  const trusted = isTrustedDevPreviewRequest({
    nodeEnv: 'development',
    requestHost: 'localhost:3000',
    forwardedHost: 'localhost:3000, ais-pre-mkb2qu3x.europe-west2.run.app',
  });
  assert.equal(trusted, false);
});

test('суворо блокує серверний ключ у production для анонімних гостей навіть при підміні Host на localhost', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'production',
    requestHost: 'localhost:3000',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: 'secret-dev',
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.policyCode, 'guest_strict_blocked');
  assert.equal(res.devAutoUnlock, false);
  assert.equal(res.apiKey, null);
});

test('суворо блокує серверний ключ на публічному ais-pre-*.run.app через Origin у будь-якому NODE_ENV', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'localhost:3000',
    originHeader: 'https://ais-pre-mkb2qu3x.europe-west2.run.app',
    guestStrictMode: 'false',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: undefined,
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.policyCode, 'guest_strict_blocked');
});

test('суворо блокує кастомний домен при підміні Host на localhost через APP_URL', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'localhost:3000',
    appUrl: 'https://linguascribe.example.com',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: undefined,
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.policyCode, 'guest_strict_blocked');
});

test('надає найвищий пріоритет клієнтському ключу x-gemini-api-key (BYOK) у продакшні', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'production',
    requestHost: 'ais-pre-mkb2qu3x.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: 'AIzaSyUserPersonalKey123',
    developerTokenHeader: 'secret-dev',
    expectedDeveloperToken: 'secret-dev',
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, true);
  assert.equal(res.mode, 'byok');
  assert.equal(res.policyCode, 'byok');
  assert.equal(res.apiKey, 'AIzaSyUserPersonalKey123');
});

test('активує прихований режим розробника при збігу x-developer-access-token', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'production',
    requestHost: 'ais-pre-mkb2qu3x.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: 'secret-dev',
    expectedDeveloperToken: 'secret-dev',
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, true);
  assert.equal(res.mode, 'developer');
  assert.equal(res.policyCode, 'developer_token');
  assert.equal(res.apiKey, 'server-gemini-key');
});

test('відхиляє невірний DEVELOPER_ACCESS_TOKEN різної довжини у продакшні', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'production',
    requestHost: 'ais-pre-mkb2qu3x.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: 'wrong',
    expectedDeveloperToken: 'secret-dev-long-token',
    serverApiKey: 'server-gemini-key',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.policyCode, 'guest_strict_blocked');
});

test('повертає чітку причину у dev-середовищі, якщо GEMINI_API_KEY на сервері не задано', () => {
  const res = resolveAiAccessPolicy({
    nodeEnv: 'development',
    requestHost: 'ais-dev-abc123.europe-west2.run.app',
    guestStrictMode: 'true',
    userApiKey: undefined,
    developerTokenHeader: undefined,
    expectedDeveloperToken: undefined,
    serverApiKey: '',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.mode, 'offline-guest');
  assert.equal(res.devAutoUnlock, true);
  assert.match(res.reason, /GEMINI_API_KEY/);
});
