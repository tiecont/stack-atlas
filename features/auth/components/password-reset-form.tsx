'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api/client';

export function PasswordResetForm({ initialToken = '' }: { initialToken?: string }) {
  const [step, setStep] = useState<'request' | 'confirm'>(initialToken ? 'confirm' : 'request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const response = await api.requestPasswordReset(email.trim());
      if (response.token) {
        setToken(response.token);
      }
      setStep('confirm');
      setNotice(
        'If an account exists for that email, a password reset token has been issued. Enter your token and new password below.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to request password reset.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.confirmPasswordReset(token.trim(), newPassword);
      setNotice('Password updated successfully. You can now sign in with your new password.');
      setNewPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to confirm password reset.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="auth-step-tabs" role="tablist" aria-label="Password reset step">
        <button
          type="button"
          role="tab"
          aria-selected={step === 'request'}
          className={`filter-button${step === 'request' ? ' is-active' : ''}`}
          onClick={() => setStep('request')}
        >
          1. Request reset
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={step === 'confirm'}
          className={`filter-button${step === 'confirm' ? ' is-active' : ''}`}
          onClick={() => setStep('confirm')}
        >
          2. Set new password
        </button>
      </div>

      {step === 'request' ? (
        <form className="auth-form" onSubmit={handleRequest}>
          <label>
            Account email
            <input
              autoComplete="email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {notice && (
            <p className="auth-notice" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-button" disabled={busy} type="submit">
            {busy ? 'Sending…' : 'Request reset token'}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleConfirm}>
          <label>
            Reset token
            <input
              autoComplete="off"
              name="token"
              type="text"
              required
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          <label>
            New password (minimum 12 characters)
            <input
              autoComplete="new-password"
              name="newPassword"
              type="password"
              minLength={12}
              maxLength={128}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </label>
          {notice && (
            <p className="auth-notice" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-button" disabled={busy} type="submit">
            {busy ? 'Updating…' : 'Reset password'}
          </button>
        </form>
      )}

      <p className="auth-footnote">
        Remembered it? <Link href="/login/">Back to sign in</Link>
      </p>
    </>
  );
}
