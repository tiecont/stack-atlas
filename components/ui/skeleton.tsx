import type { CSSProperties, ReactNode } from 'react';
import styles from './skeleton.module.css';

export type SkeletonVariant = 'text' | 'card' | 'table-row' | 'circle';

const VARIANT_CLASS: Record<SkeletonVariant, string> = {
  text: styles.variantText,
  card: styles.variantCard,
  'table-row': styles.variantRow,
  circle: styles.variantCircle,
};

export type SkeletonProps = {
  variant?: SkeletonVariant;
  width?: number | string;
  height?: number | string;
  label?: string;
  className?: string;
};

export function Skeleton({
  variant = 'text',
  width,
  height,
  label = 'Loading content',
  className,
}: SkeletonProps) {
  const inlineStyle: CSSProperties = {};
  if (width !== undefined) inlineStyle.width = typeof width === 'number' ? `${width}px` : width;
  if (height !== undefined)
    inlineStyle.height = typeof height === 'number' ? `${height}px` : height;

  return (
    <span
      className={[styles.skeleton, VARIANT_CLASS[variant], className].filter(Boolean).join(' ')}
      style={inlineStyle}
      role="status"
      aria-busy="true"
      aria-label={label}
    />
  );
}

export type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <section className={className ? `${styles.emptyState} ${className}` : styles.emptyState}>
      <h3 className={styles.emptyTitle}>{title}</h3>
      {description && <p className={styles.emptyDescription}>{description}</p>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </section>
  );
}
