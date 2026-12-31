import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import {
  ApiError,
  createApiClient,
  LEARNING_EVIDENCE_TIERS,
  type CertificateVerificationResult,
  type LearningEvidenceType,
} from '@/lib/api/client';
import { EVIDENCE_TIER_META } from '@/features/progress/progress-store';

export const dynamic = 'force-dynamic';

type VerifyPageProps = {
  params: Promise<{ certificateId: string }>;
};

export const metadata: Metadata = {
  title: 'Verify Skill Certificate',
  description:
    'Cryptographically verify a Stack Atlas Open Badges 3.0 Ed25519 skill certificate and inspect server-verified LEARN-001 competency evidence.',
};

const apiBaseUrl =
  process.env['API_BASE_URL'] ||
  process.env['NEXT_PUBLIC_API_BASE_URL'] ||
  'http://localhost:3000/api/v1/';

async function loadVerification(
  certificateId: string,
): Promise<
  | { kind: 'ok'; result: CertificateVerificationResult }
  | { kind: 'not-found' }
  | { kind: 'error'; message: string }
> {
  const client = createApiClient(apiBaseUrl);
  try {
    const result = await client.verifyCertificate(certificateId, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3_500),
    });
    return { kind: 'ok', result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { kind: 'not-found' };
    }
    if (error instanceof TypeError) {
      return { kind: 'not-found' };
    }
    return {
      kind: 'error',
      message: 'The credential verification service is temporarily unavailable.',
    };
  }
}

function resolveTierCount(
  result: CertificateVerificationResult,
  tier: LearningEvidenceType,
): number {
  const summary = result.evidenceSummary;
  if (!summary) return 0;
  if (summary.tiers && typeof summary.tiers[tier] === 'number') {
    return summary.tiers[tier]!;
  }
  switch (tier) {
    case 'READ':
      return summary.readCount ?? 0;
    case 'CHECKPOINT_PASSED':
      return summary.checkpointCount ?? 0;
    case 'PRACTICED':
      return summary.practicedCount ?? 0;
    case 'APPLIED':
      return summary.appliedCount ?? 0;
    case 'VERIFIED_LATER':
      return summary.verifiedLaterCount ?? 0;
  }
}

export default async function VerifyCertificatePage({ params }: VerifyPageProps) {
  const { certificateId } = await params;
  const verification = await loadVerification(certificateId);

  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs items={[{ label: 'Verify Credential' }]} />

        <header className="page-intro">
          <span className="eyebrow">W3C Verifiable Credentials 2.0 · Open Badges 3.0</span>
          <h1>Skill Certificate Verification</h1>
          <p>
            Public cryptographic verification receipt backed by Ed25519 digital signatures and
            server-verified LEARN-001 mastery records. No private learner code or personal data is
            exposed.
          </p>
        </header>

        {verification.kind === 'not-found' && (
          <section className="cert-verify-banner cert-verify-invalid" role="status">
            <h2>Certificate Not Found</h2>
            <p>
              No verifiable skill certificate matches identifier <code>{certificateId}</code>.
            </p>
            <div className="account-links">
              <Link className="auth-back" href="/paths/">
                Explore Learning Paths
              </Link>
              <Link className="auth-back" href="/practice/">
                Open Practice IDE
              </Link>
            </div>
          </section>
        )}

        {verification.kind === 'error' && (
          <section className="cert-verify-banner cert-verify-invalid" role="alert">
            <h2>Verification Temporarily Unavailable</h2>
            <p>{verification.message}</p>
          </section>
        )}

        {verification.kind === 'ok' && (
          <section
            className={`cert-verify-banner ${
              verification.result.valid && !verification.result.revoked
                ? 'cert-verify-valid'
                : verification.result.revoked
                  ? 'cert-verify-revoked'
                  : 'cert-verify-invalid'
            }`}
            aria-labelledby="cert-status-heading"
          >
            <div className="cert-card-header">
              <div>
                <span className="eyebrow">{verification.result.credentialType}</span>
                <h2 id="cert-status-heading">
                  {verification.result.title ||
                    `Stack Atlas ${verification.result.subjectSlug} Credential`}
                </h2>
              </div>
              <span
                className={`evidence-badge ${
                  verification.result.valid && !verification.result.revoked
                    ? 'evidence-badge-checkpoint_passed'
                    : 'evidence-badge-applied'
                }`}
              >
                {verification.result.valid && !verification.result.revoked
                  ? 'CRYPTOGRAPHICALLY VERIFIED (ED25519)'
                  : verification.result.revoked
                    ? 'REVOKED'
                    : verification.result.status}
              </span>
            </div>

            {verification.result.revoked && (
              <p className="auth-error" role="alert">
                This credential was revoked
                {verification.result.revokedAt
                  ? ` on ${verification.result.revokedAt.slice(0, 10)}`
                  : ''}
                {verification.result.revocationReason
                  ? `: ${verification.result.revocationReason}`
                  : '.'}
              </p>
            )}

            <dl className="cert-meta-grid">
              <div>
                <dt>Certificate ID</dt>
                <dd>
                  <code>{verification.result.certificateId}</code>
                </dd>
              </div>
              <div>
                <dt>Subject</dt>
                <dd>
                  <code>{verification.result.subjectSlug}</code>
                </dd>
              </div>
              <div>
                <dt>Ed25519 Signature</dt>
                <dd>{verification.result.signatureValid ? 'Valid' : 'Invalid'}</dd>
              </div>
              <div>
                <dt>Issuer DID</dt>
                <dd>
                  <code>{verification.result.issuerDid}</code>
                </dd>
              </div>
              <div>
                <dt>Signing Key Fingerprint (kid)</dt>
                <dd>
                  <code>{verification.result.keyId}</code>
                </dd>
              </div>
              <div>
                <dt>Issued At</dt>
                <dd>{verification.result.issuedAt.slice(0, 10)}</dd>
              </div>
              {verification.result.recipientLabel && (
                <div>
                  <dt>Holder</dt>
                  <dd>{verification.result.recipientLabel}</dd>
                </div>
              )}
            </dl>

            <div className="account-subsection">
              <h3>LEARN-001 Verified Evidence Breakdown</h3>
              <div className="mastery-tier-grid">
                {LEARNING_EVIDENCE_TIERS.map((tier) => (
                  <article className="mastery-tier-card" key={tier}>
                    <span className={`evidence-badge evidence-badge-${tier.toLowerCase()}`}>
                      {EVIDENCE_TIER_META[tier].shortLabel}
                    </span>
                    <strong>{resolveTierCount(verification.result, tier)}</strong>
                    <small>{EVIDENCE_TIER_META[tier].label}</small>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
