export interface LanguageItem {
  code: string;
  label: string;
}

export const ALL_LANGUAGES: LanguageItem[] = [
  { code: 'en', label: 'Англійська' },
  { code: 'uk', label: 'Українська' },
  { code: 'pl', label: 'Польська' },
  { code: 'de', label: 'Німецька' },
  { code: 'fr', label: 'Французька' },
  { code: 'es', label: 'Іспанська' },
  { code: 'it', label: 'Італійська' },
  { code: 'ru', label: 'Російська' },
  { code: 'zh', label: 'Китайська' },
  { code: 'ja', label: 'Японська' },
  { code: 'ko', label: 'Корейська' },
];

export function getLanguageName(code: string): string {
  const lang = ALL_LANGUAGES.find((l) => l.code === code);
  if (lang && typeof lang.label === 'string') {
    return lang.label;
  }
  if (code === 'auto') {
    return 'Авто';
  }
  return typeof code === 'string' ? code : '';
}
