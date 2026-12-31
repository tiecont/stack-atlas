import type { HTMLAttributes, ReactNode } from 'react';
import styles from './bento-grid.module.css';

export type BentoSpan = 3 | 4 | 5 | 6 | 7 | 8 | 12;
export type BentoCardVariant = 'solid' | 'soft' | 'raised' | 'interactive';

export type BentoGridProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

export function BentoGrid({ children, className, ...rest }: BentoGridProps) {
  return (
    <div className={className ? `${styles.grid} ${className}` : styles.grid} {...rest}>
      {children}
    </div>
  );
}

const SPAN_CLASS: Record<BentoSpan, string> = {
  3: styles.span3,
  4: styles.span4,
  5: styles.span5,
  6: styles.span6,
  7: styles.span7,
  8: styles.span8,
  12: styles.span12,
};

const VARIANT_CLASS: Record<BentoCardVariant, string | undefined> = {
  solid: undefined,
  soft: styles.variantSoft,
  raised: styles.variantRaised,
  interactive: styles.variantInteractive,
};

export type BentoCardProps = HTMLAttributes<HTMLElement> & {
  span?: BentoSpan;
  variant?: BentoCardVariant;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children?: ReactNode;
};

export function BentoCard({
  span = 12,
  variant = 'solid',
  eyebrow,
  title,
  subtitle,
  headerAction,
  className,
  children,
  ...rest
}: BentoCardProps) {
  const classes = [styles.card, SPAN_CLASS[span], VARIANT_CLASS[variant], className]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={classes} {...rest}>
      {(eyebrow || title || subtitle || headerAction) && (
        <header className={styles.cardHeader}>
          <div>
            {eyebrow && <span className={styles.cardEyebrow}>{eyebrow}</span>}
            {title && <h2 className={styles.cardTitle}>{title}</h2>}
            {subtitle && <p className={styles.cardSubtitle}>{subtitle}</p>}
          </div>
          {headerAction}
        </header>
      )}
      {children}
    </section>
  );
}

export type KpiCardProps = {
  label: string;
  value: string | number;
  hint?: string;
  span?: BentoSpan;
  action?: ReactNode;
};

export function KpiCard({ label, value, hint, span = 3, action }: KpiCardProps) {
  return (
    <BentoCard span={span} variant="solid" eyebrow={label} headerAction={action}>
      <strong className={styles.kpiValue}>{value}</strong>
      {hint && <span className={styles.kpiHint}>{hint}</span>}
    </BentoCard>
  );
}
