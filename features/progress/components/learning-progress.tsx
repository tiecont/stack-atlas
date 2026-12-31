'use client';

import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { api, type LearningEvidenceType } from '@/lib/api/client';
import {
  clearLocalProgress,
  EMPTY_PROGRESS,
  EVIDENCE_STORAGE_KEY,
  EVIDENCE_TIER_META,
  normalizeProgress,
  PROGRESS_STORAGE_KEY_V1,
  PROGRESS_STORAGE_KEY_V2,
  readEvidenceMap,
  readProgress,
  type LearningProgress,
} from '@/features/progress/progress-store';

type ProgressContextValue = {
  progress: LearningProgress;
  evidenceByArticle: Record<string, LearningEvidenceType[]>;
  toggleComplete: (articleId: string, articleSlug?: string) => void;
  recordEvidence: (
    articleKey: string,
    tier: LearningEvidenceType,
    score?: number,
    options?: { syncServer?: boolean; aliasKey?: string },
  ) => void;
  setActivePath: (pathId: string) => void;
  recordVisit: (pathId: string, articleId: string) => void;
};

const ProgressContext = createContext<ProgressContextValue | null>(null);
const listeners = new Set<() => void>();
let cachedProgress: LearningProgress | undefined;
let cachedEvidence: Record<string, LearningEvidenceType[]> | undefined;
const EMPTY_EVIDENCE: Record<string, LearningEvidenceType[]> = {};

function getProgressSnapshot(): LearningProgress {
  if (typeof window === 'undefined') return EMPTY_PROGRESS;
  if (!cachedProgress) {
    try {
      cachedProgress = readProgress(window.localStorage);
    } catch {
      cachedProgress = EMPTY_PROGRESS;
    }
  }
  return cachedProgress;
}

function getEvidenceSnapshot(): Record<string, LearningEvidenceType[]> {
  if (typeof window === 'undefined') return EMPTY_EVIDENCE;
  if (!cachedEvidence) {
    try {
      cachedEvidence = readEvidenceMap(window.localStorage);
    } catch {
      cachedEvidence = EMPTY_EVIDENCE;
    }
  }
  return cachedEvidence;
}

function notifyProgress(): void {
  listeners.forEach((listener) => listener());
}

function subscribeProgress(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (
      event.key &&
      event.key !== PROGRESS_STORAGE_KEY_V1 &&
      event.key !== PROGRESS_STORAGE_KEY_V2 &&
      event.key !== EVIDENCE_STORAGE_KEY
    )
      return;
    cachedProgress = undefined;
    cachedEvidence = undefined;
    getProgressSnapshot();
    getEvidenceSnapshot();
    notifyProgress();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function updateProgress(update: (current: LearningProgress) => LearningProgress): void {
  const next = normalizeProgress(update(getProgressSnapshot()));
  cachedProgress = next;
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY_V2, JSON.stringify(next));
  } catch {
    /* In-memory progress remains usable if browser storage is unavailable. */
  }
  notifyProgress();
}

function updateEvidence(
  update: (
    current: Record<string, LearningEvidenceType[]>,
  ) => Record<string, LearningEvidenceType[]>,
): void {
  const next = update(getEvidenceSnapshot());
  cachedEvidence = next;
  try {
    window.localStorage.setItem(EVIDENCE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  notifyProgress();
}

export function resetLocalLearningProgress(): void {
  cachedProgress = EMPTY_PROGRESS;
  cachedEvidence = EMPTY_EVIDENCE;
  if (typeof window !== 'undefined') {
    clearLocalProgress(window.localStorage);
  }
  notifyProgress();
}

export function LearningProgressProvider({ children }: { children: ReactNode }) {
  const progress = useSyncExternalStore(
    subscribeProgress,
    getProgressSnapshot,
    () => EMPTY_PROGRESS,
  );
  const evidenceByArticle = useSyncExternalStore(
    subscribeProgress,
    getEvidenceSnapshot,
    () => EMPTY_EVIDENCE,
  );

  // Sync LEARN-001 evidence from API when authenticated (guest mode stays local cleanly)
  useEffect(() => {
    const controller = new AbortController();
    api
      .getLearningProgress({ signal: controller.signal })
      .then((summary) => {
        if (controller.signal.aborted || !summary) return;
        const mergedEvidence: Record<string, LearningEvidenceType[]> = { ...getEvidenceSnapshot() };
        const completedFromServer = new Set<string>(summary.completedSlugs ?? []);
        for (const item of summary.evidence ?? []) {
          if (!item?.articleSlug || !item?.evidenceType) continue;
          completedFromServer.add(item.articleSlug);
          const existing = mergedEvidence[item.articleSlug] ?? [];
          if (!existing.includes(item.evidenceType)) {
            mergedEvidence[item.articleSlug] = [...existing, item.evidenceType];
          }
        }
        if (summary.byArticle) {
          for (const [slug, tiers] of Object.entries(summary.byArticle)) {
            const existing = mergedEvidence[slug] ?? [];
            mergedEvidence[slug] = [...new Set([...existing, ...tiers])];
            completedFromServer.add(slug);
          }
        }
        updateEvidence(() => mergedEvidence);
        if (completedFromServer.size > 0) {
          updateProgress((current) => ({
            ...current,
            completed: [...new Set([...current.completed, ...completedFromServer])],
          }));
        }
      })
      .catch(() => {
        // Guest session or offline API: continue seamlessly with local storage.
      });

    return () => controller.abort();
  }, []);

  const recordEvidence = useCallback(
    (
      articleKey: string,
      tier: LearningEvidenceType,
      score?: number,
      options?: { syncServer?: boolean; aliasKey?: string },
    ) => {
      const keys =
        options?.aliasKey && options.aliasKey !== articleKey
          ? [articleKey, options.aliasKey]
          : [articleKey];
      updateEvidence((current) => {
        const next = { ...current };
        let changed = false;
        for (const key of keys) {
          const existing = next[key] ?? [];
          if (!existing.includes(tier)) {
            next[key] = [...existing, tier];
            changed = true;
          }
        }
        return changed ? next : current;
      });
      updateProgress((current) => {
        const additions = keys.filter((key) => !current.completed.includes(key));
        if (additions.length === 0) return current;
        return {
          ...current,
          completed: [...current.completed, ...additions],
        };
      });
      // Only client-attestable evidence tiers (`READ`, `APPLIED`) are synced via POST /learning/evidence;
      // server-derived tiers (`CHECKPOINT_PASSED`, `PRACTICED`, `VERIFIED_LATER`) are recorded by API workflows.
      if (options?.syncServer !== false && (tier === 'READ' || tier === 'APPLIED')) {
        void api
          .recordLearningEvidence({
            articleSlug: articleKey,
            evidenceType: tier,
            ...(score === undefined ? {} : { score }),
          })
          .catch(() => {
            // Local evidence remains preserved when unauthenticated.
          });
      }
    },
    [],
  );

  const toggleComplete = useCallback((articleId: string, articleSlug?: string) => {
    const keys = articleSlug && articleSlug !== articleId ? [articleId, articleSlug] : [articleId];
    const snapshot = getProgressSnapshot();
    const currentlyComplete = keys.some((key) => snapshot.completed.includes(key));
    updateProgress((current) => ({
      ...current,
      completed: currentlyComplete
        ? current.completed.filter((id) => !keys.includes(id))
        : [...new Set([...current.completed, ...keys])],
    }));
    if (!currentlyComplete) {
      updateEvidence((current) => {
        const next = { ...current };
        for (const key of keys) {
          const existing = next[key] ?? [];
          if (!existing.includes('READ')) {
            next[key] = [...existing, 'READ'];
          }
        }
        return next;
      });
      void api
        .recordLearningEvidence({ articleSlug: articleSlug ?? articleId, evidenceType: 'READ' })
        .catch(() => {
          // Guest mode fallback.
        });
    }
  }, []);

  const setActivePath = useCallback((pathId: string) => {
    updateProgress((current) => ({ ...current, activePath: pathId }));
    void api.enrollInPath(pathId).catch(() => {
      // Guest mode fallback.
    });
  }, []);

  const recordVisit = useCallback((pathId: string, articleId: string) => {
    updateProgress((current) => ({
      ...current,
      activePath: pathId,
      lastVisited: { ...current.lastVisited, [pathId]: articleId },
    }));
  }, []);

  const value = useMemo(
    () => ({
      progress,
      evidenceByArticle,
      toggleComplete,
      recordEvidence,
      setActivePath,
      recordVisit,
    }),
    [progress, evidenceByArticle, toggleComplete, recordEvidence, setActivePath, recordVisit],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value)
    throw new Error('Learning progress components must be inside LearningProgressProvider.');
  return value;
}

export function EvidenceBadgeList({ tiers }: { tiers: readonly LearningEvidenceType[] }) {
  if (!tiers.length) return null;
  const sorted = [...new Set(tiers)].sort(
    (a, b) => EVIDENCE_TIER_META[a].rank - EVIDENCE_TIER_META[b].rank,
  );
  return (
    <span className="evidence-badges" aria-label="Learning evidence tiers">
      {sorted.map((tier) => (
        <span
          key={tier}
          className={`evidence-badge evidence-badge-${tier.toLowerCase()}`}
          title={EVIDENCE_TIER_META[tier].description}
        >
          {EVIDENCE_TIER_META[tier].shortLabel}
        </span>
      ))}
    </span>
  );
}

export function ProgressToggle({
  articleId,
  articleSlug,
}: {
  articleId: string;
  articleSlug?: string;
}) {
  const { progress, evidenceByArticle, toggleComplete } = useProgress();
  const complete =
    progress.completed.includes(articleId) ||
    (articleSlug ? progress.completed.includes(articleSlug) : false);
  const mergedTiers = [
    ...(evidenceByArticle[articleId] ?? []),
    ...(articleSlug ? (evidenceByArticle[articleSlug] ?? []) : []),
  ];
  const tiers = mergedTiers.length > 0 ? mergedTiers : complete ? (['READ'] as const) : [];
  return (
    <span className="progress-toggle-group">
      <button
        className="complete-toggle"
        type="button"
        aria-pressed={complete}
        onClick={() => toggleComplete(articleId, articleSlug)}
      >
        {complete ? '✓ Completed' : 'Mark complete'}
      </button>
      <EvidenceBadgeList tiers={tiers} />
    </span>
  );
}

export function PathProgress({
  pathId,
  articleIds,
  articleSlugs,
  lessonCount,
}: {
  pathId: string;
  articleIds: string[];
  articleSlugs?: string[];
  lessonCount: number;
}) {
  const { progress, setActivePath } = useProgress();
  useEffect(() => setActivePath(pathId), [pathId, setActivePath]);
  const count = articleIds.filter((id, index) => {
    const slug = articleSlugs?.[index];
    return progress.completed.includes(id) || (slug ? progress.completed.includes(slug) : false);
  }).length;
  const percent = lessonCount ? Math.round((count / lessonCount) * 100) : 0;
  return (
    <div className="path-progress">
      <strong>
        {count} / {lessonCount} complete ({percent}%)
      </strong>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Learning path progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <small>Pick up where you left off anytime.</small>
    </div>
  );
}

export function ArticlePathTracker({ pathId, articleId }: { pathId: string; articleId: string }) {
  const { recordVisit } = useProgress();
  useEffect(() => recordVisit(pathId, articleId), [pathId, articleId, recordVisit]);
  return null;
}

export type ContinuePath = {
  id: string;
  title: string;
  url: string;
  articles: Array<{ id: string; title: string; url: string }>;
};

export function ContinueLearning({ paths }: { paths: ContinuePath[] }) {
  const { progress } = useProgress();
  const active = paths.find((item) => item.id === progress.activePath);
  if (!active) {
    return (
      <section className="section continue-section" data-continue-learning>
        <div className="section-heading">
          <div>
            <span className="eyebrow">Your learning</span>
            <h2>Choose a learning path</h2>
            <p>Open a path to make it active and keep your place as you learn.</p>
          </div>
        </div>
        <div className="path-grid">
          {paths.map((path) => (
            <Link className="path-card" href={path.url} key={path.id}>
              <span className="eyebrow">Learning Path</span>
              <h3>{path.title}</h3>
              <span className="text-link">View path ↗</span>
            </Link>
          ))}
        </div>
      </section>
    );
  }
  const completed = new Set(progress.completed);
  const visited = active.articles.find(
    (article) => article.id === progress.lastVisited[active.id] && !completed.has(article.id),
  );
  const next = visited || active.articles.find((article) => !completed.has(article.id));
  const count = active.articles.filter((article) => completed.has(article.id)).length;
  const percent = active.articles.length ? Math.round((count / active.articles.length) * 100) : 0;
  return (
    <section className="section continue-section" data-continue-learning>
      <div className="continue-card">
        <div>
          <span className="eyebrow">Your active path</span>
          <h2>{active.title}</h2>
          <p>
            {next?.title ?? 'You completed this path. Review a lesson or choose another route.'}
          </p>
          <div
            className="progress-track"
            role="progressbar"
            aria-label={`${active.title} completion`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
          <small>
            {count} of {active.articles.length} lessons completed ({percent}%)
          </small>
        </div>
        <Link className="button button-primary" href={next?.url ?? active.url}>
          {next ? 'Continue learning' : 'Review learning path'} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
