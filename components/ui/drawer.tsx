'use client';

import { useEffect, useId, type ReactNode } from 'react';
import styles from './drawer.module.css';

export type DrawerSide = 'left' | 'right' | 'bottom';

export type DrawerProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  side?: DrawerSide;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
};

const BACKDROP_CLASS: Record<DrawerSide, string> = {
  right: styles.backdropRight,
  left: styles.backdropLeft,
  bottom: styles.backdropBottom,
};

const PANEL_CLASS: Record<DrawerSide, string> = {
  right: styles.panelRight,
  left: styles.panelLeft,
  bottom: styles.panelBottom,
};

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  side = 'right',
  footer,
  children,
  className,
}: DrawerProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`${styles.backdrop} ${BACKDROP_CLASS[side]}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={[styles.panel, PANEL_CLASS[side], className].filter(Boolean).join(' ')}
      >
        <header className={styles.header}>
          <div>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          <button
            type="button"
            className={styles.closeButton}
            aria-label="Close drawer"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </aside>
    </div>
  );
}
