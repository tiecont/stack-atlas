import { NextResponse } from 'next/server';
import { searchCatalog, type SearchKind, type SearchResult } from '@/lib/content/search';
import {
  searchPublishedContent,
  type PublishedContentSearchItem,
} from '@/features/content/public-content.service';

const kinds = new Set<string>(['all', 'article', 'topic', 'path']);

function isSearchKind(value: string): value is SearchKind | 'all' {
  return kinds.has(value);
}

type PublishedSearch = (query: string) => Promise<PublishedContentSearchItem[]>;

export function createSearchHandler(searchArticles: PublishedSearch = searchPublishedContent) {
  return async function GET(request: Request) {
    const url = new URL(request.url);
    const query = url.searchParams.get('q') ?? '';
    const requestedKind = url.searchParams.get('kind') ?? 'all';
    if (query.length > 160)
      return NextResponse.json({ error: 'Search query is too long.' }, { status: 400 });
    if (!isSearchKind(requestedKind))
      return NextResponse.json({ error: 'Unknown result type.' }, { status: 400 });

    const normalizedQuery = query.trim();
    if (!normalizedQuery) {
      return NextResponse.json(
        { results: [] },
        { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } },
      );
    }

    const taxonomyResults: SearchResult[] =
      requestedKind === 'article'
        ? []
        : requestedKind === 'topic'
          ? searchCatalog(normalizedQuery, 'topic')
          : requestedKind === 'path'
            ? searchCatalog(normalizedQuery, 'path')
            : [
                ...searchCatalog(normalizedQuery, 'topic'),
                ...searchCatalog(normalizedQuery, 'path'),
              ];

    let articleResults: SearchResult[] = [];
    let degraded = false;

    if (requestedKind === 'all' || requestedKind === 'article') {
      try {
        articleResults = (await searchArticles(normalizedQuery)).map(toSearchResult);
      } catch {
        if (requestedKind === 'article' || taxonomyResults.length === 0) {
          return NextResponse.json(
            { error: 'Search is temporarily unavailable.' },
            { status: 503, headers: { 'Cache-Control': 'no-store' } },
          );
        }
        degraded = true;
      }
    }

    const results = [...articleResults, ...taxonomyResults]
      .sort(
        (left, right) =>
          resultScore(right, normalizedQuery) - resultScore(left, normalizedQuery) ||
          left.title.localeCompare(right.title),
      )
      .slice(0, 20);

    return NextResponse.json(degraded ? { results, degraded: true } : { results }, {
      headers: {
        'Cache-Control': degraded ? 'no-store' : 'public, max-age=60, stale-while-revalidate=300',
      },
    });
  };
}

function toSearchResult(item: PublishedContentSearchItem): SearchResult {
  return {
    id: item.contentKey.startsWith('article:')
      ? item.contentKey.slice('article:'.length)
      : item.contentId,
    title: item.title,
    description: item.description,
    url: `/${item.slug}/`,
    kind: 'article',
    label: 'Article',
    domain: item.slug.split('/')[1],
  };
}

function resultScore(result: { title: string; description: string }, query: string): number {
  const title = result.title.toLocaleLowerCase();
  const normalized = query.toLocaleLowerCase();
  if (title === normalized) return 3;
  if (title.includes(normalized)) return 2;
  if (result.description.toLocaleLowerCase().includes(normalized)) return 1;
  return 0;
}

export const GET = createSearchHandler();
