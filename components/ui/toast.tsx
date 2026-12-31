'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import styles from './toast.module.css';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export type ToastItem = {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
};

export type PushToastInput = Omit<ToastItem, 'id' | 'tone'> & {
  tone?: ToastTone;
  durationMs?: number;
};

type ToastContextValue = {
  toasts: readonly ToastItem[];
  pushToast: (input: PushToastInput) => string;
  dismissToast: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue>({
  toasts: [],
  pushToast: () => '',
  dismissToast: () => {},
});

const TONE_CLASS: Record<ToastTone, string> = {
  info: styles.toneInfo,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  error: styles.toneError,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seqRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((input: PushToastInput): string => {
    seqRef.current += 1;
    const id = `toast-${seqRef.current}`;
    const next: ToastItem = {
      id,
      title: input.title,
      description: input.description,
      tone: input.tone ?? 'info',
      actionLabel: input.actionLabel,
      onAction: input.onAction,
    };
    setToasts((current) => [...current.slice(-4), next]);
    const duration = input.durationMs ?? 5_000;
    if (duration > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== id));
      }, duration);
    }
    return id;
  }, []);

  const value = useMemo(
    () => ({ toasts, pushToast, dismissToast }),
    [toasts, pushToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: readonly ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className={styles.viewport} aria-live="polite" aria-label="Notifications">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`${styles.toast} ${TONE_CLASS[toast.tone]}`}
        >
          <div className={styles.content}>
            <strong className={styles.title}>{toast.title}</strong>
            {toast.description && <span>{toast.description}</span>}
          </div>
          <div className={styles.actions}>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  toast.onAction?.();
                  onDismiss(toast.id);
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className={styles.dismissBtn}
              aria-label="Dismiss notification"
              onClick={() => onDismiss(toast.id)}
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
