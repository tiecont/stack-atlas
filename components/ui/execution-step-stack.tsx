'use client';

import { useState } from 'react';
import styles from './execution-step-stack.module.css';

export type ExecutionStepStatus = 'pending' | 'active' | 'success' | 'error';

export type ExecutionStep = {
  id: string;
  label: string;
  detail?: string;
  status: ExecutionStepStatus;
  timestampMs?: number;
};

export function formatStepTimestamp(timestampMs?: number): string {
  if (timestampMs === undefined || !Number.isFinite(timestampMs)) return '--:--:--.---';
  const date = new Date(timestampMs);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  const ms = String(date.getUTCMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export type ExecutionStepStackProps = {
  title?: string;
  steps: readonly ExecutionStep[];
  isRunning?: boolean;
  defaultExpanded?: boolean;
  className?: string;
};

const STATUS_BADGE_CLASS: Record<ExecutionStepStatus, string> = {
  pending: styles.statusPending,
  active: styles.statusActive,
  success: styles.statusSuccess,
  error: styles.statusError,
};

export function ExecutionStepStack({
  title = 'Execution trace',
  steps,
  isRunning = false,
  defaultExpanded,
  className,
}: ExecutionStepStackProps) {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(defaultExpanded ?? null);
  const expanded = userExpanded ?? isRunning;
  const completedCount = steps.filter((s) => s.status === 'success' || s.status === 'error').length;
  const hasError = steps.some((s) => s.status === 'error');

  return (
    <div
      className={className ? `${styles.stack} ${className}` : styles.stack}
      data-running={isRunning ? 'true' : 'false'}
    >
      <button
        type="button"
        className={styles.summaryBar}
        aria-expanded={expanded}
        onClick={() => setUserExpanded(!expanded)}
      >
        <span className={styles.summaryLeft}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          <span>{title}</span>
        </span>
        <span className={styles.summaryMeta}>
          {completedCount}/{steps.length} steps
        </span>
      </button>

      <div className={styles.dotMatrix} aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => {
          const filledThreshold =
            steps.length > 0 ? Math.round((completedCount / steps.length) * 12) : 0;
          const cellClass = isRunning
            ? index <= filledThreshold
              ? styles.dotCellActive
              : styles.dotCell
            : hasError && index < filledThreshold
              ? styles.dotCellFailed
              : index < filledThreshold
                ? styles.dotCellDone
                : styles.dotCell;
          return (
            <span
              key={index}
              className={`${styles.dotCell} ${cellClass}`}
              style={isRunning ? { animationDelay: `${index * 80}ms` } : undefined}
            />
          );
        })}
      </div>

      {expanded && (
        <ol className={styles.stepList}>
          {steps.map((step) => (
            <li key={step.id} className={styles.stepRow}>
              <time className={styles.stepTimestamp}>{formatStepTimestamp(step.timestampMs)}</time>
              <span className={styles.stepLabel}>
                {step.label}
                {step.detail && <span className={styles.stepDetail}>{step.detail}</span>}
              </span>
              <span className={`${styles.stepBadge} ${STATUS_BADGE_CLASS[step.status]}`}>
                {step.status}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
