import { LEARNING_EVIDENCE_TIERS, type LearningEvidenceType } from '@/lib/api/enterprise-types';

export type LearningProgress = {
  version: 2;
  completed: string[];
  activePath: string | null;
  lastVisited: Record<string, string>;
};

export const PROGRESS_STORAGE_KEY_V2 = 'stack-atlas-progress-v2';
export const PROGRESS_STORAGE_KEY_V1 = 'stack-atlas-progress-v1';
export const EVIDENCE_STORAGE_KEY = 'stack-atlas-evidence-v1';

export const EMPTY_PROGRESS: LearningProgress = {
  version: 2,
  completed: [],
  activePath: null,
  lastVisited: {},
};

export const EVIDENCE_TIER_META: Readonly<
  Record<
    LearningEvidenceType,
    { label: string; shortLabel: string; rank: number; description: string }
  >
> = Object.freeze({
  READ: {
    label: 'Read',
    shortLabel: 'READ',
    rank: 1,
    description: 'Article read and marked complete',
  },
  CHECKPOINT_PASSED: {
    label: 'Checkpoint Passed',
    shortLabel: 'CHECKPOINT',
    rank: 2,
    description: 'Passed comprehension verification checkpoint',
  },
  PRACTICED: {
    label: 'Practiced',
    shortLabel: 'PRACTICED',
    rank: 3,
    description: 'Solved sandboxed coding challenge',
  },
  APPLIED: {
    label: 'Applied',
    shortLabel: 'APPLIED',
    rank: 4,
    description: 'Applied concepts in production lab or project',
  },
  VERIFIED_LATER: {
    label: 'Verified Later',
    shortLabel: 'VERIFIED',
    rank: 5,
    description: 'Passed FSRS spaced-repetition retention check',
  },
});

export function highestEvidenceTier(
  tiers: readonly LearningEvidenceType[],
): LearningEvidenceType | null {
  let best: LearningEvidenceType | null = null;
  for (const tier of tiers) {
    if (!best || EVIDENCE_TIER_META[tier].rank > EVIDENCE_TIER_META[best].rank) {
      best = tier;
    }
  }
  return best;
}

export function normalizeProgress(value: unknown): LearningProgress {
  const record = isRecord(value) ? value : {};
  const lastVisited =
    record.lastVisited &&
    typeof record.lastVisited === 'object' &&
    !Array.isArray(record.lastVisited)
      ? Object.fromEntries(
          Object.entries(record.lastVisited).filter(
            (item): item is [string, string] => typeof item[1] === 'string',
          ),
        )
      : {};
  return {
    version: 2,
    completed: Array.isArray(record.completed)
      ? [...new Set(record.completed.filter((id): id is string => typeof id === 'string'))]
      : [],
    activePath: typeof record.activePath === 'string' ? record.activePath : null,
    lastVisited,
  };
}

export function readProgress(storage: Pick<Storage, 'getItem' | 'setItem'>): LearningProgress {
  try {
    const current = storage.getItem(PROGRESS_STORAGE_KEY_V2);
    if (current) {
      const parsed: unknown = JSON.parse(current);
      if (isRecord(parsed) && parsed['version'] === 2) return normalizeProgress(parsed);
    }
    const legacy = storage.getItem(PROGRESS_STORAGE_KEY_V1);
    const progress = normalizeProgress(legacy ? JSON.parse(legacy) : {});
    storage.setItem(PROGRESS_STORAGE_KEY_V2, JSON.stringify(progress));
    return progress;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function readEvidenceMap(
  storage: Pick<Storage, 'getItem'>,
): Record<string, LearningEvidenceType[]> {
  try {
    const raw = storage.getItem(EVIDENCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const out: Record<string, LearningEvidenceType[]> = {};
    for (const [slug, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      const valid = value.filter(
        (entry): entry is LearningEvidenceType =>
          typeof entry === 'string' &&
          (LEARNING_EVIDENCE_TIERS as readonly string[]).includes(entry),
      );
      if (valid.length > 0) out[slug] = [...new Set(valid)];
    }
    return out;
  } catch {
    return {};
  }
}

export function clearLocalProgress(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(PROGRESS_STORAGE_KEY_V2);
    storage.removeItem(PROGRESS_STORAGE_KEY_V1);
    storage.removeItem(EVIDENCE_STORAGE_KEY);
  } catch {
    // Ignore browser storage errors during logout cleanup.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
