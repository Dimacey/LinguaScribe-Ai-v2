export interface SmartGrowCard {
  index: number;
  title: string;
  badge?: string;
  body: string;
  insightLabel?: string;
  insightText?: string;
}

export interface SmartGrowStructuredResponse {
  sectionTitle: string;
  cards: SmartGrowCard[];
}

export function stripMarkdownTokens(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[*•-]\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,!?;:)]|$)/g, '$1$2')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?;:)]|$)/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(
      /^(?:Ось\s+(?:структурована|коротка|детальна|ваша)[^:\n]{0,80}:\s*|Звісно[,!]?\s*[^:\n]{0,60}:\s*|Нижче\s+наведено[^:\n]{0,80}:\s*)/iu,
      ''
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeSmartGrowStructured(
  raw: unknown,
  fallbackSectionTitle = 'Мовний розбір'
): SmartGrowStructuredResponse | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawCards = Array.isArray(obj.cards) ? obj.cards : [];

  const cards: SmartGrowCard[] = rawCards
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object')
    )
    .map((item, idx) => {
      const title = stripMarkdownTokens(String(item.title || '')).trim();
      const body = stripMarkdownTokens(String(item.body || '')).trim();
      const badge = stripMarkdownTokens(String(item.badge || '')).trim();
      const insightLabel = stripMarkdownTokens(
        String(item.insightLabel || '')
      ).trim();
      const insightText = stripMarkdownTokens(
        String(item.insightText || '')
      ).trim();

      return {
        index: idx + 1,
        title: title || `Пункт ${idx + 1}`,
        ...(badge ? { badge } : {}),
        body,
        ...(insightText
          ? {
              insightLabel: insightLabel || 'Мовне пояснення',
              insightText,
            }
          : {}),
      };
    })
    .filter((card) => card.body.length > 0);

  if (cards.length === 0) return null;

  const sectionTitle =
    stripMarkdownTokens(String(obj.sectionTitle || '')).trim() ||
    fallbackSectionTitle;

  return {
    sectionTitle,
    cards: cards.map((card, i) => ({ ...card, index: i + 1 })),
  };
}

export function structuredToPlainText(
  structured: SmartGrowStructuredResponse
): string {
  const parts = [structured.sectionTitle];
  for (const card of structured.cards) {
    const header = card.badge
      ? `${card.index}. ${card.title} (${card.badge})`
      : `${card.index}. ${card.title}`;
    parts.push(`${header}\n${card.body}`);
    if (card.insightText) {
      parts.push(`${card.insightLabel || 'Пояснення'}: ${card.insightText}`);
    }
  }
  return parts.join('\n\n').trim();
}

export function parseSmartGrowFallbackText(
  rawText: string,
  fallbackSectionTitle = 'Мовний розбір'
): SmartGrowStructuredResponse {
  const trimmedRaw = rawText.trim();
  if (trimmedRaw.startsWith('{') && trimmedRaw.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmedRaw) as Record<string, unknown>;
      const normalized = normalizeSmartGrowStructured(
        parsed,
        fallbackSectionTitle
      );
      if (normalized) return normalized;
      return {
        sectionTitle:
          stripMarkdownTokens(String(parsed.sectionTitle || '')).trim() ||
          fallbackSectionTitle,
        cards: [
          {
            index: 1,
            title: 'Розбір контексту',
            body: 'Не вдалося сформувати детальний розбір. Спробуйте уточнити запитання нижче.',
          },
        ],
      };
    } catch {
      // Продовжуємо як зі звичайним текстом
    }
  }

  const cleaned = stripMarkdownTokens(rawText);
  if (!cleaned) {
    return {
      sectionTitle: fallbackSectionTitle,
      cards: [
        {
          index: 1,
          title: 'Розбір контексту',
          body: 'Відповідь відсутня.',
        },
      ],
    };
  }

  const lines = cleaned.split('\n');
  const cards: SmartGrowCard[] = [];
  let currentTitle = '';
  let currentBadge = '';
  let currentBody: string[] = [];
  let currentInsightLabel = '';
  let currentInsightText = '';
  let sectionTitle = fallbackSectionTitle;

  const flushCard = () => {
    const body = currentBody.join(' ').replace(/\s{2,}/g, ' ').trim();
    if (!body && !currentTitle) return;
    cards.push({
      index: cards.length + 1,
      title: currentTitle || `Пояснення ${cards.length + 1}`,
      ...(currentBadge ? { badge: currentBadge } : {}),
      body: body || currentTitle,
      ...(currentInsightText
        ? {
            insightLabel: currentInsightLabel || 'Практична порада',
            insightText: currentInsightText,
          }
        : {}),
    });
    currentTitle = '';
    currentBadge = '';
    currentBody = [];
    currentInsightLabel = '';
    currentInsightText = '';
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (currentBody.length > 0 && !currentTitle) {
        flushCard();
      }
      continue;
    }

    const numberedMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (numberedMatch) {
      flushCard();
      let heading = numberedMatch[2].replace(/:$/, '').trim();
      const parenBadge = heading.match(/^(.+?)\s*\(([^()]{2,28})\)$/);
      if (parenBadge) {
        heading = parenBadge[1].trim();
        currentBadge = parenBadge[2].trim();
      }
      currentTitle = heading;
      continue;
    }

    const insightMatch = line.match(
      /^(Мовне обґрунтування|Мовний нюанс|Практична порада|Практичний приклад|Приклад уживання|Порада|Пояснення)\s*:\s*(.+)$/iu
    );
    if (insightMatch) {
      currentInsightLabel = insightMatch[1].trim();
      currentInsightText = insightMatch[2].trim();
      continue;
    }

    if (
      cards.length === 0 &&
      !currentTitle &&
      currentBody.length === 0 &&
      line.length <= 54 &&
      !/[.!?]$/.test(line)
    ) {
      sectionTitle = line.replace(/:$/, '');
      continue;
    }

    currentBody.push(line);
  }

  flushCard();

  if (cards.length === 0) {
    return {
      sectionTitle,
      cards: [
        {
          index: 1,
          title: 'Розбір тексту',
          body: cleaned,
        },
      ],
    };
  }

  return {
    sectionTitle,
    cards,
  };
}
