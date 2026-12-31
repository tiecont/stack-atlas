'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useLocale } from '@/features/i18n/locale-provider';
import { THEME_COOKIE_NAME } from '@/features/i18n/server';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'stack-atlas-theme';
const THEME_EVENT = 'stack-atlas:theme-change';
const COOKIE_MAX_AGE_SECONDS = 31_536_000;

export function resolvePreferredTheme(stored: string | null, prefersDark: boolean): ThemeMode {
  if (stored === 'dark' || stored === 'light') return stored;
  return prefersDark ? 'dark' : 'light';
}

function readThemeCookie(): ThemeMode | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === THEME_COOKIE_NAME) {
      const value = decodeURIComponent(rest.join('=')).trim().toLowerCase();
      if (value === 'dark' || value === 'light') return value;
    }
  }
  return null;
}

function writeThemeCookie(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

function readSnapshot(): ThemeMode {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function subscribeTheme(listener: () => void): () => void {
  window.addEventListener(THEME_EVENT, listener);
  return () => window.removeEventListener(THEME_EVENT, listener);
}

function applyTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, readSnapshot, () => 'light');
  const { t } = useLocale();
  const isDark = theme === 'dark';

  useEffect(() => {
    let stored: string | null = readThemeCookie();
    if (!stored) {
      try {
        stored = window.localStorage.getItem(STORAGE_KEY);
      } catch {
        stored = null;
      }
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(resolvePreferredTheme(stored, media.matches));

    const handleSystemChange = (event: MediaQueryListEvent) => {
      if (readThemeCookie()) return;
      try {
        if (window.localStorage.getItem(STORAGE_KEY)) return;
      } catch {
        // Ignore storage error and follow system preference.
      }
      applyTheme(event.matches ? 'dark' : 'light');
    };

    media.addEventListener('change', handleSystemChange);
    return () => media.removeEventListener('change', handleSystemChange);
  }, []);

  function toggleTheme() {
    const next: ThemeMode = isDark ? 'light' : 'dark';
    applyTheme(next);
    writeThemeCookie(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Theme still applies for the current session.
    }
  }

  return (
    <button
      className="theme-toggle"
      type="button"
      data-theme-toggle
      aria-pressed={isDark}
      aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      onClick={toggleTheme}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isDark ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        ) : (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </span>
      <span>{isDark ? t('theme.light') : t('theme.dark')}</span>
    </button>
  );
}
