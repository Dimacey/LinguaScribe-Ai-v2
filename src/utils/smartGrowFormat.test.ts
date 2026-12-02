import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSmartGrowStructured,
  parseSmartGrowFallbackText,
  stripMarkdownTokens,
  structuredToPlainText,
} from './smartGrowFormat';

test('stripMarkdownTokens прибирає сирі символи Markdown та шаблонний вступ ШІ', () => {
  const raw = [
    'Ось структурована мовна довідка на основі вашого перекладу:',
    '### 1. Ключові слова та синоніми',
    '* **to remain** (залишатися) — *to be left, to stay*',
    '- Вираз `pop-up window` використовується в інтерфейсах.',
  ].join('\n');

  const clean = stripMarkdownTokens(raw);
  assert.equal(clean.includes('###'), false);
  assert.equal(clean.includes('**'), false);
  assert.equal(clean.includes('`'), false);
  assert.equal(clean.includes('Ось структурована'), false);
  assert.match(clean, /to remain \(залишатися\) — to be left, to stay/);
});

test('normalizeSmartGrowStructured валідує JSON-картки й очищує випадковий Markdown', () => {
  const structured = normalizeSmartGrowStructured({
    sectionTitle: '### Розбір фрази',
    cards: [
      {
        title: '**Ключова лексика**',
        badge: 'Лексика',
        body: 'Дієслово *to remain* тут звучить природніше, ніж *to stay*.',
        insightLabel: 'Мовне обґрунтування',
        insightText: 'У повідомленнях інтерфейсу **to remain** підкреслює фінальний крок.',
      },
      {
        title: 'Порожній блок',
        body: '   ',
      },
    ],
  });

  assert.ok(structured);
  assert.equal(structured.sectionTitle, 'Розбір фрази');
  assert.equal(structured.cards.length, 1);
  assert.equal(structured.cards[0].index, 1);
  assert.equal(structured.cards[0].title, 'Ключова лексика');
  assert.equal(structured.cards[0].body.includes('*'), false);
  assert.equal(structured.cards[0].insightText?.includes('*'), false);
});

test('parseSmartGrowFallbackText розкладає нумеровані блоки в чисті картки без зірочок', () => {
  const text = [
    '1. Ключова лексика (Лексика):',
    'Слова resilience та clarity задають точний зміст речення.',
    'Практичний приклад: Speak with clarity.',
    '',
    '2. Граматична будова:',
    'Дієслово стоїть у теперішньому часі без зайвих зворотів.',
  ].join('\n');

  const parsed = parseSmartGrowFallbackText(text);
  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].title, 'Ключова лексика');
  assert.equal(parsed.cards[0].badge, 'Лексика');
  assert.equal(parsed.cards[0].insightLabel, 'Практичний приклад');
  assert.equal(parsed.cards[0].insightText, 'Speak with clarity.');
  assert.equal(parsed.cards[1].index, 2);

  const plain = structuredToPlainText(parsed);
  assert.equal(plain.includes('###'), false);
  assert.equal(plain.includes('**'), false);
});

test('parseSmartGrowFallbackText не виводить сирі дужки JSON при неповному об’єкті', () => {
  const brokenJson = '{"sectionTitle":"Лексичний аналіз"}';
  const parsed = parseSmartGrowFallbackText(brokenJson);
  assert.equal(parsed.sectionTitle, 'Лексичний аналіз');
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].body.includes('{'), false);
  assert.equal(parsed.cards[0].body.includes('"sectionTitle"'), false);
});
