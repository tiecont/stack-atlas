'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { translate, type Locale, type MessageKey, type TranslationParams } from './messages';
import { LOCALE_COOKIE_NAME, parseLocaleCookie } from './server';

const LOCALE_STORAGE_KEY = 'stack-atlas-locale';
const LOCALE_EVENT = 'stack-atlas:locale-change';
const COOKIE_MAX_AGE_SECONDS = 31_536_000;

function readLocaleCookie(): Locale | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === LOCALE_COOKIE_NAME) {
      return parseLocaleCookie(decodeURIComponent(rest.join('=')));
    }
  }
  return null;
}

function readStoredLocale(fallback: Locale = 'en'): Locale {
  if (typeof window === 'undefined') return fallback;
  const fromCookie = readLocaleCookie();
  if (fromCookie) return fromCookie;
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch {
    // Ignore storage errors and fall back to SSR/default locale.
  }
  if (typeof document !== 'undefined') {
    const docLang = parseLocaleCookie(document.documentElement.lang);
    if (docLang) return docLang;
  }
  return fallback;
}

function writeLocaleCookie(next: Locale): void {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LOCALE_COOKIE_NAME}=${next}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

function subscribeLocale(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === LOCALE_STORAGE_KEY) listener();
  };
  window.addEventListener(LOCALE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(LOCALE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

type LocaleContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: MessageKey, params?: TranslationParams) => string;
};

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (key, params) => translate('en', key, params),
});

export function LocaleProvider({
  children,
  initialLocale = 'en',
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const getClientSnapshot = useCallback(() => readStoredLocale(initialLocale), [initialLocale]);
  const getServerSnapshot = useCallback(() => initialLocale, [initialLocale]);

  const locale = useSyncExternalStore<Locale>(
    subscribeLocale,
    getClientSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
    writeLocaleCookie(next);
    document.documentElement.lang = next;
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key: MessageKey, params?: TranslationParams) => translate(locale, key, params),
    }),
    [locale, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

export function LocaleSwitcher() {
  const { locale, setLocale, t } = useLocale();
  const nextLocale: Locale = locale === 'en' ? 'vi' : 'en';
  return (
    <button
      className="locale-toggle"
      type="button"
      aria-label={locale === 'en' ? t('locale.switchToVi') : t('locale.switchToEn')}
      aria-pressed={locale === 'vi'}
      data-locale-toggle
      onClick={() => setLocale(nextLocale)}
    >
      {locale === 'en' ? 'EN / VI' : 'VI / EN'}
    </button>
  );
}
