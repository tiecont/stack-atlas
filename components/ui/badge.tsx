import type { HTMLAttributes, ReactNode } from 'react';
import styles from './badge.module.css';

export type BadgeTone = 'neutral' | 'brand' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: styles.toneNeutral,
  brand: styles.toneBrand,
  accent: styles.toneAccent,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
  info: styles.toneInfo,
};

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
  children: ReactNode;
};

export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={[styles.badge, TONE_CLASS[tone], className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </span>
  );
}

export type StatusPulseProps = {
  label?: string;
  active?: boolean;
  className?: string;
};

export function StatusPulse({ label = 'LIVE', active = true, className }: StatusPulseProps) {
  return (
    <span
      className={[styles.pulseWrap, className].filter(Boolean).join(' ')}
      data-live={active ? 'true' : 'false'}
    >
      {active && <span className={styles.pulseDot} aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export type MasteryTier = 'READ' | 'CHECKPOINT_PASSED' | 'PRACTICED' | 'APPLIED' | 'VERIFIED_LATER';

const TIER_MAP: Record<MasteryTier, { label: string; className: string }> = {
  READ: { label: 'Read', className: styles.tierRead },
  CHECKPOINT_PASSED: { label: 'Checkpoint Passed', className: styles.tierCheckpoint },
  PRACTICED: { label: 'Practiced', className: styles.tierPracticed },
  APPLIED: { label: 'Applied', className: styles.tierApplied },
  VERIFIED_LATER: { label: 'Verified Later', className: styles.tierVerified },
};

export function EvidenceTierBadge({
  tier,
  label,
  className,
}: {
  tier: MasteryTier;
  label?: string;
  className?: string;
}) {
  const meta = TIER_MAP[tier];
  return (
    <span className={[styles.badge, meta.className, className].filter(Boolean).join(' ')}>
      {label ?? meta.label}
    </span>
  );
}
