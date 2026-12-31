import type { Metadata } from 'next';
import { Breadcrumbs } from '@/features/content/components/content';
import {
  ArticlesBrowser,
  type ArticleBrowserItem,
} from '@/features/content/components/articles-browser';
import { SearchTrigger } from '@/features/search/components/search-dialog';
import { SiteShell } from '@/components/site-shell';
import { loadCatalog } from '@/lib/content/loader';

export const metadata: Metadata = {
  title: 'Articles',
  description: 'Articles and deep dives across the Stack Atlas engineering library.',
};

export default function ArticlesPage() {
  const catalog = loadCatalog();
  const browserItems: ArticleBrowserItem[] = [...catalog.articles].reverse().map((article) => ({
    id: article.id,
    title: article.title,
    description: article.description,
    url: article.url,
    domain: article.domain,
    topicTitle: catalog.topicById.get(article.domain)?.title ?? article.domain,
    categoryTitle:
      catalog.categoryById.get(article.category ?? '')?.title ?? article.category ?? '',
    difficulty: article.difficulty,
  }));
  const topics = catalog.topics.map((topic) => ({ id: topic.id, title: topic.title }));

  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs items={[{ label: 'Articles' }]} />
        <header className="page-intro">
          <span className="eyebrow">Knowledge library</span>
          <h1>Articles</h1>
          <p>
            Standalone articles and learning-path lessons share one searchable library. Filter by
            topic or difficulty, or jump straight into full-text search.
          </p>
          <div className="listing-search">
            <SearchTrigger>
              Search {catalog.articles.length} articles <kbd>/</kbd>
            </SearchTrigger>
          </div>
        </header>
        <ArticlesBrowser articles={browserItems} topics={topics} />
      </main>
    </SiteShell>
  );
}
