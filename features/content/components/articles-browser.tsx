'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

export type ArticleBrowserItem = {
  id: string;
  title: string;
  description: string;
  url: string;
  domain: string;
  topicTitle: string;
  categoryTitle: string;
  difficulty: string;
};

type ArticlesBrowserProps = {
  articles: readonly ArticleBrowserItem[];
  topics: ReadonlyArray<{ id: string; title: string }>;
  pageSize?: number;
};

const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced'] as const;

export function ArticlesBrowser({ articles, topics, pageSize = 24 }: ArticlesBrowserProps) {
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('all');
  const [difficulty, setDifficulty] = useState<string>('all');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return articles.filter((article) => {
      if (domain !== 'all' && article.domain !== domain) return false;
      if (difficulty !== 'all' && article.difficulty.toLowerCase() !== difficulty) return false;
      if (!normalized) return true;
      return (
        article.title.toLocaleLowerCase().includes(normalized) ||
        article.description.toLocaleLowerCase().includes(normalized) ||
        article.topicTitle.toLocaleLowerCase().includes(normalized)
      );
    });
  }, [articles, domain, difficulty, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const sliceStart = (safePage - 1) * pageSize;
  const pageItems = filtered.slice(sliceStart, sliceStart + pageSize);

  return (
    <section aria-label="Filter and browse articles">
      <div className="catalog-filter-bar">
        <label className="catalog-filter-field">
          <span>Filter articles</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Filter by title, keyword, or topic…"
          />
        </label>
        <label className="catalog-filter-field">
          <span>Topic</span>
          <select
            value={domain}
            onChange={(event) => {
              setDomain(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All topics ({topics.length})</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.title}
              </option>
            ))}
          </select>
        </label>
        <div className="catalog-difficulty-group" role="group" aria-label="Filter by difficulty">
          {DIFFICULTIES.map((level) => (
            <button
              key={level}
              type="button"
              className={`filter-button${difficulty === level ? ' is-active' : ''}`}
              aria-pressed={difficulty === level}
              onClick={() => {
                setDifficulty(level);
                setPage(1);
              }}
            >
              {level === 'all' ? 'All levels' : level[0]!.toUpperCase() + level.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <p className="catalog-count" aria-live="polite">
        Showing {pageItems.length} of {filtered.length} matching articles (page {safePage} of{' '}
        {totalPages})
      </p>

      {pageItems.length === 0 ? (
        <p className="empty-state">No articles match the selected filters.</p>
      ) : (
        <div className="article-grid article-grid-list">
          {pageItems.map((article) => (
            <article className="article-card" key={article.id}>
              <Link href={article.url}>
                <span className="card-kicker">
                  {article.topicTitle}
                  {article.categoryTitle ? ` · ${article.categoryTitle}` : ''}
                  {article.difficulty && article.difficulty !== 'unspecified'
                    ? ` · ${article.difficulty}`
                    : ''}
                </span>
                <h3>{article.title}</h3>
                <p>{article.description}</p>
                <span className="text-link">
                  Read article <span aria-hidden="true">↗</span>
                </span>
              </Link>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pagination-bar" aria-label="Articles pagination">
          <button
            type="button"
            className="button button-secondary"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Previous
          </button>
          <span>
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            className="button button-secondary"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next →
          </button>
        </nav>
      )}
    </section>
  );
}
