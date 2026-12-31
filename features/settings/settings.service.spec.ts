import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSettingsService,
  defaultPreferences,
  defaultProfileForAccount,
  evaluatePasswordStrength,
  isSettingsTab,
  type SettingsApiTransport,
} from './settings.service';

test('evaluatePasswordStrength scores weak and strong passwords accurately', () => {
  assert.equal(evaluatePasswordStrength('').score, 0);
  assert.equal(evaluatePasswordStrength('short').score, 0);
  assert.equal(evaluatePasswordStrength('LongPassword12!').score, 3);
  assert.equal(evaluatePasswordStrength('CorrectHorseBattery99!').score, 4);
  assert.equal(evaluatePasswordStrength('CorrectHorseBattery99!').label, 'Very strong');
});

test('isSettingsTab validates the 5 supported settings routes', () => {
  for (const tab of ['profile', 'security', 'sessions', 'preferences', 'privacy']) {
    assert.equal(isSettingsTab(tab), true);
  }
  assert.equal(isSettingsTab('unknown'), false);
  assert.equal(isSettingsTab(undefined), false);
});

test('createSettingsService loads snapshot with safe fallbacks and forwards mutations', async () => {
  const revoked: string[] = [];
  const confirmedOtps: string[] = [];
  const context = {
    account: { id: 'acc-1', email: 'sre@acme.test', createdAt: '2026-12-01T00:00:00.000Z' },
    platformRoles: ['learner'],
    permissions: [],
    mfaEnabled: false,
    organizations: [],
  };

  const transport: SettingsApiTransport = {
    getAccountContext: async () => context,
    getAccountProfile: async () => defaultProfileForAccount(context),
    updateAccountProfile: async (input) => ({ ...defaultProfileForAccount(context), ...input }),
    getAccountPreferences: async () => defaultPreferences(),
    updateAccountPreferences: async (input) => ({ ...defaultPreferences(), ...input }),
    changePassword: async () => ({ ok: true }),
    requestEmailChange: async () => ({ requested: true }),
    confirmEmailChange: async (input) => {
      confirmedOtps.push(input.otp);
      return { updated: true, email: 'new@acme.test' };
    },
    listAccountSessions: async () => [
      {
        sessionId: 'sess-1',
        isCurrent: true,
        deviceLabel: 'Chrome Linux',
        createdAt: '2026-12-30T00:00:00.000Z',
        lastSeenAt: '2026-12-30T00:00:00.000Z',
      },
      {
        sessionId: 'sess-2',
        isCurrent: false,
        deviceLabel: 'Safari iOS',
        createdAt: '2026-12-29T00:00:00.000Z',
        lastSeenAt: '2026-12-29T00:00:00.000Z',
      },
    ],
    revokeAccountSession: async (id) => {
      revoked.push(id);
    },
    listAccountSecurityEvents: async () => [],
    setupMfa: async () => ({ secret: 'ABC', otpauthUrl: 'otpauth://totp/StackAtlas:sre' }),
    verifyMfa: async () => ({ enabled: true }),
    disableMfa: async () => ({ enabled: false }),
    logoutAll: async () => ({ ok: true }),
    exportDsar: async () => ({ account: context.account }),
    eraseAccount: async () => ({ erased: true }),
  };

  const service = createSettingsService(transport);
  const snapshot = await service.loadSnapshot();
  assert.equal(snapshot.profile.username, 'sre');
  assert.equal(snapshot.sessions.length, 2);

  await service.confirmEmailChange('123456');
  assert.deepEqual(confirmedOtps, ['123456']);

  await service.revokeSession('sess-2');
  assert.deepEqual(revoked, ['sess-2']);
});
