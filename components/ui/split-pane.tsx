'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import styles from './split-pane.module.css';

export type SplitPaneProps = {
  direction?: 'horizontal' | 'vertical';
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  storageKey?: string;
  collapsedFirst?: boolean;
  label?: string;
  first: ReactNode;
  second: ReactNode;
  className?: string;
};

function clampRatio(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
}

export function SplitPane({
  direction = 'horizontal',
  defaultRatio = 40,
  minRatio = 22,
  maxRatio = 75,
  storageKey,
  collapsedFirst = false,
  label = 'Resize workspace panes',
  first,
  second,
  className,
}: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(defaultRatio);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = Number.parseFloat(saved);
        if (Number.isFinite(parsed)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setRatio(clampRatio(parsed, minRatio, maxRatio));
        }
      }
    } catch {
      // Ignore storage access failures.
    }
  }, [maxRatio, minRatio, storageKey]);

  const persistRatio = useCallback(
    (next: number) => {
      const bounded = clampRatio(next, minRatio, maxRatio);
      setRatio(bounded);
      if (storageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, String(bounded));
        } catch {
          // Ignore storage failures.
        }
      }
    },
    [maxRatio, minRatio, storageKey],
  );

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (direction === 'horizontal' && rect.width > 0) {
      const pct = ((event.clientX - rect.left) / rect.width) * 100;
      persistRatio(pct);
    } else if (direction === 'vertical' && rect.height > 0) {
      const pct = ((event.clientY - rect.top) / rect.height) * 100;
      persistRatio(pct);
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 5 : 2;
    if (
      (direction === 'horizontal' && event.key === 'ArrowLeft') ||
      (direction === 'vertical' && event.key === 'ArrowUp')
    ) {
      event.preventDefault();
      persistRatio(ratio - step);
    } else if (
      (direction === 'horizontal' && event.key === 'ArrowRight') ||
      (direction === 'vertical' && event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      persistRatio(ratio + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      persistRatio(minRatio);
    } else if (event.key === 'End') {
      event.preventDefault();
      persistRatio(maxRatio);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      persistRatio(defaultRatio);
    }
  }

  const isHorizontal = direction === 'horizontal';

  return (
    <div
      ref={containerRef}
      className={[styles.container, isHorizontal ? styles.horizontal : styles.vertical, className]
        .filter(Boolean)
        .join(' ')}
    >
      {!collapsedFirst && (
        <div
          className={styles.pane}
          style={{
            flexBasis: `${ratio}%`,
            flexGrow: 0,
            flexShrink: 0,
          }}
        >
          {first}
        </div>
      )}

      {!collapsedFirst && (
        <div
          role="separator"
          tabIndex={0}
          aria-label={label}
          aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
          aria-valuemin={minRatio}
          aria-valuemax={maxRatio}
          aria-valuenow={Math.round(ratio)}
          title="Drag to resize or double-click to reset"
          className={[
            styles.handle,
            isHorizontal ? styles.handleHorizontal : styles.handleVertical,
            dragging ? styles.handleDragging : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={() => persistRatio(defaultRatio)}
          onKeyDown={handleKeyDown}
        >
          <span className={styles.handleBar} aria-hidden="true" />
        </div>
      )}

      <div className={styles.pane} style={{ flex: '1 1 0%' }}>
        {second}
      </div>
    </div>
  );
}
