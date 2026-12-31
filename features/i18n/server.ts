import {
  MESSAGES,
  NAMESPACE_MESSAGES,
  interpolateMessage,
  translate,
  type I18nNamespace,
  type Locale,
  type MessageKey,
  type TranslationParams,
} from './messages';

export const LOCALE_COOKIE_NAME = 'sa_locale';
export const THEME_COOKIE_NAME = 'sa_theme';

export type ResolvedTheme = 'light' | 'dark';

export function parseLocaleCookie(value: string | null | undefined): Locale | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'vi' || normalized === 'en') return normalized;
  return null;
}

export function resolveLocaleFromAcceptLanguage(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage || !acceptLanguage.trim()) return 'en';

  const candidates = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [rawTag, ...rawParams] = part.trim().split(';');
      const tag = (rawTag ?? '').trim().toLowerCase();
      let q = 1;
      for (const param of rawParams) {
        const [k, v] = param.trim().split('=');
        if (k?.trim().toLowerCase() === 'q' && v !== undefined) {
          const parsed = Number.parseFloat(v.trim());
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
            q = parsed;
          }
        }
      }
      return { tag, q, index };
    })
    .filter((entry) => entry.tag.length > 0 && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const candidate of candidates) {
    if (candidate.tag === 'vi' || candidate.tag.startsWith('vi-')) return 'vi';
    if (candidate.tag === 'en' || candidate.tag.startsWith('en-')) return 'en';
  }
  return 'en';
}

/**
 * CRIT-04 SSR locale resolution order:
 * 1. Explicit `sa_locale` cookie (`'vi'` | `'en'`)
 * 2. Negotiated `Accept-Language` header (`vi*` -> `'vi'`, `en*` -> `'en'`)
 * 3. Default `'en'` (keeps all Playwright E2E suites deterministic)
 */
export function resolveLocaleFromRequest(
  cookieValue: string | null | undefined,
  acceptLanguage: string | null | undefined,
): Locale {
  const fromCookie = parseLocaleCookie(cookieValue);
  if (fromCookie) return fromCookie;
  return resolveLocaleFromAcceptLanguage(acceptLanguage);
}

export function resolveThemeFromCookie(
  cookieValue: string | null | undefined,
): ResolvedTheme | undefined {
  const normalized = cookieValue?.trim().toLowerCase();
  if (normalized === 'dark' || normalized === 'light') return normalized;
  return undefined;
}

export function getServerTranslations(locale: Locale, namespace?: I18nNamespace) {
  if (!namespace) {
    return (key: MessageKey, params?: TranslationParams): string => translate(locale, key, params);
  }
  const nsTable = NAMESPACE_MESSAGES[locale]?.[namespace] ?? NAMESPACE_MESSAGES.en[namespace];
  const fallbackTable = NAMESPACE_MESSAGES.en[namespace];
  return (key: MessageKey, params?: TranslationParams): string => {
    const template = nsTable[key] ?? fallbackTable[key] ?? MESSAGES.en[key];
    return interpolateMessage(template, params);
  };
}
