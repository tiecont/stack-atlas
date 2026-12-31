'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CommandPalette, type CommandPaletteItem } from '@/components/ui/command-palette';
import { useLocale } from '@/features/i18n/locale-provider';
import type { SearchKind, SearchResult } from '@/lib/content/search';
import { sitePath } from '@/lib/site-path';
import { parseSearchResponse } from '../search-response';

const QUICK_JUMP_ACTIONS: ReadonlyArray<CommandPaletteItem> = [
  {
    id: 'quick:dashboard',
    title: 'Learner Dashboard',
    description: 'Bento workspace, activity heatmap, FSRS deck, bookmarks, and certificates',
    group: 'Quick Jump',
    badge: 'Home',
    href: '/dashboard/',
  },
  {
    id: 'quick:practice',
    title: 'Practice IDE',
    description: 'Write & run Go, Python, JavaScript, and SQL challenges in sandbox',
    group: 'Quick Jump',
    badge: 'IDE',
    href: '/practice/',
  },
  {
    id: 'quick:labs',
    title: 'Hands-on Labs',
    description: '10 production incident & systems troubleshooting labs',
    group: 'Quick Jump',
    badge: 'Labs',
    href: '/labs/',
  },
  {
    id: 'quick:examples',
    title: 'Reference Examples',
    description: '6 production architecture repositories you can inspect and download',
    group: 'Quick Jump',
    badge: 'Code',
    href: '/examples/',
  },
  {
    id: 'quick:paths',
    title: 'Learning Paths',
    description: '8 structured career engineering mastery tracks',
    group: 'Quick Jump',
    badge: 'Paths',
    href: '/paths/',
  },
  {
    id: 'quick:topics',
    title: 'Topics Catalog',
    description: 'Explore 19 systems, language, database, and cloud infrastructure domains',
    group: 'Quick Jump',
    badge: 'Topics',
    href: '/topics/',
  },
  {
    id: 'quick:articles',
    title: 'All Articles',
    description: 'Browse and filter the full engineering library',
    group: 'Quick Jump',
    badge: 'Library',
    href: '/articles/',
  },
  {
    id: 'quick:settings',
    title: 'Account Settings',
    description: 'Profile, password, TOTP MFA, sessions, preferences, and privacy',
    group: 'Quick Jump',
    badge: 'Settings',
    href: '/settings/',
  },
  {
    id: 'quick:enterprise',
    title: 'Enterprise Console',
    description: 'Organizations, teams, SSO/SCIM, API keys, and audit logs',
    group: 'Quick Jump',
    badge: 'B2B',
    href: '/enterprise/',
  },
];

export function SearchTrigger({ children = 'Search the Atlas' }: { children?: ReactNode }) {
  return (
    <button
      className="button button-secondary"
      type="button"
      data-open-search
      onClick={() => document.dispatchEvent(new Event('stack-atlas:open-search'))}
    >
      {children}
    </button>
  );
}

export function SearchDialog() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchKind | 'all'>('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [degraded, setDegraded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    document.addEventListener('stack-atlas:open-search', onOpen);
    return () => document.removeEventListener('stack-atlas:open-search', onOpen);
  }, []);

  function handleQueryChange(next: string) {
    setQuery(next);
    if (!next.trim()) {
      setResults([]);
      setDegraded(false);
      setFailed(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    const normalized = query.trim();
    if (!normalized) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      setDegraded(false);
      try {
        const params = new URLSearchParams({ q: normalized, kind: filter });
        const response = await fetch(sitePath(`/api/search?${params}`), {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Search returned ${response.status}`);
        const payload: unknown = await response.json();
        setResults(parseSearchResponse(payload));
        setDegraded(
          typeof payload === 'object' &&
            payload !== null &&
            'degraded' in payload &&
            payload.degraded === true,
        );
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, filter]);

  const chips = useMemo(
    () => [
      { id: 'all', label: t('catalog.searchFilterAll') },
      { id: 'article', label: t('catalog.searchFilterArticles') },
      { id: 'topic', label: t('catalog.searchFilterTopics') },
      { id: 'path', label: t('catalog.searchFilterPaths') },
    ],
    [t],
  );

  const items = useMemo<CommandPaletteItem[]>(() => {
    if (!query.trim()) return [...QUICK_JUMP_ACTIONS];
    return results.map((item) => ({
      id: `${item.kind}:${item.id}`,
      title: item.title,
      description: item.description || item.domain || undefined,
      group: item.label,
      badge: item.label,
      href: item.url,
    }));
  }, [query, results]);

  const emptyMessage = !query.trim()
    ? t('catalog.searchPrompt')
    : failed
      ? t('catalog.searchUnavailable')
      : t('catalog.searchNoMatches');

  return (
    <>
      <button
        className="search-open"
        type="button"
        aria-label={t('nav.search')}
        data-open-search
        onClick={() => setOpen(true)}
      >
        <span>{t('nav.search')}</span>
        <kbd className="search-open-kbd" aria-hidden="true">
          {t('nav.searchShortcut')}
        </kbd>
      </button>

      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        eyebrow={t('nav.brand')}
        title={t('nav.commandPaletteTitle')}
        query={query}
        onQueryChange={handleQueryChange}
        placeholder={t('nav.commandPalettePlaceholder')}
        chips={chips}
        activeChip={filter}
        onChipChange={(next) => {
          setFilter(next as SearchKind | 'all');
          if (query.trim()) {
            setResults([]);
            setLoading(true);
          }
        }}
        items={items}
        loading={loading}
        emptyMessage={emptyMessage}
        hintText={t('nav.commandPaletteHint')}
        statusBanner={
          degraded ? (
            <p className="empty-state" role="status">
              {t('catalog.searchDegraded')}
            </p>
          ) : undefined
        }
      />
    </>
  );
}
