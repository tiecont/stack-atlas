'use client';

import { useState } from 'react';
import type { SubmissionRuntime } from '@/lib/api/client';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Badge } from '@/components/ui/badge';
import { TARGET_ROLE_TRACKS } from '../dashboard.service';
import styles from '../dashboard.module.css';

export function OnboardingWizard({
  onComplete,
  onDismiss,
}: {
  onComplete: (input: {
    targetRole: string;
    pathId: string;
    weeklyGoalDays: number;
    preferredRuntime: SubmissionRuntime;
  }) => Promise<void>;
  onDismiss: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedRole, setSelectedRole] = useState<string>(TARGET_ROLE_TRACKS[0]!.role);
  const [weeklyGoalDays, setWeeklyGoalDays] = useState<number>(5);
  const [preferredRuntime, setPreferredRuntime] = useState<SubmissionRuntime>('go');
  const [saving, setSaving] = useState(false);

  const track =
    TARGET_ROLE_TRACKS.find((item) => item.role === selectedRole) ?? TARGET_ROLE_TRACKS[0]!;

  async function handleFinish() {
    setSaving(true);
    try {
      await onComplete({
        targetRole: track.role,
        pathId: track.pathId,
        weeklyGoalDays,
        preferredRuntime,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={styles.wizardCard}
      aria-labelledby="onboarding-wizard-heading"
      role="region"
    >
      <div className={styles.cardHeader}>
        <div>
          <span className="eyebrow">3-Step Personalization · Step {step} of 3</span>
          <h2 id="onboarding-wizard-heading" className={styles.cardTitle}>
            Set up your Engineering Mastery Track
          </h2>
          <p className={styles.cardHint}>
            Choose your target engineering track and weekly study cadence to seed your personal
            learning queue.
          </p>
        </div>
        <div className={styles.inlineActions}>
          <Badge tone="brand">Step {step}/3</Badge>
          <button type="button" className={styles.secondaryBtn} onClick={onDismiss}>
            Skip for now
          </button>
        </div>
      </div>

      {step === 1 && (
        <div className={styles.formGrid}>
          <div className={styles.roleGrid} role="radiogroup" aria-label="Target engineering role">
            {TARGET_ROLE_TRACKS.map((option) => {
              const active = option.role === selectedRole;
              return (
                <button
                  key={option.role}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`${styles.roleChoice}${active ? ` ${styles.roleChoiceActive}` : ''}`}
                  onClick={() => {
                    setSelectedRole(option.role);
                    setPreferredRuntime(option.runtime);
                  }}
                >
                  <strong>{option.label}</strong>
                  <span className={styles.cardHint}>{option.summary}</span>
                </button>
              );
            })}
          </div>
          <div className={styles.inlineActions}>
            <button type="button" className={styles.primaryBtn} onClick={() => setStep(2)}>
              Continue to Weekly Goal →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className={styles.formGrid}>
          <div>
            <p className={styles.cardHint}>Target study days per week</p>
            <SegmentedControl
              label="Weekly study days goal"
              value={String(weeklyGoalDays)}
              onChange={(val) => setWeeklyGoalDays(Number(val))}
              options={[
                { value: '3', label: '3 days / wk' },
                { value: '4', label: '4 days / wk' },
                { value: '5', label: '5 days / wk' },
                { value: '6', label: '6 days / wk' },
                { value: '7', label: 'Daily (7)' },
              ]}
            />
          </div>
          <div>
            <p className={styles.cardHint}>Preferred Practice IDE runtime</p>
            <SegmentedControl
              label="Preferred sandbox runtime"
              value={preferredRuntime}
              onChange={(val) => setPreferredRuntime(val as SubmissionRuntime)}
              options={[
                { value: 'go', label: 'Go 1.24' },
                { value: 'python', label: 'Python 3' },
                { value: 'javascript', label: 'Node.js / TS' },
                { value: 'sql', label: 'SQLite / SQL' },
              ]}
            />
          </div>
          <div className={styles.inlineActions}>
            <button type="button" className={styles.secondaryBtn} onClick={() => setStep(1)}>
              ← Back
            </button>
            <button type="button" className={styles.primaryBtn} onClick={() => setStep(3)}>
              Review plan →
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className={styles.formGrid}>
          <div className={styles.metricStrip}>
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>Track</span>
              <strong>{track.label}</strong>
            </div>
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>Career Path</span>
              <code>{track.pathId}</code>
            </div>
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>Weekly Goal</span>
              <strong>{weeklyGoalDays} days / week</strong>
            </div>
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>Runtime</span>
              <strong>{preferredRuntime.toUpperCase()}</strong>
            </div>
          </div>
          <div className={styles.inlineActions}>
            <button type="button" className={styles.secondaryBtn} onClick={() => setStep(2)}>
              ← Back
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={saving}
              onClick={() => void handleFinish()}
            >
              {saving ? 'Enrolling & saving…' : 'Launch my personalized workspace'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
