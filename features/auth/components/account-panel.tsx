'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ApiError,
  api,
  LEARNING_EVIDENCE_TIERS,
  type AccountContext,
  type CredentialType,
  type DueReviewItem,
  type LearningEvidenceType,
  type LearningProgressSummary,
  type MfaSetupResult,
  type ReviewRating,
  type SkillCertificateSummary,
} from '@/lib/api/client';
import type { WebPlatform } from '@/lib/platform/config';
import { ThemeToggle } from '@/components/theme-toggle';
import { QrCodeSvg } from '@/components/ui/qr-code-svg';
import { LocaleSwitcher } from '@/features/i18n/locale-provider';
import { EVIDENCE_TIER_META } from '@/features/progress/progress-store';
import {
  EvidenceBadgeList,
  resetLocalLearningProgress,
} from '@/features/progress/components/learning-progress';

type Account = { id: string; email: string; createdAt: string };

function isAccount(value: unknown): value is Account {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'id' in value &&
    typeof value.id === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'createdAt' in value &&
    typeof value.createdAt === 'string'
  );
}

const REVIEW_RATINGS: ReadonlyArray<{ rating: ReviewRating; label: string }> = [
  { rating: 1, label: 'Again' },
  { rating: 2, label: 'Hard' },
  { rating: 3, label: 'Good' },
  { rating: 4, label: 'Easy' },
];

const CREDENTIAL_TYPE_LABELS: Readonly<Record<CredentialType, string>> = {
  PATH_MASTERY: 'Learning Path Mastery',
  DOMAIN_COMPETENCY: 'Domain Competency',
  EXERCISE_TRACK: 'Exercise Track Mastery',
};

export function normalizeSkillDomain(articleSlug: string): string {
  const trimmed = articleSlug.trim();
  if (trimmed.startsWith('exercise:')) {
    const exerciseId = trimmed.slice('exercise:'.length).toLowerCase();
    if (exerciseId.startsWith('go-')) return 'golang';
    if (exerciseId.startsWith('py-')) return 'python';
    if (exerciseId.startsWith('js-')) return 'javascript';
    if (exerciseId.startsWith('sql-')) return 'databases';
    return 'practice';
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts[0] === 'articles' && parts[1]) return parts[1];
  return parts[0] || 'general';
}

function buildLinkedInCertUrl(cert: SkillCertificateSummary, verifyUrl: string): string {
  const issued = new Date(cert.issuedAt);
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name:
      cert.title ||
      `Stack Atlas ${CREDENTIAL_TYPE_LABELS[cert.credentialType]}: ${cert.subjectSlug}`,
    organizationName: 'Stack Atlas',
    certId: cert.id,
    certUrl: verifyUrl,
  });
  if (Number.isFinite(issued.valueOf())) {
    params.set('issueYear', String(issued.getUTCFullYear()));
    params.set('issueMonth', String(issued.getUTCMonth() + 1));
  }
  return `https://www.linkedin.com/profile/add?${params.toString()}`;
}

export function AccountPanel({ platform = 'learner' }: { platform?: WebPlatform }) {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [context, setContext] = useState<AccountContext | null>(null);
  const [learning, setLearning] = useState<LearningProgressSummary | null>(null);
  const [dueReviews, setDueReviews] = useState<DueReviewItem[]>([]);
  const [certificates, setCertificates] = useState<SkillCertificateSummary[]>([]);
  const [claimType, setClaimType] = useState<CredentialType>('PATH_MASTERY');
  const [claimSubject, setClaimSubject] = useState('golang-backend');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResult | null>(null);
  const [savedRecoveryCodes, setSavedRecoveryCodes] = useState<string[] | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [eraseConfirmation, setEraseConfirmation] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadAccount() {
      try {
        const ctx = await api.getAccountContext();
        if (!active) return;
        if (ctx?.account && isAccount(ctx.account)) {
          setAccount(ctx.account);
          setContext(ctx);
          setMfaEnabled(Boolean(ctx.mfaEnabled));
        } else {
          throw new TypeError('Invalid account context');
        }
      } catch (ctxError) {
        if (!active) return;
        if (ctxError instanceof ApiError && ctxError.status === 401) {
          router.replace('/login');
          return;
        }
        try {
          const fallback = await api.get('account/me');
          if (!isAccount(fallback)) throw new TypeError('The account response is invalid.');
          if (active) setAccount(fallback);
        } catch (cause) {
          if (!active) return;
          if (cause instanceof ApiError && cause.status === 401) {
            router.replace('/login');
            return;
          }
          setError(cause instanceof Error ? cause.message : 'Your account could not be loaded.');
          return;
        }
      }

      if (platform === 'learner') {
        const [progressData, reviewsData, certsData] = await Promise.all([
          api.getLearningProgress().catch(() => null),
          api.listDueReviews().catch(() => []),
          api.listCertificates().catch(() => []),
        ]);
        if (!active) return;
        if (progressData) setLearning(progressData);
        setDueReviews(reviewsData);
        setCertificates(certsData);
      }
    }

    void loadAccount();
    return () => {
      active = false;
    };
  }, [platform, router]);

  const evidenceCounts = useMemo(() => {
    const counts: Record<LearningEvidenceType, number> = {
      READ: 0,
      CHECKPOINT_PASSED: 0,
      PRACTICED: 0,
      APPLIED: 0,
      VERIFIED_LATER: 0,
    };
    for (const record of learning?.evidence ?? []) {
      if (record.evidenceType in counts) {
        counts[record.evidenceType] += 1;
      }
    }
    return counts;
  }, [learning]);

  const skillMatrix = useMemo(() => {
    const byDomain = new Map<
      string,
      { domain: string; tiers: Set<LearningEvidenceType>; count: number }
    >();
    for (const record of learning?.evidence ?? []) {
      const domain = normalizeSkillDomain(record.articleSlug);
      const entry = byDomain.get(domain) ?? { domain, tiers: new Set(), count: 0 };
      entry.tiers.add(record.evidenceType);
      entry.count += 1;
      byDomain.set(domain, entry);
    }
    return [...byDomain.values()].sort((a, b) => b.count - a.count);
  }, [learning]);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api.post('auth/logout');
      resetLocalLearningProgress();
      router.replace('/login');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign out could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutAll() {
    setBusy(true);
    setError('');
    try {
      await api.logoutAll();
      resetLocalLearningProgress();
      router.replace('/login');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out all devices.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStartMfaSetup() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await api.setupMfa();
      setMfaSetup(result);
      setNotice(
        'Add this TOTP secret to your authenticator app, then enter a 6-digit code to verify.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not initialize MFA setup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.verifyMfa(mfaCode.trim());
      if (mfaSetup?.recoveryCodes && mfaSetup.recoveryCodes.length > 0) {
        setSavedRecoveryCodes(mfaSetup.recoveryCodes);
      }
      setMfaEnabled(true);
      setMfaSetup(null);
      setMfaCode('');
      setNotice(
        'TOTP Multi-Factor Authentication is now active on your account. Save your single-use recovery codes securely.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid TOTP verification code.');
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadRecoveryCodes(codes: readonly string[]) {
    const content = [
      'Stack Atlas MFA Single-Use Recovery Codes',
      'Store these codes securely. Each code can only be used once.',
      '',
      ...codes,
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'stack-atlas-mfa-recovery-codes.txt';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('Recovery codes downloaded as stack-atlas-mfa-recovery-codes.txt.');
  }

  async function handleCopyText(text: string, successNotice: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setNotice(successNotice);
      }
    } catch {
      setNotice('Copy manually from the displayed field.');
    }
  }

  async function handleClaimCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subjectSlug = claimSubject.trim();
    if (!subjectSlug) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const issued = await api.claimCertificate({
        credentialType: claimType,
        subjectSlug,
      });
      setCertificates((current) => [issued, ...current.filter((item) => item.id !== issued.id)]);
      setNotice(
        `Verifiable Skill Certificate issued for ${issued.subjectSlug} (Ed25519 key ${issued.keyId}).`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'You have not yet met the server-verified mastery criteria for this certificate.',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadCertificateJsonLd(cert: SkillCertificateSummary) {
    const payload = cert.credentialJsonLd ?? {
      '@context': [
        'https://www.w3.org/ns/credentials/v2',
        'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json',
      ],
      id: cert.id,
      type: ['VerifiableCredential', 'OpenBadgeCredential'],
      issuer: cert.issuerDid ?? 'did:web:stack-atlas.local',
      validFrom: cert.issuedAt,
      credentialSubject: {
        achievement: {
          name: cert.title ?? `${CREDENTIAL_TYPE_LABELS[cert.credentialType]}: ${cert.subjectSlug}`,
          criteria: { narrative: `Server-verified LEARN-001 mastery for ${cert.subjectSlug}` },
        },
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/ld+json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `stack-atlas-openbadge-${cert.subjectSlug}-${cert.id.slice(0, 8)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('Signed Open Badges 3.0 JSON-LD downloaded.');
  }

  async function handleDisableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.disableMfa(mfaCode.trim());
      setMfaEnabled(false);
      setMfaCode('');
      setNotice('TOTP Multi-Factor Authentication has been disabled.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disable MFA.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteReview(reviewId: string, rating: ReviewRating) {
    setError('');
    try {
      await api.completeReview(reviewId, rating);
      setDueReviews((items) => items.filter((item) => item.id !== reviewId));
      setNotice('FSRS spaced-repetition review recorded.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record review rating.');
    }
  }

  async function handleDsarExport() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const payload = await api.exportDsar();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'stack-atlas-dsar-export.json';
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice('GDPR DSAR export downloaded as JSON.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate DSAR export.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEraseAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (eraseConfirmation.trim() !== 'ERASE MY ACCOUNT') {
      setError('Type "ERASE MY ACCOUNT" exactly to confirm permanent erasure.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.eraseAccount(eraseConfirmation.trim());
      resetLocalLearningProgress();
      router.replace('/login');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Account erasure request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-page">
      <nav className="account-topbar" aria-label="Account navigation">
        <Link className="auth-brand" href={platform === 'admin' ? '/admin/' : '/'}>
          Stack Atlas {platform === 'admin' ? 'Admin' : ''}
        </Link>
        <div className="account-topbar-actions">
          <LocaleSwitcher />
          <ThemeToggle />
          <button
            className="auth-secondary-button"
            disabled={busy || !account}
            onClick={() => void handleLogoutAll()}
            type="button"
          >
            Revoke all sessions
          </button>
          <button
            className="auth-button"
            disabled={busy || !account}
            onClick={logout}
            type="button"
          >
            {busy ? 'Please wait…' : 'Sign out'}
          </button>
        </div>
      </nav>

      <section className="account-card" aria-live="polite">
        <p className="eyebrow">Your account</p>
        <h1>{account ? 'Welcome back' : error ? 'Account unavailable' : 'Loading account…'}</h1>
        {account && <p className="account-email">{account.email}</p>}
        {context?.platformRoles && context.platformRoles.length > 0 && (
          <p className="account-roles">Roles: {context.platformRoles.join(', ')}</p>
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
        {account && (
          <div className="account-links">
            {platform === 'admin' ? (
              <>
                <Link className="auth-back" href="/admin/">
                  Admin overview
                </Link>
                <Link className="auth-back" href="/admin/content/">
                  Content Studio
                </Link>
                <Link className="auth-back" href="/settings/">
                  Account Settings
                </Link>
              </>
            ) : (
              <>
                <Link className="auth-back" href="/dashboard/">
                  Open Bento Dashboard
                </Link>
                <Link className="auth-back" href="/settings/">
                  Account Settings
                </Link>
                <Link className="auth-back" href="/paths/">
                  Browse learning paths
                </Link>
                <Link className="auth-back" href="/topics/">
                  Explore topics
                </Link>
                <Link className="auth-back" href="/practice/">
                  Practice IDE
                </Link>
                <Link className="auth-back" href="/enterprise/">
                  Enterprise Console
                </Link>
              </>
            )}
          </div>
        )}
      </section>

      {account && platform === 'learner' && (
        <section className="account-card" aria-labelledby="mastery-heading">
          <p className="eyebrow">LEARN-001 · Mastery &amp; Spaced Repetition</p>
          <h2 id="mastery-heading">Learning Mastery Dashboard</h2>

          <div className="mastery-tier-grid">
            {LEARNING_EVIDENCE_TIERS.map((tier) => (
              <article className="mastery-tier-card" key={tier}>
                <span className={`evidence-badge evidence-badge-${tier.toLowerCase()}`}>
                  {EVIDENCE_TIER_META[tier].shortLabel}
                </span>
                <strong>{evidenceCounts[tier]}</strong>
                <small>{EVIDENCE_TIER_META[tier].label}</small>
              </article>
            ))}
          </div>

          <div className="account-subsection">
            <h3>FSRS Due Reviews Queue ({dueReviews.length})</h3>
            {dueReviews.length === 0 ? (
              <p className="auth-intro">
                You are all caught up! Complete checkpoints or exercises to schedule spaced reviews.
              </p>
            ) : (
              <ul className="review-queue-list">
                {dueReviews.map((review) => (
                  <li className="review-queue-item" key={review.id}>
                    <div>
                      <strong>{review.title || review.articleSlug}</strong>
                      <small>Due {review.dueAt.slice(0, 10)}</small>
                    </div>
                    <div className="review-rating-actions" role="group" aria-label="Recall rating">
                      {REVIEW_RATINGS.map((option) => (
                        <button
                          key={option.rating}
                          type="button"
                          className="filter-button"
                          onClick={() => void handleCompleteReview(review.id, option.rating)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="account-subsection">
            <h3>Skill Matrix by Domain</h3>
            {skillMatrix.length === 0 ? (
              <p className="auth-intro">
                Read articles, pass checkpoints, and solve sandboxed challenges to populate your
                domain skill matrix.
              </p>
            ) : (
              <ul className="review-queue-list">
                {skillMatrix.map((row) => (
                  <li className="review-queue-item" key={row.domain}>
                    <div>
                      <strong>{row.domain}</strong>
                      <small>{row.count} verified evidence records</small>
                    </div>
                    <EvidenceBadgeList tiers={[...row.tiers]} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {account && platform === 'learner' && (
        <section className="account-card" aria-labelledby="certificates-heading">
          <p className="eyebrow">W3C VC 2.0 · Open Badges 3.0 (Ed25519)</p>
          <h2 id="certificates-heading">Verifiable Skill Certificates</h2>
          <p className="auth-intro">
            Claim cryptographically signed skill certificates derived strictly from server-verified
            checkpoints, sandboxed test passes, and FSRS retention reviews.
          </p>

          <form className="auth-form" onSubmit={handleClaimCertificate}>
            <div className="cert-claim-row">
              <label>
                Credential type
                <select
                  value={claimType}
                  onChange={(event) => setClaimType(event.target.value as CredentialType)}
                >
                  <option value="PATH_MASTERY">Learning Path Mastery</option>
                  <option value="DOMAIN_COMPETENCY">Domain Competency</option>
                  <option value="EXERCISE_TRACK">Exercise Track Mastery</option>
                </select>
              </label>
              <label>
                Subject slug
                <input
                  list="certificate-subject-presets"
                  placeholder="e.g. golang-backend or golang"
                  required
                  type="text"
                  value={claimSubject}
                  onChange={(event) => setClaimSubject(event.target.value)}
                />
                <datalist id="certificate-subject-presets">
                  <option value="golang-backend" />
                  <option value="kubernetes-engineer" />
                  <option value="golang" />
                  <option value="distributed-systems" />
                  <option value="kubernetes" />
                </datalist>
              </label>
            </div>
            <div>
              <button className="auth-button" disabled={busy} type="submit">
                Claim verifiable certificate
              </button>
            </div>
          </form>

          {certificates.length === 0 ? (
            <p className="auth-intro">
              No certificates issued yet. Complete checkpoints, pass sandbox exercises, and verify
              retention to unlock Ed25519-signed Open Badges 3.0 credentials.
            </p>
          ) : (
            <ul className="cert-list">
              {certificates.map((cert) => {
                const relativeVerifyPath = `/verify/${encodeURIComponent(cert.id)}/`;
                const absoluteVerifyUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${relativeVerifyPath}`
                    : relativeVerifyPath;
                return (
                  <li className="cert-card" key={cert.id}>
                    <div className="cert-card-header">
                      <div>
                        <strong>
                          {cert.title ||
                            `${CREDENTIAL_TYPE_LABELS[cert.credentialType]}: ${cert.subjectSlug}`}
                        </strong>
                        <small>
                          <code>{cert.subjectSlug}</code> · Key <code>{cert.keyId}</code> · Issued{' '}
                          {cert.issuedAt.slice(0, 10)}
                        </small>
                      </div>
                      <span
                        className={`evidence-badge ${
                          cert.revokedAt
                            ? 'evidence-badge-applied'
                            : 'evidence-badge-checkpoint_passed'
                        }`}
                      >
                        {cert.revokedAt ? 'REVOKED' : 'VERIFIED ED25519'}
                      </span>
                    </div>
                    <div className="account-links">
                      <Link className="auth-back" href={relativeVerifyPath}>
                        Public verification page
                      </Link>
                      <button
                        className="auth-secondary-button"
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            absoluteVerifyUrl,
                            'Public certificate verification URL copied.',
                          )
                        }
                      >
                        Copy verify link
                      </button>
                      <button
                        className="auth-secondary-button"
                        type="button"
                        onClick={() => handleDownloadCertificateJsonLd(cert)}
                      >
                        Download Open Badges 3.0 JSON-LD
                      </button>
                      <a
                        className="auth-secondary-button"
                        href={buildLinkedInCertUrl(cert, absoluteVerifyUrl)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        Add to LinkedIn ↗
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {account && (
        <section className="account-card" aria-labelledby="security-mfa-heading">
          <p className="eyebrow">Account Security</p>
          <h2 id="security-mfa-heading">Multi-Factor Authentication (TOTP RFC 6238)</h2>
          <p className="auth-intro">
            Status: <strong>{mfaEnabled ? 'Enabled' : 'Not enabled'}</strong>
          </p>

          {!mfaEnabled && !mfaSetup && (
            <button
              className="auth-button"
              disabled={busy}
              onClick={() => void handleStartMfaSetup()}
              type="button"
            >
              Set up TOTP MFA
            </button>
          )}

          {mfaSetup && (
            <form className="auth-form" onSubmit={handleVerifyMfa}>
              <div className="mfa-secret-box">
                <QrCodeSvg
                  value={mfaSetup.otpauthUrl}
                  size={172}
                  label="Authenticator TOTP QR code"
                  caption="Scan with your authenticator app"
                />
                <strong>Authenticator Secret</strong>
                <code>{mfaSetup.secret}</code>
                <small>URI: {mfaSetup.otpauthUrl}</small>
              </div>
              {mfaSetup.recoveryCodes && mfaSetup.recoveryCodes.length > 0 && (
                <div className="recovery-codes-box" role="region" aria-label="MFA recovery codes">
                  <strong>Single-use recovery codes (save now — shown once)</strong>
                  <ul className="recovery-codes-grid">
                    {mfaSetup.recoveryCodes.map((code) => (
                      <li key={code}>
                        <code>{code}</code>
                      </li>
                    ))}
                  </ul>
                  <div className="account-links">
                    <button
                      className="auth-secondary-button"
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          mfaSetup.recoveryCodes!.join('\n'),
                          'Recovery codes copied to clipboard.',
                        )
                      }
                    >
                      Copy recovery codes
                    </button>
                    <button
                      className="auth-secondary-button"
                      type="button"
                      onClick={() => handleDownloadRecoveryCodes(mfaSetup.recoveryCodes!)}
                    >
                      Download recovery codes (.txt)
                    </button>
                  </div>
                </div>
              )}
              <label>
                Enter 6-digit authenticator code to activate MFA
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={8}
                  required
                  type="text"
                  value={mfaCode}
                  onChange={(event) => setMfaCode(event.target.value)}
                />
              </label>
              <button className="auth-button" disabled={busy} type="submit">
                Verify &amp; Enable MFA
              </button>
            </form>
          )}

          {savedRecoveryCodes && savedRecoveryCodes.length > 0 && (
            <div className="recovery-codes-box" role="status" aria-label="Saved MFA recovery codes">
              <strong>Save your single-use recovery codes before leaving this page</strong>
              <ul className="recovery-codes-grid">
                {savedRecoveryCodes.map((code) => (
                  <li key={code}>
                    <code>{code}</code>
                  </li>
                ))}
              </ul>
              <div className="account-links">
                <button
                  className="auth-secondary-button"
                  type="button"
                  onClick={() => handleDownloadRecoveryCodes(savedRecoveryCodes)}
                >
                  Download recovery codes (.txt)
                </button>
                <button
                  className="auth-secondary-button"
                  type="button"
                  onClick={() => setSavedRecoveryCodes(null)}
                >
                  I have saved these codes
                </button>
              </div>
            </div>
          )}

          {mfaEnabled && (
            <form className="auth-form" onSubmit={handleDisableMfa}>
              <label>
                Current TOTP or recovery code (required to disable MFA)
                <input
                  autoComplete="one-time-code"
                  inputMode="text"
                  maxLength={32}
                  placeholder="123456 or XXXX-XXXX"
                  required
                  type="text"
                  value={mfaCode}
                  onChange={(event) => setMfaCode(event.target.value)}
                />
              </label>
              <button className="auth-secondary-button" disabled={busy} type="submit">
                Disable MFA
              </button>
            </form>
          )}
        </section>
      )}

      {account && (
        <section className="account-card" aria-labelledby="privacy-gdpr-heading">
          <p className="eyebrow">Privacy &amp; GDPR Compliance</p>
          <h2 id="privacy-gdpr-heading">Data Portability &amp; Erasure</h2>
          <p className="auth-intro">
            Download a machine-readable JSON copy of your account, learning history, and submission
            metadata, or permanently anonymize your account.
          </p>
          <div className="account-links">
            <button
              className="auth-secondary-button"
              disabled={busy}
              onClick={() => void handleDsarExport()}
              type="button"
            >
              Export my data (DSAR JSON)
            </button>
          </div>

          <form className="auth-form" onSubmit={handleEraseAccount}>
            <label>
              Type <code>ERASE MY ACCOUNT</code> to permanently anonymize your profile
              <input
                autoComplete="off"
                placeholder="ERASE MY ACCOUNT"
                type="text"
                value={eraseConfirmation}
                onChange={(event) => setEraseConfirmation(event.target.value)}
              />
            </label>
            <button className="auth-danger-button" disabled={busy} type="submit">
              Erase account permanently
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
