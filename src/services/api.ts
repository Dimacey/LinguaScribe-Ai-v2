import { authFetch } from './authFetch';

export async function translateText(
  text: string,
  fromLang = 'auto',
  toLang: string
): Promise<string> {
  if (!text || !text.trim()) {
    return '';
  }

  try {
    const res = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, fromLang, toLang }),
    });

    const data = (await res.json()) as {
      translatedText?: string;
      error?: string;
    };
    if (!res.ok) {
      return data.error ? `❌ ${data.error}` : '❌ Помилка перекладу';
    }
    return typeof data.translatedText === 'string'
      ? data.translatedText
      : 'Помилка перекладу';
  } catch (error) {
    console.error('[TranslateService] Error:', error);
    return '❌ Помилка перекладу';
  }
}

export async function fetchSmartGrowResponse(
  userPrompt: string,
  recognizedTextContext: string,
  targetLanguage: string
): Promise<string> {
  const res = await authFetch('/api/smartgrow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userPrompt,
      recognizedTextContext,
      targetLanguage,
    }),
  });

  const data = (await res.json()) as { response?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data.response || '❌ Gemini не надав відповіді.';
}

export async function recognizeTextFromImage(
  imageBase64: string,
  mimeType = 'image/jpeg'
): Promise<string> {
  const res = await authFetch('/api/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const data = (await res.json()) as { text?: string; error?: string };
  if (!res.ok && !data.text) {
    return `❌ Помилка розпізнавання: ${data.error || res.statusText}`;
  }
  return data.text || '❌ Не вдалося розпізнати текст';
}

export async function transcribeAudio(
  audioBlob: Blob,
  languageCode = 'uk'
): Promise<string> {
  const res = await authFetch('/api/transcribe', {
    method: 'POST',
    headers: {
      'Content-Type': audioBlob.type || 'audio/webm',
      'x-language-code': languageCode,
    },
    body: audioBlob,
  });

  const data = (await res.json()) as { text?: string };
  return data.text || '❌ Не вдалося розпізнати мовлення.';
}
