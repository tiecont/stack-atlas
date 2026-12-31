'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ApiError, api } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';

export function LabVerifyWidget({ labId }: { labId: string }) {
  const [nonce, setNonce] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [commandHint, setCommandHint] = useState('');
  const [proofLine, setProofLine] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);

  async function handleRequestChallenge() {
    setBusy(true);
    setError('');
    setNotice('');
    setNeedsAuth(false);
    try {
      const challenge = await api.getLabChallenge(labId);
      setNonce(challenge.nonce);
      setChallengeToken(challenge.challengeToken);
      const hint =
        challenge.commandHint || `ATLAS_LAB_NONCE=${challenge.nonce} bash scripts/verify.sh`;
      setCommandHint(hint);
      setNotice(`Challenge nonce issued. Run: ${hint}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
        setError('Sign in to request a personalized lab verification challenge.');
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to fetch a challenge nonce. You can still paste an offline ATLAS_LAB_VERIFIED proof.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = proofLine.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('ATLAS_LAB_CHALLENGE:') && !challengeToken) {
      setError(
        'Request a challenge nonce first so the signed challengeToken can verify your ATLAS_LAB_CHALLENGE proof.',
      );
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    setNeedsAuth(false);
    try {
      const payload = trimmed.startsWith('ATLAS_LAB_CHALLENGE:')
        ? { proofLine: trimmed, challengeToken }
        : { proofLine: trimmed };
      const result = await api.verifyLabCompletion(labId, payload);
      if (result.verified) {
        setVerified(true);
        setNotice(
          result.message ||
            'Lab proof verified! Server-authoritative APPLIED mastery evidence has been awarded.',
        );
      } else {
        setError(result.message || 'Lab proof did not match expected attestation.');
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
        setError('Sign in to submit your lab verification proof.');
      } else {
        setError(cause instanceof Error ? cause.message : 'Unable to verify lab proof right now.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="guide-files lab-verify-card"
      aria-labelledby="lab-verify-heading"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 id="lab-verify-heading" style={{ margin: 0 }}>
            Verify Lab Completion (<code>APPLIED</code> Evidence)
          </h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.9rem' }}>
            Run <code>bash scripts/verify.sh</code> inside this lab directory and paste the{' '}
            <code>ATLAS_LAB_VERIFIED:{labId}:...</code> or{' '}
            <code>ATLAS_LAB_CHALLENGE:{labId}:...</code> output line below.
          </p>
        </div>
        {verified && <Badge tone="success">APPLIED VERIFIED</Badge>}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => void handleRequestChallenge()}
        >
          Request Challenge Nonce
        </button>
        {nonce && (
          <code style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-soft)' }}>
            {commandHint || `ATLAS_LAB_NONCE=${nonce} bash scripts/verify.sh`}
          </code>
        )}
      </div>

      <form
        onSubmit={handleSubmitProof}
        style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}
      >
        <label className="sr-only" htmlFor="lab-proof-input">
          Lab verification proof line
        </label>
        <input
          id="lab-proof-input"
          type="text"
          style={{
            flex: '1 1 280px',
            padding: '9px 12px',
            borderRadius: 9,
            border: '1px solid var(--line)',
            background: 'var(--surface-raised)',
            color: 'var(--ink)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.88rem',
          }}
          placeholder={`ATLAS_LAB_VERIFIED:${labId}:<hash>`}
          value={proofLine}
          onChange={(event) => setProofLine(event.target.value)}
          required
        />
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? 'Verifying…' : 'Verify Lab Proof'}
        </button>
      </form>

      {notice && (
        <p className="auth-notice" role="status" style={{ marginTop: 10 }}>
          {notice}
        </p>
      )}
      {error && (
        <p className="auth-error" role="alert" style={{ marginTop: 10 }}>
          {error}{' '}
          {needsAuth && (
            <Link className="text-link" href="/login/">
              Sign in
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
