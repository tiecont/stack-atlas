'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import styles from './popover.module.css';

export type PopoverProps = {
  trigger: (props: {
    isOpen: boolean;
    toggle: () => void;
    controlsId: string;
    triggerRef: React.RefObject<HTMLButtonElement | null>;
  }) => ReactNode;
  children: (props: { close: () => void }) => ReactNode;
  align?: 'start' | 'end';
  label: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function Popover({
  trigger,
  children,
  align = 'end',
  label,
  open: controlledOpen,
  onOpenChange,
  className,
}: PopoverProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [returnFocusTick, setReturnFocusTick] = useState(0);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );

  const handleClose = useCallback(() => {
    setOpen(false);
    setReturnFocusTick((tick) => tick + 1);
  }, [setOpen]);

  const handleToggle = useCallback(() => {
    setOpen(!isOpen);
  }, [isOpen, setOpen]);

  useEffect(() => {
    if (returnFocusTick > 0) {
      triggerRef.current?.focus();
    }
  }, [returnFocusTick]);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setOpen]);

  return (
    <div ref={rootRef} className={className ? `${styles.root} ${className}` : styles.root}>
      {trigger({
        isOpen,
        toggle: handleToggle,
        controlsId: panelId,
        triggerRef,
      })}
      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          className={`${styles.panel} ${align === 'start' ? styles.alignStart : styles.alignEnd}`}
        >
          {children({ close: handleClose })}
        </div>
      )}
    </div>
  );
}
