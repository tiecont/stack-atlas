'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, type ArticleCheckpoint, type CheckpointAttemptResult } from '@/lib/api/client';
import { useProgress } from './learning-progress';

type ArticleCheckpointProps = {
  articleSlug: string;
  articleId: string;
  title: string;
  headings: string[];
};

function buildFallbackCheckpoint(
  articleSlug: string,
  title: string,
  headings: string[],
): ArticleCheckpoint {
  const focusTopic = headings[0] ?? title;
  return {
    articleSlug,
    title: 'Knowledge Checkpoint',
    passThreshold: 1,
    questions: [
      {
        id: 'q1',
        prompt: `What is the primary engineering goal emphasized in "${focusTopic}"?`,
        options: [
          'Understanding invariants, failure modes, and verifiable production trade-offs',
          'Skipping error handling and observability to reduce boilerplate',
          'Relying on implicit defaults without measuring system boundaries',
        ],
        explanation:
          'Stack Atlas guides focus on explicit invariants, failure modes, and measurable production trade-offs.',
      },
      {
        id: 'q2',
        prompt: `How should you verify mastery after studying "${title}"?`,
        options: [
          'Skim once without testing edge cases or reviewing later',
          'Apply the pattern in a sandboxed exercise or lab and revisit via spaced repetition',
          'Copy code directly to production without tests or metrics',
        ],
        explanation:
          'Combining active practice with FSRS spaced-repetition reviews builds durable retention (LEARN-001).',
      },
    ],
  };
}

const FALLBACK_CORRECT_ANSWERS: Record<string, number> = { q1: 0, q2: 1 };

export function ArticleCheckpointWidget({
  articleSlug,
  articleId,
  title,
  headings,
}: ArticleCheckpointProps) {
  const { recordEvidence, evidenceByArticle } = useProgress();
  const fallback = useMemo(
    () => buildFallbackCheckpoint(articleSlug, title, headings),
    [articleSlug, title, headings],
  );
  const [checkpoint, setCheckpoint] = useState<ArticleCheckpoint>(fallback);
  const [serverBacked, setServerBacked] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<CheckpointAttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const alreadyPassed =
    (evidenceByArticle[articleId] ?? []).includes('CHECKPOINT_PASSED') ||
    (evidenceByArticle[articleSlug] ?? []).includes('CHECKPOINT_PASSED');

  useEffect(() => {
    const controller = new AbortController();
    api
      .getArticleCheckpoint(articleSlug, { signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        if (loaded && Array.isArray(loaded.questions) && loaded.questions.length > 0) {
          setCheckpoint(loaded);
          setServerBacked(true);
        }
      })
      .catch(() => {
        // Keep built-in local concept check when server checkpoint isn't configured or offline.
      });
    return () => controller.abort();
  }, [articleSlug]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (serverBacked) {
        const attempt = await api.submitCheckpointAttempt(articleSlug, answers);
        setResult(attempt);
        if (attempt.passed) {
          // Server already persisted CHECKPOINT_PASSED atomically during attempt grading.
          recordEvidence(articleSlug, 'CHECKPOINT_PASSED', undefined, {
            syncServer: false,
            aliasKey: articleId,
          });
        }
      } else {
        const totalQuestions = checkpoint.questions.length;
        const feedback = checkpoint.questions.map((q) => {
          const correct = answers[q.id] === FALLBACK_CORRECT_ANSWERS[q.id];
          return { questionId: q.id, correct, explanation: q.explanation };
        });
        const correctCount = feedback.filter((item) => item.correct).length;
        const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 100;
        const passed = correctCount >= checkpoint.passThreshold;
        setResult({
          passed,
          score,
          totalQuestions,
          correctCount,
          evidenceRecorded: passed ? 'CHECKPOINT_PASSED' : null,
          feedback,
        });
        if (passed) {
          recordEvidence(articleSlug, 'CHECKPOINT_PASSED', undefined, {
            syncServer: false,
            aliasKey: articleId,
          });
        }
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not grade checkpoint attempt. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="checkpoint-card"
      aria-labelledby="checkpoint-heading"
      data-checkpoint-slug={articleSlug}
    >
      <div className="checkpoint-header">
        <div>
          <span className="eyebrow">LEARN-001 · Comprehension Checkpoint</span>
          <h2 id="checkpoint-heading">
            {checkpoint.title && !checkpoint.title.includes(title)
              ? checkpoint.title
              : 'Knowledge Checkpoint'}
          </h2>
        </div>
        {alreadyPassed && (
          <span className="evidence-badge evidence-badge-checkpoint_passed">CHECKPOINT PASSED</span>
        )}
      </div>

      <form className="checkpoint-form" onSubmit={handleSubmit}>
        {checkpoint.questions.map((question, qIndex) => (
          <fieldset className="checkpoint-question" key={question.id}>
            <legend>
              {qIndex + 1}. {question.prompt}
            </legend>
            <div className="checkpoint-options">
              {question.options.map((option, optIndex) => (
                <label className="checkpoint-option" key={optIndex}>
                  <input
                    type="radio"
                    name={`checkpoint-${question.id}`}
                    value={optIndex}
                    checked={answers[question.id] === optIndex}
                    onChange={() =>
                      setAnswers((current) => ({ ...current, [question.id]: optIndex }))
                    }
                    required
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <div className="checkpoint-actions">
          <button
            className="button button-primary"
            type="submit"
            disabled={submitting || Object.keys(answers).length < checkpoint.questions.length}
          >
            {submitting ? 'Checking…' : 'Verify understanding'}
          </button>
        </div>
      </form>

      {result && (
        <div
          className={result.passed ? 'auth-notice' : 'auth-error'}
          role="status"
          aria-live="polite"
        >
          <strong>
            {result.passed ? 'Checkpoint passed!' : 'Review the concepts and try again.'}
          </strong>{' '}
          Score: {result.correctCount}/{result.totalQuestions} ({result.score}%).
          {result.passed && ' Earned CHECKPOINT_PASSED mastery evidence.'}
          {Array.isArray(result.feedback) && result.feedback.length > 0 && (
            <ul className="checkpoint-feedback-list" aria-label="Question explanations">
              {result.feedback.map((item, index) => {
                const question = checkpoint.questions.find((q) => q.id === item.questionId);
                const explanation = item.explanation || question?.explanation;
                const anchor = item.sectionAnchor || question?.sectionAnchor;
                return (
                  <li className="checkpoint-feedback-item" key={item.questionId || index}>
                    <div className="checkpoint-feedback-head">
                      <strong>
                        Q{index + 1}
                        {question ? `: ${question.prompt}` : ''}
                      </strong>
                      <span
                        className={`checkpoint-feedback-badge ${
                          item.correct
                            ? 'checkpoint-feedback-correct'
                            : 'checkpoint-feedback-incorrect'
                        }`}
                      >
                        {item.correct ? 'Correct' : 'Needs review'}
                      </span>
                    </div>
                    {explanation && (
                      <p className="checkpoint-feedback-explanation">{explanation}</p>
                    )}
                    {anchor && !item.correct && (
                      <a className="text-link" href={`#${encodeURIComponent(anchor)}`}>
                        Review section →
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
