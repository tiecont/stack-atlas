import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { LocaleProvider } from '@/features/i18n/locale-provider';
import {
  LOCALE_COOKIE_NAME,
  THEME_COOKIE_NAME,
  resolveLocaleFromRequest,
  resolveThemeFromCookie,
} from '@/features/i18n/server';
import { ToastProvider } from '@/components/ui/toast';
import { siteOrigin } from '@/lib/content/urls';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    default: 'Stack Atlas',
    template: '%s · Stack Atlas',
  },
  description: 'Engineering knowledge, from code to infrastructure.',
  openGraph: {
    siteName: 'Stack Atlas',
    title: 'Stack Atlas',
    description: 'Engineering knowledge, from code to infrastructure.',
    type: 'website',
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const locale = resolveLocaleFromRequest(
    cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    headerStore.get('accept-language'),
  );
  const theme = resolveThemeFromCookie(cookieStore.get(THEME_COOKIE_NAME)?.value);

  return (
    <html lang={locale} data-theme={theme} suppressHydrationWarning>
      <body>
        <LocaleProvider initialLocale={locale}>
          <ToastProvider>{children}</ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
