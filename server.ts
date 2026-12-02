import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  isTrustedDevPreviewRequest,
  resolveAiAccessPolicy,
} from './src/utils/aiAccessPolicy';
import {
  offlineLecturePackage,
  offlineSmartGrowAnalyze,
  offlineTranslate,
} from './src/utils/offlineLinguaEngine';
import {
  cleanTextForDisplay,
  MAX_TEXT_CHARS,
  normalizeUkrainianErrorMessage,
} from './src/utils/textProcessing';
import {
  buildDemoVideoCues,
  normalizeSubtitleCues,
  type RawSubtitleSegment,
} from './src/utils/subtitles';
import { isValidGeminiVoice } from './src/utils/ttsPreferences';
import {
  normalizeSmartGrowStructured,
  parseSmartGrowFallbackText,
  structuredToPlainText,
} from './src/utils/smartGrowFormat';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = process.env.GEMINI_MODEL_PRIMARY || 'gemini-4-hydrogen';
const FALLBACK_MODEL =
  process.env.GEMINI_MODEL_FALLBACK || 'gemini-3.1-flash-lite';
const TRANSCRIBE_MODEL =
  process.env.GEMINI_MODEL_TRANSCRIBE || 'gemini-3.5-transcribe';
const TTS_MODEL =
  process.env.GEMINI_MODEL_TTS || 'gemini-3.8-flash-lite-tts';
const TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';
const MODEL_TIMEOUT_MS = 20_000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Заголовки безпеки HTTP
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://apis.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https://*.googleusercontent.com",
        "media-src 'self' blob: data:",
        "connect-src 'self' https://www.googleapis.com https://*.googleapis.com https://apis.google.com",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
      ].join('; ')
    );
  }
  next();
});

app.use(express.json({ limit: '25mb' }));

// Ковзний rate limiter на основі довіреного req.ip із регулярним очищенням пам'яті
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_AI_MAX = 30;
const RATE_LIMIT_METRICS_MAX = 60;
const ipAiRequests = new Map<string, number[]>();
const ipMetricRequests = new Map<string, number[]>();

setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of ipAiRequests.entries()) {
    const fresh = list.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) ipAiRequests.delete(ip);
    else ipAiRequests.set(ip, fresh);
  }
  for (const [ip, list] of ipMetricRequests.entries()) {
    const fresh = list.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) ipMetricRequests.delete(ip);
    else ipMetricRequests.set(ip, fresh);
  }
}, 5 * 60_000).unref();

function enforceRateLimit(
  store: Map<string, number[]>,
  maxRequests: number,
  req: express.Request,
  res: express.Response
): boolean {
  const clientIp = req.ip || 'unknown';
  const now = Date.now();
  const timestamps = (store.get(clientIp) || []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= maxRequests) {
    res.status(429).json({
      error:
        'Забагато запитів за хвилину. Зачекайте трохи та повторіть спробу.',
    });
    return false;
  }
  timestamps.push(now);
  store.set(clientIp, timestamps);
  return true;
}

function checkRateLimit(req: express.Request, res: express.Response): boolean {
  return enforceRateLimit(ipAiRequests, RATE_LIMIT_AI_MAX, req, res);
}

// Легка безкукова анонімна аналітика переглядів вкладок SPA (лише лічильники в пам'яті)
const ALLOWED_METRIC_TABS = new Set([
  'translate',
  'lecture',
  'camera',
  'dialogue',
  'video',
  'library',
  'classic-v1',
]);
const tabMetrics: Record<string, number> = {
  translate: 0,
  lecture: 0,
  camera: 0,
  dialogue: 0,
  video: 0,
  library: 0,
  'classic-v1': 0,
};

function createGeminiClient(apiKey: string, apiVersion?: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function runWithTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs = MODEL_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('TIMEOUT_EXCEEDED'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiCascade(
  buildRequest: (modelName: string, signal: AbortSignal) => Promise<string>,
  modelsToTry: string[] = [PRIMARY_MODEL, FALLBACK_MODEL],
  timeoutMs = MODEL_TIMEOUT_MS
): Promise<{ text: string; modelUsed: string }> {
  let lastError: unknown = null;

  for (const modelName of modelsToTry) {
    try {
      const text = await runWithTimeout(
        (signal) => buildRequest(modelName, signal),
        timeoutMs
      );
      if (text.trim()) {
        return { text: text.trim(), modelUsed: modelName };
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Усі спроби моделі Gemini завершилися невдачею.');
}

function getPolicyForRequest(req: express.Request) {
  const userKey =
    typeof req.headers['x-gemini-api-key'] === 'string'
      ? req.headers['x-gemini-api-key']
      : undefined;
  const devToken =
    typeof req.headers['x-developer-access-token'] === 'string'
      ? req.headers['x-developer-access-token']
      : undefined;

  return resolveAiAccessPolicy({
    nodeEnv: process.env.NODE_ENV,
    requestHost: req.headers.host,
    forwardedHost:
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined,
    originHeader:
      typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    appUrl: process.env.APP_URL,
    guestStrictMode: process.env.GUEST_STRICT_MODE,
    userApiKey: userKey,
    developerTokenHeader: devToken,
    expectedDeveloperToken: process.env.DEVELOPER_ACCESS_TOKEN,
    serverApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
  });
}

function getToneInstruction(tone: string): string {
  if (tone === 'formal') return 'Дотримуйся ділового та офіційного стилю.';
  if (tone === 'casual') return 'Дотримуйся природного розмовного стилю.';
  if (tone === 'academic') return 'Дотримуйся наукового та академічного стилю.';
  return 'Дотримуйся точного та природного нейтрального стилю.';
}

app.get('/api/health', (req, res) => {
  const guestStrictMode = process.env.GUEST_STRICT_MODE !== 'false';
  const devAutoUnlock = isTrustedDevPreviewRequest({
    nodeEnv: process.env.NODE_ENV,
    requestHost: req.headers.host,
    forwardedHost:
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined,
    originHeader:
      typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    appUrl: process.env.APP_URL,
  });

  res.json({
    status: 'ok',
    guestStrictMode,
    devAutoUnlock,
    service: 'linguascribe-ai',
    primaryModel: PRIMARY_MODEL,
    fallbackModel: FALLBACK_MODEL,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.get('/api/ai/policy', (req, res) => {
  const policy = getPolicyForRequest(req);
  res.json({
    mode: policy.mode,
    policyCode: policy.policyCode,
    devAutoUnlock: policy.devAutoUnlock,
    guestStrictMode: process.env.GUEST_STRICT_MODE !== 'false',
    geminiEnabled: policy.allowed,
    reason: policy.reason,
  });
});

app.post('/api/metrics/tab', (req, res) => {
  if (!enforceRateLimit(ipMetricRequests, RATE_LIMIT_METRICS_MAX, req, res)) {
    return;
  }
  const { tab } = req.body as { tab?: string };
  if (typeof tab === 'string' && ALLOWED_METRIC_TABS.has(tab)) {
    tabMetrics[tab] = (tabMetrics[tab] || 0) + 1;
  }
  res.json({ ok: true });
});

app.get('/api/metrics/summary', (req, res) => {
  if (!enforceRateLimit(ipMetricRequests, RATE_LIMIT_METRICS_MAX, req, res)) {
    return;
  }
  res.json({ tabs: tabMetrics });
});

app.post('/api/ai/ping-key', async (req, res) => {
  if (!checkRateLimit(req, res)) return;

  const headerKey =
    typeof req.headers['x-gemini-api-key'] === 'string'
      ? req.headers['x-gemini-api-key'].trim()
      : '';
  const bodyKey =
    typeof (req.body as { apiKey?: unknown })?.apiKey === 'string'
      ? ((req.body as { apiKey: string }).apiKey || '').trim()
      : '';

  const keyToTest = headerKey || bodyKey;
  if (!keyToTest) {
    res.status(400).json({
      ok: false,
      error: 'Введіть ваш API-ключ Gemini перед перевіркою з’єднання.',
    });
    return;
  }

  try {
    const ai = createGeminiClient(keyToTest);
    const response = await runWithTimeout((signal) =>
      ai.models.generateContent({
        model: PRIMARY_MODEL,
        contents: 'Відповідай одним словом: OK',
        config: {
          abortSignal: signal,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    if (response.text) {
      res.json({
        ok: true,
        model: PRIMARY_MODEL,
        message: 'З’єднання з Gemini успішно підтверджено.',
      });
      return;
    }

    res.status(502).json({
      ok: false,
      error: 'Модель повернула порожню відповідь під час перевірки ключа.',
    });
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    res.status(400).json({
      ok: false,
      error: normalizeUkrainianErrorMessage(raw),
    });
  }
});

async function handleTranslate(req: express.Request, res: express.Response) {
  if (!checkRateLimit(req, res)) return;

  const {
    text,
    fromLang = 'auto',
    toLang = 'uk',
    tone = 'neutral',
  } = req.body as {
    text?: string;
    fromLang?: string;
    toLang?: string;
    tone?: string;
  };

  if (!text || !text.trim()) {
    res.json({ translatedText: '', provider: 'offline' });
    return;
  }

  if (text.length > MAX_TEXT_CHARS) {
    res.status(400).json({
      error: `Текст перевищує допустимий ліміт у ${MAX_TEXT_CHARS} символів.`,
    });
    return;
  }

  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey) {
    res.json({
      translatedText: offlineTranslate(text, fromLang, toLang, tone),
      provider: 'guest_strict_offline',
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    return;
  }

  const toneInstruction = getToneInstruction(tone);

  try {
    const ai = createGeminiClient(policy.apiKey);
    const { text: translated, modelUsed } = await callGeminiCascade(
      async (modelName, signal) => {
        const result = await ai.models.generateContent({
          model: modelName,
          contents: `Переклади наступний текст із мови "${fromLang}" на мову "${toLang}". ${toneInstruction} Поверни ЛИШЕ готовий переклад без лапок, пояснень чи зайвих префіксів.\n\nТекст:\n${text}`,
          config: {
            abortSignal: signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        return result.text ?? '';
      }
    );

    res.json({
      translatedText: cleanTextForDisplay(translated),
      provider: 'gemini',
      model: modelUsed,
      mode: policy.mode,
    });
  } catch {
    res.json({
      translatedText: offlineTranslate(text, fromLang, toLang, tone),
      provider: 'offline-fallback',
      mode: policy.mode,
    });
  }
}

// Стримінг перекладу через Server-Sent Events (SSE)
app.post('/api/ai/translate/stream', async (req, res) => {
  if (!checkRateLimit(req, res)) return;

  const {
    text,
    fromLang = 'auto',
    toLang = 'uk',
    tone = 'neutral',
  } = req.body as {
    text?: string;
    fromLang?: string;
    toLang?: string;
    tone?: string;
  };

  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Введіть текст для перекладу.' });
    return;
  }

  if (text.length > MAX_TEXT_CHARS) {
    res.status(400).json({
      error: `Текст перевищує допустимий ліміт у ${MAX_TEXT_CHARS} символів.`,
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const writeEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey) {
    const offlineResult = offlineTranslate(text, fromLang, toLang, tone);
    const words = offlineResult.split(/(\s+)/);
    for (const part of words) {
      if (part) writeEvent({ delta: part });
    }
    writeEvent({
      done: true,
      provider: 'guest_strict_offline',
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    res.end();
    return;
  }

  const ai = createGeminiClient(policy.apiKey);
  const toneInstruction = getToneInstruction(tone);
  const prompt = `Переклади наступний текст із мови "${fromLang}" на мову "${toLang}". ${toneInstruction} Поверни ЛИШЕ готовий переклад без лапок, пояснень чи зайвих префіксів.\n\nТекст:\n${text}`;

  let streamedAny = false;
  for (const modelName of [PRIMARY_MODEL, FALLBACK_MODEL]) {
    if (streamedAny) break;
    try {
      await runWithTimeout(async (signal) => {
        const stream = await ai.models.generateContentStream({
          model: modelName,
          contents: prompt,
          config: {
            abortSignal: signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        for await (const chunk of stream) {
          const piece = chunk.text ?? '';
          if (piece) {
            streamedAny = true;
            writeEvent({ delta: piece });
          }
        }
      });

      if (streamedAny) {
        writeEvent({
          done: true,
          provider: 'gemini',
          model: modelName,
          mode: policy.mode,
        });
        res.end();
        return;
      }
    } catch {
      // Переходимо на запасну модель або локальний рушій
    }
  }

  if (!streamedAny) {
    const fallbackResult = offlineTranslate(text, fromLang, toLang, tone);
    writeEvent({ delta: fallbackResult });
    writeEvent({
      done: true,
      provider: 'offline-fallback',
      mode: policy.mode,
    });
  } else {
    writeEvent({ done: true, provider: 'gemini', mode: policy.mode });
  }
  res.end();
});

async function handleSmartGrow(req: express.Request, res: express.Response) {
  if (!checkRateLimit(req, res)) return;

  const {
    userPrompt,
    recognizedTextContext = '',
    targetLanguage = 'uk',
    history = [],
  } = req.body as {
    userPrompt?: string;
    recognizedTextContext?: string;
    targetLanguage?: string;
    history?: Array<{ role?: string; text?: string }>;
  };

  if (!userPrompt || !userPrompt.trim()) {
    res.status(400).json({ error: 'Будь ласка, введіть запитання.' });
    return;
  }

  if (
    userPrompt.length > MAX_TEXT_CHARS ||
    recognizedTextContext.length > MAX_TEXT_CHARS
  ) {
    res.status(400).json({
      error: `Запит або контекст перевищує ліміт у ${MAX_TEXT_CHARS} символів.`,
    });
    return;
  }

  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey) {
    const offlineText = offlineSmartGrowAnalyze(
      userPrompt,
      recognizedTextContext,
      targetLanguage
    );
    const structured = parseSmartGrowFallbackText(offlineText);
    res.json({
      response: structuredToPlainText(structured),
      structured,
      provider: 'guest_strict_offline',
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    return;
  }

  const normalizedHistory = Array.isArray(history)
    ? history
        .slice(-10)
        .filter(
          (item) =>
            item &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0 &&
            (item.role === 'user' || item.role === 'assistant')
        )
        .map((item) => ({
          role: item.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts: [{ text: String(item.text).slice(0, 4000) }],
        }))
    : [];

  const contentsPayload = [
    ...normalizedHistory,
    { role: 'user' as const, parts: [{ text: userPrompt }] },
  ];

  try {
    const ai = createGeminiClient(policy.apiKey);
    let resolvedStructured: ReturnType<typeof normalizeSmartGrowStructured> =
      null;

    const { modelUsed } = await callGeminiCascade(
      async (modelName, signal) => {
        const result = await ai.models.generateContent({
          model: modelName,
          contents: contentsPayload,
          config: {
            abortSignal: signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['sectionTitle', 'cards'],
              properties: {
                sectionTitle: {
                  type: Type.STRING,
                  description:
                    'Короткий заголовок розбору без цифр і символів розмітки (наприклад, "Лексичний та стилістичний розбір").',
                },
                cards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: [
                      'title',
                      'badge',
                      'body',
                      'insightLabel',
                      'insightText',
                    ],
                    properties: {
                      title: {
                        type: Type.STRING,
                        description:
                          'Коротка назва блоку (2-6 слів, без нумерації та Markdown).',
                      },
                      badge: {
                        type: Type.STRING,
                        description:
                          'Коротка мітка категорії (1-2 слова: Лексика, Синоніми, Стиль, Граматика, Приклад, Порада).',
                      },
                      body: {
                        type: Type.STRING,
                        description:
                          'Основне пояснення у 1-3 живих, природних реченнях літературною українською мовою без зірочок, решіток і кліше.',
                      },
                      insightLabel: {
                        type: Type.STRING,
                        description:
                          'Короткий підпис для виділеного блоку підказки (наприклад: "Мовне обґрунтування", "Живий приклад", "Практична порада").',
                      },
                      insightText: {
                        type: Type.STRING,
                        description:
                          '1-2 речення практичного обґрунтування, порівняння варіантів або живого прикладу вживання.',
                      },
                    },
                  },
                },
              },
            },
            systemInstruction: `Ти — досвідчений мовний редактор і викладач у студії LinguaScribe AI. Пиши живою, точною та природною літературною українською мовою так, ніби пояснюєш людині особисто — спокійно, змістовно і без зайвої води.

Суворо дотримуйся правил стилю:
1. Жодних шаблонних вступів і самозгадок («Ось структурована мовна довідка…», «Звісно…», «Нижче наведено…», «Текст належить до дискурсу…»). Починай одразу з суті.
2. Жодних символів Markdown (###, **, *, _ , \`) у жодному полі.
3. Обов’язково поверни масив cards із 2–4 змістовних блоків. Для первинного розбору тексту подай: ключову лексику й живі синоніми, природність звучання / ідіоматику та практичну граматичну деталь. Для уточнювального запитання користувача дай чітку відповідь по суті у 1–3 блоках із прикладом.
4. У кожному блоці заповни практичний інсайт (insightLabel + insightText): наприклад, чому одне слово тут звучить точніше за інше або як фразу вживають носії мови.

Враховуй попередній діалог у сесії. Цільова мова перекладу: ${targetLanguage}. Контекст тексту: "${recognizedTextContext}".`,
          },
        });

        const rawText = (result.text ?? '').trim();
        let parsedJson: unknown = null;
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          parsedJson = null;
        }
        const normalized = normalizeSmartGrowStructured(parsedJson);
        if (!normalized) {
          throw new Error('SMARTGROW_EMPTY_CARDS');
        }
        resolvedStructured = normalized;
        return rawText;
      }
    );

    if (!resolvedStructured) {
      throw new Error('SMARTGROW_EMPTY_CARDS');
    }

    res.json({
      response: structuredToPlainText(resolvedStructured),
      structured: resolvedStructured,
      provider: 'gemini',
      model: modelUsed,
      mode: policy.mode,
    });
  } catch {
    const offlineText = offlineSmartGrowAnalyze(
      userPrompt,
      recognizedTextContext,
      targetLanguage
    );
    const structured = parseSmartGrowFallbackText(offlineText);
    res.json({
      response: structuredToPlainText(structured),
      structured,
      provider: 'offline-fallback',
      mode: policy.mode,
    });
  }
}

async function handleOcr(req: express.Request, res: express.Response) {
  if (!checkRateLimit(req, res)) return;

  const {
    imageBase64,
    mimeType = 'image/jpeg',
    sourceLang = 'auto',
    targetLang = 'uk',
  } = req.body as {
    imageBase64?: string;
    mimeType?: string;
    sourceLang?: string;
    targetLang?: string;
  };

  if (!imageBase64) {
    res.status(400).json({ error: 'Зображення не надано.' });
    return;
  }

  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey) {
    const fallbackOriginal = policy.devAutoUnlock
      ? 'Середовище розробки AI Studio активне, але на сервері не задано GEMINI_API_KEY. Додайте GEMINI_API_KEY у Secrets або підключіть власний ключ Gemini (BYOK) у шапці.'
      : 'Демонстраційний зразок OCR: підключіть власний ключ Gemini (BYOK) у шапці, щоб розпізнавати текст із довільних фотографій.';
    res.json({
      text: fallbackOriginal,
      translatedText: offlineTranslate(fallbackOriginal, 'uk', targetLang),
      provider: 'guest_strict_offline',
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    return;
  }

  try {
    const ai = createGeminiClient(policy.apiKey);
    const { text: jsonRaw, modelUsed } = await callGeminiCascade(
      async (modelName, signal) => {
        const result = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: `Уважно зчитай увесь видимий текст із зображення, зберігаючи природні абзаци (підказка мови оригіналу: ${sourceLang}), та переклади його на мову "${targetLang}". Якщо тексту на фото немає, поверни порожні рядки.`,
              },
            ],
          },
          config: {
            abortSignal: signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                recognizedText: { type: Type.STRING },
                translatedText: { type: Type.STRING },
              },
            },
          },
        });
        return result.text ?? '{}';
      }
    );

    const parsed = JSON.parse(jsonRaw) as {
      recognizedText?: string;
      translatedText?: string;
    };
    const recognized = cleanTextForDisplay(parsed.recognizedText || '');
    const translated = cleanTextForDisplay(parsed.translatedText || '');

    res.json({
      text: recognized || '❌ Не вдалося розпізнати текст',
      translatedText: translated,
      provider: 'gemini',
      model: modelUsed,
      mode: policy.mode,
    });
  } catch {
    const fallbackOriginal =
      'Не вдалося завершити хмарне розпізнавання фото в межах ліміту. Спробуйте ще раз або перевірте ключ Gemini.';
    res.json({
      text: fallbackOriginal,
      translatedText: offlineTranslate(fallbackOriginal, 'uk', targetLang),
      provider: 'offline-fallback',
      mode: policy.mode,
    });
  }
}

async function handleLecture(
  req: express.Request,
  res: express.Response,
  rawBuffer?: Buffer
) {
  if (!checkRateLimit(req, res)) return;

  const sourceLang =
    (typeof req.headers['x-language-code'] === 'string' &&
      req.headers['x-language-code']) ||
    (typeof req.headers['x-source-lang'] === 'string' &&
      req.headers['x-source-lang']) ||
    (req.body as { sourceLang?: string })?.sourceLang ||
    'uk';
  const targetLang =
    (typeof req.headers['x-target-language'] === 'string' &&
      req.headers['x-target-language']) ||
    (typeof req.headers['x-target-lang'] === 'string' &&
      req.headers['x-target-lang']) ||
    (req.body as { targetLang?: string })?.targetLang ||
    'en';
  const mimeType =
    (typeof req.headers['content-type'] === 'string' &&
      !req.headers['content-type'].includes('application/json') &&
      req.headers['content-type'].split(';')[0]) ||
    (req.body as { mimeType?: string })?.mimeType ||
    'audio/webm';

  let audioBase64 =
    rawBuffer && rawBuffer.length > 0
      ? rawBuffer.toString('base64')
      : (req.body as { audioBase64?: string })?.audioBase64 || '';

  if (audioBase64.startsWith('data:')) {
    audioBase64 = audioBase64.split(',')[1] || '';
  }

  const transcriptHint =
    (req.body as { transcriptHint?: string })?.transcriptHint || '';

  if (transcriptHint.length > MAX_TEXT_CHARS) {
    res.status(400).json({
      error: `Текст лекції перевищує ліміт у ${MAX_TEXT_CHARS} символів.`,
    });
    return;
  }

  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey || (!audioBase64 && !transcriptHint)) {
    const demoPack = offlineLecturePackage({
      transcriptHint,
      sourceLang,
      targetLang,
    });
    res.json({
      ...demoPack,
      provider:
        !policy.allowed || !policy.apiKey
          ? 'guest_strict_offline'
          : demoPack.provider,
      text: demoPack.transcript,
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    return;
  }

  try {
    const ai = createGeminiClient(policy.apiKey);
    const { text: jsonRaw, modelUsed } = await callGeminiCascade(
      async (modelName, signal) => {
        const parts: Array<
          | { inlineData: { mimeType: string; data: string } }
          | { text: string }
        > = [];

        if (audioBase64) {
          parts.push({
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          });
        }

        parts.push({
          text: `${audioBase64 ? `Транскрибуй аудіозапис (мова: ${sourceLang}).` : `Опрацюй текст лекції: "${transcriptHint}".`} Далі виконай переклад на мову "${targetLang}", сформуй стисле структуроване резюме з 3–4 ключових тез мовою "${targetLang}" та виділи 3–5 найкорисніших слів/термінів для вивчення у вигляді навчальних карток.`,
        });

        const result = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            abortSignal: signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transcript: { type: Type.STRING },
                translatedText: { type: Type.STRING },
                summary: { type: Type.STRING },
                flashcards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      translation: { type: Type.STRING },
                      example: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        });
        return result.text ?? '{}';
      }
    );

    const parsed = JSON.parse(jsonRaw) as {
      transcript?: string;
      translatedText?: string;
      summary?: string;
      flashcards?: Array<{
        term?: string;
        translation?: string;
        example?: string;
      }>;
    };

    const transcript = cleanTextForDisplay(parsed.transcript || '');
    const translatedText = cleanTextForDisplay(parsed.translatedText || '');
    const summary = cleanTextForDisplay(parsed.summary || '');
    const flashcards = Array.isArray(parsed.flashcards)
      ? parsed.flashcards
          .filter((c) => c.term && c.translation)
          .map((c) => ({
            term: String(c.term).trim(),
            translation: String(c.translation).trim(),
            example: String(c.example || transcript.slice(0, 100)).trim(),
            sourceLang,
            targetLang,
          }))
      : [];

    res.json({
      text: transcript,
      transcript,
      translatedText,
      summary,
      flashcards,
      provider: 'gemini',
      model: modelUsed,
      mode: policy.mode,
    });
  } catch {
    const fallbackPack = offlineLecturePackage({
      transcriptHint,
      sourceLang,
      targetLang,
    });
    res.json({
      ...fallbackPack,
      text: fallbackPack.transcript,
      provider: 'offline-fallback',
      mode: policy.mode,
    });
  }
}

// Голосове розпізнавання коротких фраз для Перекладача (запасний шлях без Web SpeechRecognition)
app.post(
  '/api/ai/transcribe-voice',
  express.raw({ type: '*/*', limit: '20mb' }),
  async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawBuffer = req.body as Buffer;
    if (!rawBuffer || rawBuffer.length === 0) {
      res.status(400).json({ error: 'Аудіозапис порожній.' });
      return;
    }

    const sourceLang =
      (typeof req.headers['x-source-lang'] === 'string' &&
        req.headers['x-source-lang']) ||
      'auto';
    const mimeType =
      (typeof req.headers['content-type'] === 'string' &&
        req.headers['content-type'].split(';')[0]) ||
      'audio/webm';

    const policy = getPolicyForRequest(req);
    if (!policy.allowed || !policy.apiKey) {
      res.json({
        transcript: '',
        provider: 'guest_strict_offline',
        policyCode: policy.policyCode,
        devAutoUnlock: policy.devAutoUnlock,
        message: policy.devAutoUnlock
          ? 'Середовище розробки активне, але на сервері не задано GEMINI_API_KEY. Додайте ключ у Secrets або використайте диктування браузера.'
          : 'Для серверного розпізнавання голосу підключіть власний ключ Gemini (BYOK) у шапці або використайте диктування браузера.',
      });
      return;
    }

    try {
      const ai = createGeminiClient(policy.apiKey);
      const { text: transcript } = await callGeminiCascade(
        async (modelName, signal) => {
          const result = await ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: rawBuffer.toString('base64'),
                  },
                },
                {
                  text: `Точно розпізнай і запиши мовлення з аудіо (підказка мови: ${sourceLang}). Поверни ЛИШЕ текст без коментарів.`,
                },
              ],
            },
            config: {
              abortSignal: signal,
            },
          });
          return result.text ?? '';
        },
        [TRANSCRIBE_MODEL, PRIMARY_MODEL, FALLBACK_MODEL]
      );

      res.json({
        transcript: cleanTextForDisplay(transcript),
        provider: 'gemini',
      });
    } catch {
      res.json({
        transcript: '',
        provider: 'offline-fallback',
        message:
          'Не вдалося розпізнати голосове повідомлення. Повторіть запис або введіть текст вручну.',
      });
    }
  }
);

app.post(
  '/api/ai/video-subtitles',
  express.raw({ type: '*/*', limit: '30mb' }),
  async (req, res) => {
    if (!checkRateLimit(req, res)) return;

    const rawBuffer = req.body as Buffer;
    const isDemo = req.headers['x-demo-video'] === '1';
    const sourceLang =
      (typeof req.headers['x-source-lang'] === 'string' &&
        req.headers['x-source-lang']) ||
      'auto';
    const targetLang =
      (typeof req.headers['x-target-lang'] === 'string' &&
        req.headers['x-target-lang']) ||
      'uk';
    const mimeType =
      (typeof req.headers['content-type'] === 'string' &&
        req.headers['content-type'].split(';')[0]) ||
      'video/mp4';

    if ((!rawBuffer || rawBuffer.length === 0) && !isDemo) {
      res.status(400).json({ error: 'Відео- або аудіофайл не надано.' });
      return;
    }

    const policy = getPolicyForRequest(req);
    if (!policy.allowed || !policy.apiKey || isDemo) {
      const demoCues = buildDemoVideoCues(sourceLang, targetLang);
      res.json({
        detectedLanguage: sourceLang === 'auto' ? 'en' : sourceLang,
        cues: demoCues,
        provider:
          !policy.allowed || !policy.apiKey ? 'guest_strict_offline' : 'demo',
        mode: policy.mode,
        policyCode: policy.policyCode,
        devAutoUnlock: policy.devAutoUnlock,
      });
      return;
    }

    try {
      const ai = createGeminiClient(policy.apiKey);
      const { text: jsonRaw, modelUsed } = await callGeminiCascade(
        async (modelName, signal) => {
          const result = await ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: rawBuffer.toString('base64'),
                  },
                },
                {
                  text: `Уважно прослухай мовлення у відео або аудіодоріжці (підказка мови оригіналу: ${sourceLang}) і розбий його на природні фрази субтитрів тривалістю приблизно 2–5 секунд із точними таймкодами startMs та endMs (у мілісекундах від початку ролика). Для кожного сегмента запиши text мовою оригіналу та translatedText перекладом на мову "${targetLang}". Якщо мовлення відсутнє, поверни порожній масив segments.`,
                },
              ],
            },
            config: {
              abortSignal: signal,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  detectedLanguage: { type: Type.STRING },
                  segments: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        startMs: { type: Type.NUMBER },
                        endMs: { type: Type.NUMBER },
                        text: { type: Type.STRING },
                        translatedText: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          });
          return result.text ?? '{}';
        },
        [PRIMARY_MODEL, FALLBACK_MODEL],
        45_000
      );

      const parsed = JSON.parse(jsonRaw) as {
        detectedLanguage?: string;
        segments?: RawSubtitleSegment[];
      };

      const cues = normalizeSubtitleCues(
        Array.isArray(parsed.segments) ? parsed.segments : []
      );

      res.json({
        detectedLanguage: parsed.detectedLanguage || sourceLang,
        cues,
        provider: 'gemini',
        model: modelUsed,
        mode: policy.mode,
        policyCode: policy.policyCode,
        devAutoUnlock: policy.devAutoUnlock,
      });
    } catch {
      const fallbackCues = buildDemoVideoCues(sourceLang, targetLang);
      res.json({
        detectedLanguage: sourceLang,
        cues: fallbackCues,
        provider: 'offline-fallback',
        mode: policy.mode,
        policyCode: policy.policyCode,
        devAutoUnlock: policy.devAutoUnlock,
      });
    }
  }
);

app.post('/api/ai/tts', async (req, res) => {
  if (!checkRateLimit(req, res)) return;

  const {
    text,
    lang = 'uk',
    voiceName = 'Kore',
    tone = 'neutral',
  } = req.body as {
    text?: string;
    lang?: string;
    voiceName?: string;
    tone?: string;
  };

  const trimmedText = typeof text === 'string' ? cleanTextForDisplay(text) : '';
  if (!trimmedText) {
    res.status(400).json({ error: 'Текст для озвучення порожній.' });
    return;
  }

  if (trimmedText.length > 3000) {
    res.status(400).json({
      error: 'Фрагмент для одного запиту озвучення перевищує 3000 символів.',
    });
    return;
  }

  const safeVoice = isValidGeminiVoice(voiceName) ? voiceName : 'Kore';
  const policy = getPolicyForRequest(req);
  if (!policy.allowed || !policy.apiKey) {
    res.json({
      provider: 'guest_strict_offline',
      fallbackReason: 'no_key',
      mode: policy.mode,
      policyCode: policy.policyCode,
      devAutoUnlock: policy.devAutoUnlock,
    });
    return;
  }

  const styleHint =
    tone === 'formal'
      ? `Clear, natural, well-paced professional speaker in language ${lang} with accurate punctuation pauses`
      : tone === 'casual'
        ? `Warm, expressive, natural conversational native speaker in language ${lang} with natural pauses`
        : `Clear, articulate, natural native speaker in language ${lang} with smooth phrasing and punctuation pauses`;

  const ai = createGeminiClient(policy.apiKey, 'v1beta');
  const ttsModels = [TTS_MODEL, TTS_FALLBACK_MODEL];

  for (const modelName of ttsModels) {
    try {
      const response = await runWithTimeout(
        (signal) =>
          ai.models.generateContent({
            model: modelName,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: trimmedText,
                    speechMetadata: {
                      style: styleHint,
                    },
                  },
                ],
              },
            ],
            config: {
              abortSignal: signal,
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: safeVoice },
                },
              },
            },
          }),
        25_000
      );

      const audioPart = response.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data
      );
      const audioBase64 = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

      if (audioBase64) {
        res.json({
          audioBase64,
          mimeType,
          provider: 'gemini',
          model: modelName,
          voiceName: safeVoice,
          mode: policy.mode,
          policyCode: policy.policyCode,
          devAutoUnlock: policy.devAutoUnlock,
        });
        return;
      }
    } catch {
      // Перехід до резервної TTS-моделі або браузерного синтезу
    }
  }

  res.json({
    provider: 'offline-fallback',
    fallbackReason: 'quota_or_error',
    mode: policy.mode,
    policyCode: policy.policyCode,
    devAutoUnlock: policy.devAutoUnlock,
  });
});

app.post('/api/ai/translate', handleTranslate);
app.post('/api/ai/dialogue', handleTranslate);
app.post('/api/ai/smartgrow', handleSmartGrow);
app.post('/api/ai/ocr', handleOcr);
app.post('/api/ai/lecture', (req, res) => {
  void handleLecture(req, res);
});
app.post(
  '/api/ai/lecture/upload',
  express.raw({ type: '*/*', limit: '60mb' }),
  (req, res) => {
    void handleLecture(req, res, req.body as Buffer);
  }
);

// Сумісні маршрути для Класичної версії v1 (також працюють через єдиний Gemini-шлюз)
app.post('/api/translate', handleTranslate);
app.post('/api/smartgrow', handleSmartGrow);
app.post('/api/ocr', handleOcr);
app.post(
  '/api/transcribe',
  express.raw({ type: '*/*', limit: '50mb' }),
  (req, res) => {
    void handleLecture(req, res, req.body as Buffer);
  }
);

app.use(
  (
    err: { type?: string; status?: number },
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error:
          'Розмір медіафайлу перевищує безпечний ліміт сервера (30 МБ). Стисніть відео або скористайтеся автоматичним вилученням аудіо.',
      });
      return;
    }
    next(err);
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`LinguaScribe AI server listening on http://0.0.0.0:${PORT}`);
  });

  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 300_000;

  const shutdown = (signal: string) => {
    console.log(`Отримано сигнал ${signal}, завершуємо роботу сервера...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
