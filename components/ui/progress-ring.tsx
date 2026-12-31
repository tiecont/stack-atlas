import styles from './progress-ring.module.css';

export type ProgressRingTone = 'brand' | 'success' | 'accent' | 'warning';

export type ProgressRingProps = {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label: string;
  displayValue?: string;
  sublabel?: string;
  tone?: ProgressRingTone;
  className?: string;
};

const TONE_CLASS: Record<ProgressRingTone, string | undefined> = {
  brand: undefined,
  success: styles.toneSuccess,
  accent: styles.toneAccent,
  warning: styles.toneWarning,
};

export function ProgressRing({
  value,
  max = 100,
  size = 88,
  strokeWidth = 8,
  label,
  displayValue,
  sublabel,
  tone = 'brand',
  className,
}: ProgressRingProps) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(safeMax, Math.max(0, value));
  const percent = Math.round((clamped / safeMax) * 100);
  const radius = Math.max(4, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / safeMax);

  return (
    <div
      className={className ? `${styles.wrapper} ${className}` : styles.wrapper}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      style={{ width: size, height: size }}
    >
      <svg className={styles.svg} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          className={styles.track}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className={[styles.indicator, TONE_CLASS[tone]].filter(Boolean).join(' ')}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className={styles.center}>
        <div>
          <span
            className={styles.valueText}
            style={{ fontSize: Math.max(12, Math.round(size * 0.22)) }}
          >
            {displayValue ?? `${percent}%`}
          </span>
          {sublabel && <span className={styles.sublabel}>{sublabel}</span>}
        </div>
      </div>
    </div>
  );
}
