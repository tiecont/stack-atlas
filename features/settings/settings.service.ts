import {
  api,
  type AccountContext,
  type AccountPreferences,
  type AccountProfile,
  type AccountSecurityEvent,
  type AccountSessionSummary,
  type MfaSetupResult,
  type UpdateAccountPreferencesInput,
  type UpdateAccountProfileInput,
  type createApiClient,
} from '@/lib/api/client';

export const SETTINGS_TABS = ['profile', 'security', 'sessions', 'preferences', 'privacy'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export function isSettingsTab(value: string | undefined): value is SettingsTab {
  return typeof value === 'string' && (SETTINGS_TABS as readonly string[]).includes(value);
}

export type SettingsApiTransport = Pick<
  ReturnType<typeof createApiClient>,
  | 'getAccountContext'
  | 'getAccountProfile'
  | 'updateAccountProfile'
  | 'getAccountPreferences'
  | 'updateAccountPreferences'
  | 'changePassword'
  | 'requestEmailChange'
  | 'confirmEmailChange'
  | 'listAccountSessions'
  | 'revokeAccountSession'
  | 'listAccountSecurityEvents'
  | 'setupMfa'
  | 'verifyMfa'
  | 'disableMfa'
  | 'logoutAll'
  | 'exportDsar'
  | 'eraseAccount'
>;

export type SettingsSnapshot = {
  context: AccountContext;
  profile: AccountProfile;
  preferences: AccountPreferences;
  sessions: AccountSessionSummary[];
  securityEvents: AccountSecurityEvent[];
};

export type PasswordStrength = {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
};

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: 'Too weak' };
  let points = 0;
  if (password.length >= 12) points += 1;
  if (password.length >= 16) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) points += 1;
  const clamped = Math.min(4, points) as 0 | 1 | 2 | 3 | 4;
  const labels: readonly PasswordStrength['label'][] = [
    'Too weak',
    'Weak',
    'Fair',
    'Strong',
    'Very strong',
  ];
  return { score: clamped, label: labels[clamped]! };
}

export function defaultProfileForAccount(context: AccountContext): AccountProfile {
  const handle = context.account.email.split('@')[0] || 'engineer';
  return {
    accountId: context.account.id,
    email: context.account.email,
    displayName: handle,
    username: handle.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
    jobTitle: '',
    targetRole: '',
    headline: '',
    bio: '',
    avatarUrl: null,
    timezone: 'UTC',
    publicProfileEnabled: false,
    onboardingCompletedAt: null,
  };
}

export function defaultPreferences(): AccountPreferences {
  return {
    theme: 'system',
    locale: 'en',
    weeklyGoalDays: 5,
    preferredRuntime: 'go',
    editorFontSize: 14,
    editorTabSize: 2,
    editorKeybindings: 'default',
    emailNotificationsEnabled: true,
    emailDigestFrequency: 'weekly',
    inAppNotificationsEnabled: true,
    reducedMotionOverride: 'system',
  };
}

export function createSettingsService(client: SettingsApiTransport = api) {
  async function loadSnapshot(signal?: AbortSignal): Promise<SettingsSnapshot> {
    const context = await client.getAccountContext({ signal });
    const [profile, preferences, sessions, securityEvents] = await Promise.all([
      client.getAccountProfile({ signal }).catch(() => defaultProfileForAccount(context)),
      client.getAccountPreferences({ signal }).catch(() => defaultPreferences()),
      client.listAccountSessions({ signal }).catch(() => []),
      client.listAccountSecurityEvents({ signal, limit: 20 }).catch(() => []),
    ]);
    return { context, profile, preferences, sessions, securityEvents };
  }

  return Object.freeze({
    loadSnapshot,
    updateProfile: (input: UpdateAccountProfileInput) => client.updateAccountProfile(input),
    updatePreferences: (input: UpdateAccountPreferencesInput) =>
      client.updateAccountPreferences(input),
    changePassword: (input: { currentPassword: string; newPassword: string }) =>
      client.changePassword(input),
    requestEmailChange: (input: { newEmail: string; currentPassword: string }) =>
      client.requestEmailChange(input),
    confirmEmailChange: (otp: string) => client.confirmEmailChange({ otp }),
    revokeSession: (sessionId: string) => client.revokeAccountSession(sessionId),
    logoutAll: () => client.logoutAll(),
    setupMfa: (): Promise<MfaSetupResult> => client.setupMfa(),
    verifyMfa: (code: string) => client.verifyMfa(code),
    disableMfa: (code: string) => client.disableMfa(code),
    exportDsar: () => client.exportDsar(),
    eraseAccount: (confirmation: string) => client.eraseAccount(confirmation),
  });
}
