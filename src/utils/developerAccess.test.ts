import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCleanPathAfterTokenStrip,
  parseDeveloperTokenFromHash,
  shouldShowByokPrompt,
} from './developerAccess';

test('витягує dev-token із URL-хешу', () => {
  assert.deepEqual(parseDeveloperTokenFromHash('#dev-token=my-secret-123'), {
    type: 'set',
    token: 'my-secret-123',
  });
  assert.deepEqual(parseDeveloperTokenFromHash('#foo=bar&dev_token=abc'), {
    type: 'set',
    token: 'abc',
  });
});

test('розпізнає команди очищення dev-token у хеші', () => {
  assert.deepEqual(parseDeveloperTokenFromHash('#dev-token=clear'), {
    type: 'clear',
  });
  assert.deepEqual(parseDeveloperTokenFromHash('#dev-token=off'), {
    type: 'clear',
  });
  assert.deepEqual(parseDeveloperTokenFromHash('#dev-token='), {
    type: 'clear',
  });
});

test('ігнорує звичайні URL-хеші без dev-token', () => {
  assert.deepEqual(parseDeveloperTokenFromHash(''), { type: 'none' });
  assert.deepEqual(parseDeveloperTokenFromHash('#section-1'), { type: 'none' });
});

test('видаляє dev-token із URL і зберігає інші параметри шляху', () => {
  assert.equal(
    buildCleanPathAfterTokenStrip('/studio', '?lang=uk', '#dev-token=secret'),
    '/studio?lang=uk'
  );
  assert.equal(
    buildCleanPathAfterTokenStrip('/', '', '#tab=camera&dev-token=secret'),
    '/#tab=camera'
  );
  assert.equal(
    buildCleanPathAfterTokenStrip('/', '', '#keep=1'),
    '/#keep=1'
  );
});

test('shouldShowByokPrompt не показує підказку BYOK при devAutoUnlock=true, навіть якщо localStorage порожній', () => {
  assert.equal(
    shouldShowByokPrompt({
      guestStrictMode: true,
      devAutoUnlock: true,
      hasStoredKey: false,
    }),
    false
  );
});

test('shouldShowByokPrompt показує підказку при guest_strict_offline або guestStrictMode=true && devAutoUnlock=false', () => {
  assert.equal(
    shouldShowByokPrompt({
      guestStrictMode: true,
      devAutoUnlock: false,
      hasStoredKey: false,
    }),
    true
  );
  assert.equal(
    shouldShowByokPrompt({
      devAutoUnlock: false,
      hasStoredKey: false,
      lastProvider: 'guest_strict_offline',
    }),
    true
  );
  assert.equal(
    shouldShowByokPrompt({
      guestStrictMode: true,
      devAutoUnlock: false,
      hasStoredKey: true,
    }),
    false
  );
});
