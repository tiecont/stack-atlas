import { EN_MESSAGES, EN_NAMESPACES, type I18nNamespace, type MessageKey } from './dictionaries/en';
import { VI_MESSAGES, VI_NAMESPACES } from './dictionaries/vi';

export type Locale = 'en' | 'vi';
export type { I18nNamespace, MessageKey };
export type TranslationParams = Readonly<Record<string, string | number>>;

export const I18N_NAMESPACES = Object.freeze(Object.keys(EN_NAMESPACES) as I18nNamespace[]);

export const NAMESPACE_MESSAGES: Readonly<
  Record<Locale, Readonly<Record<I18nNamespace, Readonly<Record<string, string>>>>>
> = Object.freeze({
  en: EN_NAMESPACES,
  vi: VI_NAMESPACES,
});

export const MESSAGES: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> =
  Object.freeze({
    en: EN_MESSAGES,
    vi: VI_MESSAGES,
  });

const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

export function interpolateMessage(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_PATTERN, (match, token: string) => {
    if (!Object.hasOwn(params, token)) return match;
    return String(params[token]);
  });
}

export function translate(locale: Locale, key: MessageKey, params?: TranslationParams): string {
  const table = MESSAGES[locale] ?? MESSAGES.en;
  const template = table[key] ?? MESSAGES.en[key];
  return interpolateMessage(template, params);
}
