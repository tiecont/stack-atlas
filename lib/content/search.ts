import { loadCatalog } from './loader.ts';
import type { Catalog } from './types.ts';

export type SearchKind = 'article' | 'topic' | 'path';
export type SearchResult = {
  id: string;
  title: string;
  description: string;
  url: string;
  kind: SearchKind;
  label: string;
  domain?: string;
  tags?: string[];
};

type IndexedTopic = {
  id: string;
  title: string;
  description: string;
  normalizedTitle: string;
  normalizedText: string;
};

type IndexedPath = {
  id: string;
  title: string;
  description: string;
  normalizedTitle: string;
  normalizedText: string;
};

type PrecomputedTaxonomyIndex = {
  topics: IndexedTopic[];
  paths: IndexedPath[];
};

const taxonomyIndexCache = new WeakMap<Catalog, PrecomputedTaxonomyIndex>();

function getTaxonomyIndex(catalog: Catalog): PrecomputedTaxonomyIndex {
  const cached = taxonomyIndexCache.get(catalog);
  if (cached) return cached;
  const index: PrecomputedTaxonomyIndex = {
    topics: catalog.topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      description: topic.description,
      normalizedTitle: topic.title.toLocaleLowerCase(),
      normalizedText: `${topic.title} ${topic.description}`.toLocaleLowerCase(),
    })),
    paths: catalog.paths.map((learningPath) => ({
      id: learningPath.id,
      title: learningPath.title,
      description: learningPath.description,
      normalizedTitle: learningPath.title.toLocaleLowerCase(),
      normalizedText: `${learningPath.title} ${learningPath.description}`.toLocaleLowerCase(),
    })),
  };
  taxonomyIndexCache.set(catalog, index);
  return index;
}

export function searchCatalog(
  query: string,
  kind: SearchKind | 'all' = 'all',
  limit = 20,
): SearchResult[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];
  const catalog = loadCatalog();
  const results: Array<SearchResult & { score: number }> = [];

  if (kind === 'all' || kind === 'article') {
    for (const article of catalog.articles) {
      const searchable =
        article.normalizedSearchText ??
        `${article.title} ${article.description} ${article.bodyText} ${article.domain} ${article.tags.join(' ')}`.toLocaleLowerCase();
      if (!searchable.includes(normalized)) continue;
      const title = article.normalizedTitle ?? article.title.toLocaleLowerCase();
      results.push({
        id: article.id,
        title: article.title,
        description: article.description,
        url: article.url,
        kind: 'article',
        label: 'Article',
        domain: article.domain,
        tags: article.tags,
        score: title === normalized ? 3 : title.includes(normalized) ? 2 : 0,
      });
    }
  }

  const taxonomy = getTaxonomyIndex(catalog);
  if (kind === 'all' || kind === 'topic') {
    for (const topic of taxonomy.topics) {
      if (topic.normalizedText.includes(normalized)) {
        results.push({
          id: topic.id,
          title: topic.title,
          description: topic.description,
          url: `/topics/${topic.id}/`,
          kind: 'topic',
          label: 'Topic',
          score: topic.normalizedTitle.includes(normalized) ? 2 : 0,
        });
      }
    }
  }

  if (kind === 'all' || kind === 'path') {
    for (const learningPath of taxonomy.paths) {
      if (learningPath.normalizedText.includes(normalized)) {
        results.push({
          id: learningPath.id,
          title: learningPath.title,
          description: learningPath.description,
          url: `/paths/${learningPath.id}/`,
          kind: 'path',
          label: 'Learning path',
          score: learningPath.normalizedTitle.includes(normalized) ? 2 : 0,
        });
      }
    }
  }

  return results
    .sort((left, right) => right.score - left.score || left.title.localeCompare(right.title))
    .slice(0, limit)
    .map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      url: item.url,
      kind: item.kind,
      label: item.label,
      ...(item.domain === undefined ? {} : { domain: item.domain }),
      ...(item.tags === undefined ? {} : { tags: item.tags }),
    }));
}
