'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, api, type SsoDiscoveryResult } from '@/lib/api/client';

function requiresMfa(error: ApiError): boolean {
  const code = typeof error.problem.code === 'string' ? error.problem.code : '';
  const detail = error.problem.detail ?? '';
  return (
    error.problem.mfaRequired === true ||
    code === 'mfa_required' ||
    code === 'mfa_challenge_required' ||
    /mfa|totp|two-factor/i.test(detail)
  );
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaChallengeActive, setMfaChallengeActive] = useState(false);
  const [ssoInfo, setSsoInfo] = useState<SsoDiscoveryResult | null>(null);
  const [ssoChecking, setSsoChecking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSsoDiscover() {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter your work email address to check Enterprise SSO.');
      return;
    }
    setError('');
    setNotice('');
    setSsoChecking(true);
    try {
      const discovery = await api.discoverSso(trimmed);
      setSsoInfo(discovery);
      if (discovery.ssoEnabled && discovery.authorizeUrl) {
        setNotice(
          `SSO enabled for ${discovery.organizationName ?? 'your organization'} (${(discovery.providerType ?? 'oidc').toUpperCase()}). Continue below.`,
        );
      } else {
        setNotice(
          'No enterprise SSO provider is configured for this email domain. Use password login.',
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to check SSO provider right now.');
    } finally {
      setSsoChecking(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const credentials = {
        email: email.trim(),
        password,
        ...(mfaChallengeActive && mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}),
      };
      if (mode === 'register') await api.post('account', { email: credentials.email, password });
      await api.post('auth/login', credentials);
      router.replace('/account');
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && requiresMfa(cause)) {
        setMfaChallengeActive(true);
        setNotice(
          'Enter the 6-digit TOTP code from your authenticator app or a single-use recovery code.',
        );
      } else if (cause instanceof ApiError && cause.status === 423) {
        setError(
          cause.problem.detail ||
            'Account temporarily locked due to repeated failed sign-in attempts. Try again later.',
        );
      } else if (cause instanceof ApiError && cause.status === 409) {
        setError('An account with this email already exists.');
      } else if (cause instanceof ApiError && cause.status === 401) {
        setError(
          mfaChallengeActive
            ? 'Invalid credentials or TOTP verification code.'
            : 'The email or password is incorrect.',
        );
      } else if (cause instanceof ApiError && cause.status === 400) {
        setError(cause.problem.detail || 'Check your email and password, then try again.');
      } else {
        setError(cause instanceof Error ? cause.message : 'The request could not be completed.');
      }
    } finally {
      setBusy(false);
    }
  }

  let resolvedSsoAuthorizeUrl: string | null = null;
  if (ssoInfo?.ssoEnabled && ssoInfo.authorizeUrl) {
    try {
      resolvedSsoAuthorizeUrl = api.resolveApiEndpointUrl(ssoInfo.authorizeUrl);
    } catch {
      resolvedSsoAuthorizeUrl = null;
    }
  }

  return (
    <form className="auth-form" method="post" onSubmit={submit}>
      <label>
        Email
        <input
          autoComplete="email"
          autoCapitalize="none"
          inputMode="email"
          name="email"
          onChange={(event) => {
            setEmail(event.target.value);
            setSsoInfo(null);
          }}
          required
          type="email"
          value={email}
        />
      </label>

      {mode === 'login' && (
        <div className="auth-sso-row">
          <button
            className="auth-secondary-button"
            disabled={ssoChecking || busy}
            onClick={() => void handleSsoDiscover()}
            type="button"
          >
            {ssoChecking ? 'Checking domain…' : 'Continue with Enterprise SSO'}
          </button>
          {resolvedSsoAuthorizeUrl && ssoInfo?.ssoEnabled && (
            <a className="auth-button auth-sso-link" href={resolvedSsoAuthorizeUrl}>
              Sign in via {ssoInfo.organizationName ?? 'SSO'} (
              {(ssoInfo.providerType ?? 'oidc').toUpperCase()})
            </a>
          )}
        </div>
      )}

      <label>
        Password
        <input
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          maxLength={128}
          minLength={12}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>

      {mode === 'login' && mfaChallengeActive && (
        <label>
          Authenticator TOTP or recovery code
          <input
            autoComplete="one-time-code"
            inputMode="text"
            maxLength={32}
            name="mfaCode"
            onChange={(event) => setMfaCode(event.target.value)}
            placeholder="123456 or XXXX-XXXX"
            required
            type="text"
            value={mfaCode}
          />
        </label>
      )}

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
        {busy
          ? 'Please wait…'
          : mode === 'login'
            ? mfaChallengeActive
              ? 'Verify & Sign in'
              : 'Sign in'
            : 'Create account'}
      </button>

      {mode === 'login' && (
        <div className="auth-helper-links">
          <Link className="auth-back" href="/reset-password/">
            Forgot password?
          </Link>
          {!mfaChallengeActive && (
            <button
              className="auth-inline-toggle"
              onClick={() => setMfaChallengeActive(true)}
              type="button"
            >
              Have a TOTP MFA code?
            </button>
          )}
        </div>
      )}
    </form>
  );
}
