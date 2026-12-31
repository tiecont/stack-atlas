import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EN_MESSAGES, EN_NAMESPACES } from '../../features/i18n/dictionaries/en/index.ts';
import { VI_MESSAGES, VI_NAMESPACES } from '../../features/i18n/dictionaries/vi/index.ts';
import { I18N_NAMESPACES, MESSAGES, translate } from '../../features/i18n/messages.ts';
import {
  getServerTranslations,
  resolveLocaleFromRequest,
  resolveThemeFromCookie,
} from '../../features/i18n/server.ts';

function extractPlaceholders(value) {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return [...new Set(matches)].sort();
}

test('10 i18n namespaces have exact 1:1 EN/VI key parity, zero duplicates, and zero empty values', () => {
  const enNamespaces = Object.keys(EN_NAMESPACES).sort();
  const viNamespaces = Object.keys(VI_NAMESPACES).sort();
  assert.equal(enNamespaces.length, 10);
  assert.deepEqual(enNamespaces, viNamespaces);
  assert.deepEqual([...I18N_NAMESPACES].sort(), enNamespaces);

  const seenAcrossNamespaces = new Set();
  let totalKeys = 0;

  for (const ns of enNamespaces) {
    const enDict = EN_NAMESPACES[ns];
    const viDict = VI_NAMESPACES[ns];
    const enKeys = Object.keys(enDict).sort();
    const viKeys = Object.keys(viDict).sort();

    assert.ok(enKeys.length >= 25, `Namespace "${ns}" should contain substantial keys`);
    assert.deepEqual(enKeys, viKeys, `Namespace "${ns}" EN/VI key mismatch`);

    for (const key of enKeys) {
      assert.equal(
        seenAcrossNamespaces.has(key),
        false,
        `Duplicate i18n key across namespaces: ${key}`,
      );
      seenAcrossNamespaces.add(key);
      totalKeys += 1;

      const enVal = enDict[key];
      const viVal = viDict[key];
      assert.equal(typeof enVal, 'string');
      assert.equal(typeof viVal, 'string');
      assert.ok(enVal.trim().length > 0, `Empty EN string for key "${key}"`);
      assert.ok(viVal.trim().length > 0, `Empty VI string for key "${key}"`);

      const enPlaceholders = extractPlaceholders(enVal);
      const viPlaceholders = extractPlaceholders(viVal);
      assert.deepEqual(
        viPlaceholders,
        enPlaceholders,
        `Placeholder mismatch for key "${key}": EN=${enPlaceholders.join(',')} VI=${viPlaceholders.join(',')}`,
      );
    }
  }

  assert.ok(totalKeys >= 500, `Expected >= 500 total i18n keys, found ${totalKeys}`);
  assert.deepEqual(Object.keys(EN_MESSAGES).sort(), Object.keys(VI_MESSAGES).sort());
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), [...seenAcrossNamespaces].sort());
  assert.deepEqual(Object.keys(MESSAGES.vi).sort(), [...seenAcrossNamespaces].sort());
});

test('translate and getServerTranslations interpolate placeholders cleanly across both locales', () => {
  assert.equal(
    translate('en', 'catalog.moduleLessonsCount', { modules: 6, lessons: 42 }),
    '6 modules · 42 lessons',
  );
  assert.equal(
    translate('vi', 'catalog.moduleLessonsCount', { modules: 6, lessons: 42 }),
    '6 module · 42 bài học',
  );
  assert.equal(translate('vi', 'nav.notificationsUnread', { count: 3 }), '3 thông báo chưa đọc');

  const tPracticeVi = getServerTranslations('vi', 'practice');
  assert.equal(tPracticeVi('practice.solvedCounter', { solved: 5, total: 25 }), 'Đã giải 5/25');
  assert.equal(translate('en', 'nav.skip'), 'Skip to content');
  assert.equal(translate('en', 'theme.dark'), 'Dark mode');
});

test('CRIT-04 SSR locale and theme resolvers prioritize cookies, negotiate Accept-Language, and default to English', () => {
  assert.equal(resolveLocaleFromRequest('vi', 'en-US,en;q=0.9'), 'vi');
  assert.equal(resolveLocaleFromRequest('en', 'vi-VN,vi;q=0.9'), 'en');
  assert.equal(resolveLocaleFromRequest(undefined, 'vi-VN,vi;q=0.9,en;q=0.8'), 'vi');
  assert.equal(resolveLocaleFromRequest(undefined, 'en-US,en;q=0.9,vi;q=0.5'), 'en');
  assert.equal(resolveLocaleFromRequest(undefined, 'fr-FR,fr;q=0.9'), 'en');
  assert.equal(resolveLocaleFromRequest(undefined, undefined), 'en');
  assert.equal(resolveLocaleFromRequest('invalid', 'vi;q=0.8,en;q=0.9'), 'en');

  assert.equal(resolveThemeFromCookie('dark'), 'dark');
  assert.equal(resolveThemeFromCookie('light'), 'light');
  assert.equal(resolveThemeFromCookie('invalid'), undefined);
  assert.equal(resolveThemeFromCookie(undefined), undefined);
});
