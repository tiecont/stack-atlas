'use client';

import { useId, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import styles from './otp-input.module.css';

export type OtpInputProps = {
  length?: number;
  value: string;
  onChange: (nextValue: string) => void;
  onComplete?: (code: string) => void;
  label?: string;
  verified?: boolean;
  verifiedLabel?: string;
  error?: string;
  disabled?: boolean;
  secondsRemaining?: number;
  className?: string;
};

export function sanitizeOtpDigits(raw: string, maxLength: number): string {
  return raw.replace(/\D+/g, '').slice(0, maxLength);
}

export function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  label = '6-digit verification code',
  verified = false,
  verifiedLabel = 'Code verified',
  error,
  disabled = false,
  secondsRemaining,
  className,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const groupId = useId();
  const digits = sanitizeOtpDigits(value, length);
  const isComplete = digits.length === length;

  function updateDigits(nextRaw: string) {
    const clean = sanitizeOtpDigits(nextRaw, length);
    onChange(clean);
    if (clean.length === length) {
      onComplete?.(clean);
    }
  }

  function handleSlotChange(index: number, raw: string) {
    const clean = sanitizeOtpDigits(raw, length);
    if (clean.length > 1) {
      updateDigits(clean);
      const focusIdx = Math.min(length - 1, clean.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    const chars = Array.from({ length }, (_, i) => digits[i] ?? '');
    chars[index] = clean;
    const next = chars.join('').slice(0, length);
    updateDigits(next);
    if (clean && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        event.preventDefault();
        const chars = Array.from({ length }, (_, i) => digits[i] ?? '');
        chars[index - 1] = '';
        updateDigits(chars.join(''));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = sanitizeOtpDigits(event.clipboardData.getData('text'), length);
    if (!pasted) return;
    updateDigits(pasted);
    const focusIdx = Math.min(length - 1, pasted.length);
    inputRefs.current[focusIdx]?.focus();
  }

  return (
    <div
      className={className ? `${styles.container} ${className}` : styles.container}
      data-otp-complete={isComplete ? 'true' : 'false'}
      data-otp-verified={verified ? 'true' : 'false'}
    >
      <div className={styles.header}>
        <span id={groupId} className={styles.label}>
          {label}
        </span>
        {secondsRemaining !== undefined && (
          <span className={styles.timerPill} aria-label={`${secondsRemaining} seconds remaining`}>
            <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <circle
                cx="10"
                cy="10"
                r="8"
                fill="none"
                stroke="var(--line-strong)"
                strokeWidth="2.5"
              />
              <circle
                cx="10"
                cy="10"
                r="8"
                fill="none"
                stroke="var(--brand)"
                strokeWidth="2.5"
                strokeDasharray={50.27}
                strokeDashoffset={50.27 * (1 - Math.max(0, Math.min(30, secondsRemaining)) / 30)}
                transform="rotate(-90 10 10)"
              />
            </svg>
            <span>{secondsRemaining}s</span>
          </span>
        )}
      </div>

      {verified ? (
        <div className={styles.mergedBanner} role="status">
          <span className={styles.checkCircle} aria-hidden="true">
            ✓
          </span>
          <span>{verifiedLabel}</span>
        </div>
      ) : (
        <div className={styles.slots} role="group" aria-labelledby={groupId}>
          {Array.from({ length }, (_, index) => {
            const slotClass = [
              styles.slot,
              error ? styles.slotError : isComplete ? styles.slotComplete : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={length}
                disabled={disabled}
                aria-label={`${label}, digit ${index + 1} of ${length}`}
                aria-invalid={error ? 'true' : undefined}
                className={slotClass}
                value={digits[index] ?? ''}
                onChange={(event) => handleSlotChange(index, event.target.value)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                onPaste={handlePaste}
              />
            );
          })}
        </div>
      )}

      {error && (
        <p className={styles.errorText} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
