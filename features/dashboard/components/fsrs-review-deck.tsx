'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { DueReviewItem, ReviewRating } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import styles from '../dashboard.module.css';

const RATINGS: ReadonlyArray<{ rating: ReviewRating; key: string; label: string }> = [
  { rating: 1, key: '1', label: 'Again' },
  { rating: 2, key: '2', label: 'Hard' },
  { rating: 3, key: '3', label: 'Good' },
  { rating: 4, key: '4', label: 'Easy' },
];

export function FsrsReviewDeck({
  reviews,
  onComplete,
}: {
  reviews: readonly DueReviewItem[];
  onComplete: (
    reviewId: string,
    rating: ReviewRating,
    answers?: Record<string, number>,
  ) => Promise<void>;
}) {
  const [flipped, setFlipped] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [completedCount, setCompletedCount] = useState(0);

  const current = reviews[0] ?? null;
  const recallQuestions = current?.recallQuestions ?? [];
  const allQuestionsAnswered =
    recallQuestions.length === 0 || recallQuestions.every((q) => answers[q.id] !== undefined);

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!current || busy) return;
      setBusy(true);
      setFeedback('');
      try {
        await onComplete(current.id, rating, recallQuestions.length > 0 ? answers : undefined);
        setCompletedCount((count) => count + 1);
        setFlipped(false);
        setAnswers({});
        setFeedback('Review recorded. Next FSRS interval scheduled.');
      } catch (cause) {
        setFeedback(
          cause instanceof Error ? cause.message : 'Unable to record FSRS review right now.',
        );
      } finally {
        setBusy(false);
      }
    },
    [answers, busy, current, onComplete, recallQuestions.length],
  );

  useEffect(() => {
    if (!current) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const tag = target instanceof HTMLElement ? target.tagName : '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        setFlipped((prev) => !prev);
      } else if (flipped && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        void handleRate(Number(event.key) as ReviewRating);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, flipped, handleRate]);

  if (!current) {
    return (
      <div className={styles.deckCard}>
        <div className={styles.cardHeader}>
          <div>
            <strong>All caught up on FSRS reviews</strong>
            <p className={styles.cardHint}>
              {completedCount > 0
                ? `Completed ${completedCount} active-recall review${completedCount === 1 ? '' : 's'} this session.`
                : 'Pass article checkpoints to schedule spaced-repetition recall cards.'}
            </p>
          </div>
          <Badge tone="success">0 due</Badge>
        </div>
        {feedback && (
          <p className="auth-notice" role="status">
            {feedback}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={styles.deckCard} aria-label="FSRS Active-Recall Flip-Card Deck">
      <div className={styles.cardHeader}>
        <div>
          <strong>{current.title || current.checkpointTitle || current.articleSlug}</strong>
          <p className={styles.cardHint}>
            Due {current.dueAt.slice(0, 10)} · {reviews.length} card
            {reviews.length === 1 ? '' : 's'} remaining
            {typeof current.stability === 'number'
              ? ` · Stability ${current.stability.toFixed(1)}d`
              : ''}
          </p>
        </div>
        <Badge tone="warning">Active Recall</Badge>
      </div>

      {recallQuestions.length > 0 && (
        <div className={styles.formGrid}>
          {recallQuestions.map((question, qIndex) => (
            <fieldset key={question.id} className={styles.deckQuestion}>
              <legend>
                <strong>
                  Q{qIndex + 1}. {question.prompt}
                </strong>
              </legend>
              {question.options.map((option, optIndex) => (
                <label key={`${question.id}-${optIndex}`} className={styles.deckOption}>
                  <input
                    type="radio"
                    name={`fsrs-${current.id}-${question.id}`}
                    checked={answers[question.id] === optIndex}
                    onChange={() =>
                      setAnswers((prev) => ({
                        ...prev,
                        [question.id]: optIndex,
                      }))
                    }
                  />
                  <span>{option}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}

      <div className={styles.inlineActions}>
        <button
          type="button"
          className={styles.secondaryBtn}
          aria-expanded={flipped}
          onClick={() => setFlipped((prev) => !prev)}
        >
          {flipped ? 'Hide review prompt' : 'Reveal answer & rate (Space)'}
        </button>
        <Link className="text-link" href={`/${current.articleSlug.replace(/^\/|\/$/g, '')}/`}>
          Re-read guide →
        </Link>
      </div>

      {flipped && (
        <div className={styles.formGrid}>
          {recallQuestions.length > 0 && !allQuestionsAnswered && (
            <p className={styles.cardHint}>
              Answer the recall check above so Good/Easy awards server-verified{' '}
              <code>VERIFIED_LATER</code> mastery.
            </p>
          )}
          <div className={styles.ratingRow} role="group" aria-label="FSRS recall rating">
            {RATINGS.map((item) => (
              <button
                key={item.rating}
                type="button"
                disabled={busy}
                className={`${styles.ratingBtn}${item.rating === 3 ? ` ${styles.ratingBtnPrimary}` : ''}`}
                onClick={() => void handleRate(item.rating)}
              >
                [{item.key}] {item.label}
              </button>
            ))}
          </div>
          <span className={styles.kbdHint}>Shortcuts: Space to flip · Keys 1–4 to rate</span>
        </div>
      )}

      {feedback && (
        <p className="auth-notice" role="status">
          {feedback}
        </p>
      )}
    </div>
  );
}
