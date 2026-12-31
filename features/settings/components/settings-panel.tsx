'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ApiError,
  type AccountSecurityEvent,
  type AccountSessionSummary,
  type MfaSetupResult,
  type SubmissionRuntime,
} from '@/lib/api/client';
import { Avatar, isAllowedAvatarUrl } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { OtpInput } from '@/components/ui/otp-input';
import { QrCodeSvg } from '@/components/ui/qr-code-svg';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, type TabItem } from '@/components/ui/tabs';
import { useLocale } from '@/features/i18n/locale-provider';
import { THEME_COOKIE_NAME } from '@/features/i18n/server';
import { resetLocalLearningProgress } from '@/features/progress/components/learning-progress';
import {
  createSettingsService,
  evaluatePasswordStrength,
  type SettingsSnapshot,
  type SettingsTab,
} from '../settings.service';
import styles from '../settings.module.css';

export function SettingsPanel({ initialTab = 'profile' }: { initialTab?: SettingsTab }) {
  const router = useRouter();
  const { setLocale } = useLocale();
  const service = useMemo(() => createSettingsService(), []);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Profile state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [publicProfileEnabled, setPublicProfileEnabled] = useState(false);

  // Security: Password & Email change + MFA
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailChangeRequested, setEmailChangeRequested] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResult | null>(null);
  const [mfaOtp, setMfaOtp] = useState('');
  const [mfaVerified, setMfaVerified] = useState(false);
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  // Preferences
  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>('system');
  const [localePref, setLocalePref] = useState<'en' | 'vi'>('en');
  const [weeklyGoalDays, setWeeklyGoalDays] = useState(5);
  const [preferredRuntime, setPreferredRuntime] = useState<SubmissionRuntime>('go');
  const [editorFontSize, setEditorFontSize] = useState(14);
  const [editorTabSize, setEditorTabSize] = useState<2 | 4>(2);
  const [editorKeybindings, setEditorKeybindings] = useState<'default' | 'vim' | 'emacs'>(
    'default',
  );
  const [emailDigest, setEmailDigest] = useState<'daily' | 'weekly' | 'never'>('weekly');
  const [reducedMotionOverride, setReducedMotionOverride] = useState<
    'system' | 'reduce' | 'no-preference'
  >('system');

  // Privacy
  const [eraseText, setEraseText] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    service
      .loadSnapshot(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setSnapshot(loaded);
        setUnauthenticated(false);
        setMfaEnabled(Boolean(loaded.context.mfaEnabled));
        setDisplayName(loaded.profile.displayName);
        setUsername(loaded.profile.username ?? '');
        setJobTitle(loaded.profile.jobTitle);
        setTargetRole(loaded.profile.targetRole);
        setHeadline(loaded.profile.headline);
        setBio(loaded.profile.bio);
        setAvatarUrl(loaded.profile.avatarUrl ?? '');
        setTimezone(loaded.profile.timezone || 'UTC');
        setPublicProfileEnabled(Boolean(loaded.profile.publicProfileEnabled));
        setThemePref(loaded.preferences.theme);
        setLocalePref(loaded.preferences.locale);
        setWeeklyGoalDays(loaded.preferences.weeklyGoalDays);
        setPreferredRuntime(loaded.preferences.preferredRuntime);
        setEditorFontSize(loaded.preferences.editorFontSize);
        setEditorTabSize(loaded.preferences.editorTabSize === 4 ? 4 : 2);
        setEditorKeybindings(loaded.preferences.editorKeybindings ?? 'default');
        setEmailDigest(loaded.preferences.emailDigestFrequency ?? 'weekly');
        setReducedMotionOverride(loaded.preferences.reducedMotionOverride ?? 'system');
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) {
          setUnauthenticated(true);
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Could not load account settings.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [service]);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const avatarValid = !avatarUrl.trim() || isAllowedAvatarUrl(avatarUrl.trim());

  const sessionColumns = useMemo<readonly DataTableColumn<AccountSessionSummary>[]>(
    () => [
      {
        id: 'device',
        header: 'Device / Agent',
        render: (row) => {
          const family = [row.browserFamily || row.browser, row.osFamily || row.os]
            .filter(Boolean)
            .join(' · ');
          return (
            <span>
              <strong>{row.deviceLabel || family || 'Browser session'}</strong>{' '}
              {family && row.deviceLabel && !row.deviceLabel.includes(family) ? (
                <span className={styles.hint}>({family})</span>
              ) : null}{' '}
              {row.isCurrent && <Badge tone="success">Current</Badge>}
            </span>
          );
        },
      },
      {
        id: 'ip',
        header: 'IP Hash',
        render: (row) => <code>{row.ipHash ? `${row.ipHash.slice(0, 12)}…` : '—'}</code>,
      },
      {
        id: 'seen',
        header: 'Last Active',
        render: (row) => (row.lastSeenAt || row.createdAt).slice(0, 19).replace('T', ' '),
      },
      {
        id: 'action',
        header: 'Action',
        align: 'right',
        render: (row) =>
          row.isCurrent ? (
            <Badge tone="neutral">Active</Badge>
          ) : (
            <button
              type="button"
              className={styles.dangerBtn}
              disabled={busy}
              onClick={() => void handleRevokeSession(row.sessionId)}
            >
              Revoke
            </button>
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy],
  );

  const securityEventColumns = useMemo<readonly DataTableColumn<AccountSecurityEvent>[]>(
    () => [
      {
        id: 'time',
        header: 'Timestamp',
        render: (row) => row.createdAt.slice(0, 19).replace('T', ' '),
      },
      {
        id: 'action',
        header: 'Event',
        render: (row) => <code>{row.action}</code>,
      },
      {
        id: 'outcome',
        header: 'Outcome',
        render: (row) => (
          <Badge tone={row.outcome.toLowerCase().includes('fail') ? 'danger' : 'success'}>
            {row.outcome}
          </Badge>
        ),
      },
      {
        id: 'ip',
        header: 'IP',
        render: (row) => (
          <code>{row.ipAddress || (row.ipHash ? `${row.ipHash.slice(0, 12)}…` : '—')}</code>
        ),
      },
    ],
    [],
  );

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!avatarValid) {
      setError(
        'Avatar URL must be HTTPS on avatars.githubusercontent.com or gravatar.com/avatar (CRIT-10).',
      );
      return;
    }
    setBusy(true);
    try {
      const trimmedUsername = username.trim();
      const updated = await service.updateProfile({
        displayName: displayName.trim(),
        username: trimmedUsername.length > 0 ? trimmedUsername : null,
        jobTitle: jobTitle.trim(),
        targetRole: targetRole.trim(),
        headline: headline.trim(),
        bio: bio.trim(),
        avatarUrl: avatarUrl.trim() || null,
        timezone: timezone.trim() || 'UTC',
        publicProfileEnabled,
      });
      setSnapshot((current) => (current ? { ...current, profile: updated } : current));
      setNotice('Profile updated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await service.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password updated cleanly.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change password.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await service.requestEmailChange({
        newEmail: newEmail.trim(),
        currentPassword: emailPassword,
      });
      setEmailChangeRequested(true);
      setEmailPassword('');
      setNotice('A 6-digit verification code has been dispatched to your new email address.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not initiate email change.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmEmailChange(code: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const updated = await service.confirmEmailChange(code);
      setSnapshot((current) =>
        current
          ? {
              ...current,
              context: {
                ...current.context,
                account: { ...current.context.account, email: updated.email },
              },
            }
          : current,
      );
      setEmailChangeRequested(false);
      setNewEmail('');
      setEmailOtp('');
      setNotice(`Primary account email updated to ${updated.email}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid email verification code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStartMfa() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await service.setupMfa();
      setMfaSetup(res);
      setMfaVerified(false);
      setMfaOtp('');
      setNotice('Scan the SVG QR code with your authenticator app and enter the 6-digit code.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start MFA setup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyMfaCode(code: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await service.verifyMfa(code);
      setMfaVerified(true);
      setMfaEnabled(true);
      if (mfaSetup?.recoveryCodes && mfaSetup.recoveryCodes.length > 0) {
        setRecoveryCodes(mfaSetup.recoveryCodes);
      }
      setMfaSetup(null);
      setNotice('TOTP MFA enabled. Save your single-use recovery codes securely.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid TOTP verification code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfaDisableCode.trim()) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await service.disableMfa(mfaDisableCode.trim());
      setMfaEnabled(false);
      setMfaDisableCode('');
      setNotice('TOTP MFA has been disabled.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disable MFA.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await service.revokeSession(sessionId);
      setSnapshot((current) =>
        current
          ? {
              ...current,
              sessions: current.sessions.filter((item) => item.sessionId !== sessionId),
            }
          : current,
      );
      setNotice('Session revoked.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to revoke session.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutAll() {
    setBusy(true);
    try {
      await service.logoutAll();
      resetLocalLearningProgress();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to revoke all sessions.');
      setBusy(false);
    }
  }

  async function handleSavePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const updated = await service.updatePreferences({
        theme: themePref,
        locale: localePref,
        weeklyGoalDays,
        preferredRuntime,
        editorFontSize,
        editorTabSize,
        editorKeybindings,
        emailDigestFrequency: emailDigest,
        reducedMotionOverride,
      });
      setSnapshot((current) => (current ? { ...current, preferences: updated } : current));
      setLocale(localePref);
      if (themePref === 'light' || themePref === 'dark') {
        document.documentElement.dataset.theme = themePref;
        document.cookie = `${THEME_COOKIE_NAME}=${themePref}; Path=/; Max-Age=31536000; SameSite=Lax`;
        try {
          window.localStorage.setItem('stack-atlas-theme', themePref);
        } catch {
          // Ignore storage errors.
        }
      }
      setNotice('Workspace preferences saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save preferences.');
    } finally {
      setBusy(false);
    }
  }

  async function handleExportDsar() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await service.exportDsar();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'stack-atlas-dsar-export.json';
      link.click();
      URL.revokeObjectURL(url);
      setNotice('GDPR DSAR export downloaded.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate DSAR export.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEraseAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (eraseText.trim() !== 'ERASE MY ACCOUNT') {
      setError('Type ERASE MY ACCOUNT exactly to confirm permanent erasure.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await service.eraseAccount('ERASE MY ACCOUNT');
      resetLocalLearningProgress();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Account erasure failed.');
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className={styles.shell} aria-busy="true" role="status">
        <Skeleton height={80} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (unauthenticated || !snapshot) {
    return (
      <section className={styles.header} aria-labelledby="settings-signin-heading">
        <div>
          <span className="eyebrow">Account Self-Service</span>
          <h1 id="settings-signin-heading">Sign in to manage Account Settings</h1>
          <p className={styles.subtitle}>
            Configure profile metadata, password, email OTP, TOTP MFA, active device sessions, and
            privacy exports.
          </p>
        </div>
        <Link className="button button-primary" href="/login/">
          Sign in
        </Link>
      </section>
    );
  }

  const tabs: TabItem[] = [
    {
      id: 'profile',
      label: 'Profile',
      content: (
        <section className={styles.card} aria-labelledby="settings-profile-heading">
          <h2 id="settings-profile-heading">Engineer Profile</h2>
          <div className={styles.avatarRow}>
            <Avatar
              name={displayName || snapshot.context.account.email}
              src={avatarValid ? avatarUrl.trim() || undefined : undefined}
              size={56}
            />
            <div>
              <strong>{snapshot.context.account.email}</strong>
              <p className={styles.hint}>
                Default SVG monogram prevents third-party IP leakage. External avatars are
                restricted to GitHub or Gravatar (`CRIT-10`).
              </p>
            </div>
          </div>
          <form className={styles.form} onSubmit={handleSaveProfile}>
            <div className={styles.formTwoCol}>
              <label className={styles.field}>
                Display Name
                <input
                  className={styles.input}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  required
                />
              </label>
              <label className={styles.field}>
                Username
                <input
                  className={styles.input}
                  placeholder="Optional handle (3+ chars)"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                Job Title
                <input
                  className={styles.input}
                  placeholder="Staff Backend Engineer"
                  value={jobTitle}
                  onChange={(event) => setJobTitle(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                Target Role
                <input
                  className={styles.input}
                  placeholder="Distributed Systems Architect"
                  value={targetRole}
                  onChange={(event) => setTargetRole(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                Headline
                <input
                  className={styles.input}
                  placeholder="Building fault-tolerant Go & Postgres platforms"
                  value={headline}
                  onChange={(event) => setHeadline(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                Timezone
                <input
                  className={styles.input}
                  placeholder="UTC"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                />
              </label>
            </div>
            <label className={styles.field}>
              Avatar URL (GitHub / Gravatar allowlist only)
              <input
                className={styles.input}
                type="url"
                placeholder="https://avatars.githubusercontent.com/u/..."
                value={avatarUrl}
                onChange={(event) => setAvatarUrl(event.target.value)}
              />
              {!avatarValid && (
                <span className="auth-error" role="alert">
                  Only HTTPS URLs on avatars.githubusercontent.com or gravatar.com/avatar are
                  accepted.
                </span>
              )}
            </label>
            <label className={styles.field}>
              Bio
              <textarea
                className={styles.textarea}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
              />
            </label>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={publicProfileEnabled}
                onChange={(event) => setPublicProfileEnabled(event.target.checked)}
              />
              Show display name on public Ed25519 certificate verification pages
            </label>
            <div className={styles.actions}>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                Save profile
              </button>
            </div>
          </form>
        </section>
      ),
    },
    {
      id: 'security',
      label: 'Security & MFA',
      content: (
        <div className={styles.cardGrid}>
          <section className={styles.card} aria-labelledby="settings-password-heading">
            <h2 id="settings-password-heading">Change Password</h2>
            <form className={styles.form} onSubmit={handleChangePassword}>
              <div className={styles.formTwoCol}>
                <label className={styles.field}>
                  Current Password
                  <input
                    className={styles.input}
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    required
                  />
                </label>
                <label className={styles.field}>
                  New Password
                  <input
                    className={styles.input}
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                  />
                </label>
              </div>
              <div className={styles.strengthBar} aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`${styles.strengthSegment}${
                      strength.score >= step
                        ? strength.score >= 3
                          ? ` ${styles.strengthStrong}`
                          : ` ${styles.strengthActive}`
                        : ''
                    }`}
                  />
                ))}
              </div>
              <p className={styles.hint}>
                Password strength: <strong>{strength.label}</strong> (minimum 12 characters with
                mixed case, digits, and symbols).
              </p>
              <div className={styles.actions}>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  Update password
                </button>
              </div>
            </form>
          </section>

          <section className={styles.card} aria-labelledby="settings-email-heading">
            <h2 id="settings-email-heading">Change Primary Email</h2>
            <p className={styles.hint}>
              Current email: <strong>{snapshot.context.account.email}</strong>
            </p>
            <form className={styles.form} onSubmit={handleRequestEmailChange}>
              <div className={styles.formTwoCol}>
                <label className={styles.field}>
                  New Email Address
                  <input
                    className={styles.input}
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    required
                  />
                </label>
                <label className={styles.field}>
                  Confirm Current Password
                  <input
                    className={styles.input}
                    type="password"
                    value={emailPassword}
                    onChange={(event) => setEmailPassword(event.target.value)}
                    required
                  />
                </label>
              </div>
              <div className={styles.actions}>
                <button type="submit" className={styles.secondaryBtn} disabled={busy}>
                  Send 6-digit OTP verification
                </button>
              </div>
            </form>
            {emailChangeRequested && (
              <div className={styles.cardRaised}>
                <h3>Enter 6-digit Email Verification Code</h3>
                <OtpInput
                  value={emailOtp}
                  onChange={setEmailOtp}
                  onComplete={(code) => void handleConfirmEmailChange(code)}
                  label="Email change verification code"
                />
              </div>
            )}
          </section>

          <section className={styles.card} aria-labelledby="settings-mfa-heading">
            <div className={styles.actions} style={{ justifyContent: 'space-between' }}>
              <h2 id="settings-mfa-heading">Two-Factor Authentication (TOTP MFA)</h2>
              <Badge tone={mfaEnabled ? 'success' : 'warning'}>
                {mfaEnabled ? 'Enabled' : 'Not configured'}
              </Badge>
            </div>
            {!mfaEnabled && !mfaSetup && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy}
                  onClick={() => void handleStartMfa()}
                >
                  Enable TOTP MFA
                </button>
              </div>
            )}
            {mfaSetup && (
              <div className={styles.cardRaised}>
                <h3>Scan Authenticator QR Code</h3>
                <QrCodeSvg
                  value={mfaSetup.otpauthUrl}
                  label="TOTP MFA setup QR code"
                  caption={`Manual secret: ${mfaSetup.secret}`}
                />
                <OtpInput
                  value={mfaOtp}
                  onChange={setMfaOtp}
                  onComplete={(code) => void handleVerifyMfaCode(code)}
                  verified={mfaVerified}
                  label="6-digit TOTP authenticator verification code"
                />
              </div>
            )}
            {recoveryCodes && recoveryCodes.length > 0 && (
              <div className={styles.cardRaised}>
                <h3>Single-Use Recovery Codes (Save Now)</h3>
                <ul className={styles.recoveryGrid}>
                  {recoveryCodes.map((code) => (
                    <li key={code} className={styles.recoveryCode}>
                      {code}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {mfaEnabled && (
              <form className={styles.form} onSubmit={handleDisableMfa}>
                <label className={styles.field}>
                  Disable MFA (enter current 6-digit TOTP or recovery code)
                  <input
                    className={styles.input}
                    value={mfaDisableCode}
                    onChange={(event) => setMfaDisableCode(event.target.value)}
                    placeholder="123456 or ABCD-1234"
                    required
                  />
                </label>
                <div className={styles.actions}>
                  <button type="submit" className={styles.dangerBtn} disabled={busy}>
                    Disable TOTP MFA
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      ),
    },
    {
      id: 'sessions',
      label: 'Sessions & Audit',
      badge: snapshot.sessions.length,
      content: (
        <div className={styles.cardGrid}>
          <section className={styles.card} aria-labelledby="settings-sessions-heading">
            <div className={styles.actions} style={{ justifyContent: 'space-between' }}>
              <div>
                <h2 id="settings-sessions-heading">Active Device Sessions</h2>
                <p className={styles.hint}>
                  Inspect and revoke individual device sessions or terminate all sessions at once.
                </p>
              </div>
              <button
                type="button"
                className={styles.dangerBtn}
                disabled={busy}
                onClick={() => void handleLogoutAll()}
              >
                Sign out all devices
              </button>
            </div>
            <DataTable
              caption="Active authenticated sessions"
              columns={sessionColumns}
              rows={snapshot.sessions}
              getRowKey={(row) => row.sessionId}
              emptyMessage="No active sessions recorded."
            />
          </section>

          <section className={styles.card} aria-labelledby="settings-sec-events-heading">
            <h2 id="settings-sec-events-heading">Personal Security Activity (Last 20 Events)</h2>
            <DataTable
              caption="Personal account security events"
              columns={securityEventColumns}
              rows={snapshot.securityEvents}
              getRowKey={(row) => row.id}
              emptyMessage="No security events recorded yet."
            />
          </section>
        </div>
      ),
    },
    {
      id: 'preferences',
      label: 'Preferences',
      content: (
        <section className={styles.card} aria-labelledby="settings-prefs-heading">
          <h2 id="settings-prefs-heading">Workspace &amp; Editor Preferences</h2>
          <form className={styles.form} onSubmit={handleSavePreferences}>
            <div className={styles.formTwoCol}>
              <label className={styles.field}>
                Color Theme
                <select
                  className={styles.select}
                  value={themePref}
                  onChange={(event) =>
                    setThemePref(event.target.value as 'light' | 'dark' | 'system')
                  }
                >
                  <option value="system">System default</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
              <label className={styles.field}>
                Interface Language
                <select
                  className={styles.select}
                  value={localePref}
                  onChange={(event) => setLocalePref(event.target.value === 'vi' ? 'vi' : 'en')}
                >
                  <option value="en">English (EN)</option>
                  <option value="vi">Tiếng Việt (VI)</option>
                </select>
              </label>
              <label className={styles.field}>
                Weekly Study Goal (days / week)
                <input
                  className={styles.input}
                  type="number"
                  min={1}
                  max={7}
                  value={weeklyGoalDays}
                  onChange={(event) => setWeeklyGoalDays(Number(event.target.value))}
                />
              </label>
              <label className={styles.field}>
                Preferred Sandbox Runtime
                <select
                  className={styles.select}
                  value={preferredRuntime}
                  onChange={(event) => setPreferredRuntime(event.target.value as SubmissionRuntime)}
                >
                  <option value="go">Go 1.24</option>
                  <option value="python">Python 3</option>
                  <option value="javascript">JavaScript / Node.js</option>
                  <option value="sql">SQL</option>
                </select>
              </label>
              <label className={styles.field}>
                Editor Font Size (px)
                <input
                  className={styles.input}
                  type="number"
                  min={12}
                  max={22}
                  value={editorFontSize}
                  onChange={(event) => setEditorFontSize(Number(event.target.value))}
                />
              </label>
              <label className={styles.field}>
                Editor Tab Size
                <select
                  className={styles.select}
                  value={editorTabSize}
                  onChange={(event) => setEditorTabSize(Number(event.target.value) === 4 ? 4 : 2)}
                >
                  <option value={2}>2 spaces</option>
                  <option value={4}>4 spaces</option>
                </select>
              </label>
              <label className={styles.field}>
                Editor Keybindings
                <select
                  className={styles.select}
                  value={editorKeybindings}
                  onChange={(event) =>
                    setEditorKeybindings(event.target.value as 'default' | 'vim' | 'emacs')
                  }
                >
                  <option value="default">Default</option>
                  <option value="vim">Vim</option>
                  <option value="emacs">Emacs</option>
                </select>
              </label>
              <label className={styles.field}>
                Email Digest Frequency
                <select
                  className={styles.select}
                  value={emailDigest}
                  onChange={(event) =>
                    setEmailDigest(event.target.value as 'daily' | 'weekly' | 'never')
                  }
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="never">Never</option>
                </select>
              </label>
            </div>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={reducedMotionOverride === 'reduce'}
                onChange={(event) =>
                  setReducedMotionOverride(event.target.checked ? 'reduce' : 'system')
                }
              />
              Reduce UI motion and transitions
            </label>
            <div className={styles.actions}>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                Save preferences
              </button>
            </div>
          </form>
        </section>
      ),
    },
    {
      id: 'privacy',
      label: 'Privacy & Data',
      content: (
        <div className={styles.cardGrid}>
          <section className={styles.card} aria-labelledby="settings-dsar-heading">
            <h2 id="settings-dsar-heading">GDPR Data Export (DSAR)</h2>
            <p className={styles.hint}>
              Download a portable JSON archive of your account profile, learning progress,
              submissions, bookmarks, notes, and certificates.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => void handleExportDsar()}
              >
                Download DSAR JSON export
              </button>
            </div>
          </section>

          <section className={styles.card} aria-labelledby="settings-erase-heading">
            <h2 id="settings-erase-heading">Permanent Account Erasure</h2>
            <p className={styles.hint}>
              Permanently erases your account, active sessions, notes, and personal learning data.
              This action cannot be undone.
            </p>
            <form className={styles.form} onSubmit={handleEraseAccount}>
              <label className={styles.field}>
                Type ERASE MY ACCOUNT to confirm
                <input
                  className={styles.input}
                  placeholder="ERASE MY ACCOUNT"
                  value={eraseText}
                  onChange={(event) => setEraseText(event.target.value)}
                  required
                />
              </label>
              <div className={styles.actions}>
                <button type="submit" className={styles.dangerBtn} disabled={busy}>
                  Erase account permanently
                </button>
              </div>
            </form>
          </section>
        </div>
      ),
    },
  ];

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Account Self-Service</span>
          <h1>Account Settings</h1>
          <p className={styles.subtitle}>
            Signed in as <strong>{snapshot.context.account.email}</strong>
          </p>
        </div>
        <div className={styles.actions}>
          <Link className={styles.secondaryBtn} href="/dashboard/">
            Back to Dashboard
          </Link>
        </div>
      </header>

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

      <Tabs
        label="Account Settings Sections"
        tabs={tabs}
        activeId={activeTab}
        onChange={(nextId) => setActiveTab(nextId as SettingsTab)}
      />
    </div>
  );
}
