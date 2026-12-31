import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';
import '../support/css-module-hook.mjs';

const {
  ActivityHeatmap,
  Avatar,
  Badge,
  BentoCard,
  BentoGrid,
  CommandPalette,
  DataTable,
  Dialog,
  Drawer,
  EmptyState,
  EvidenceTierBadge,
  ExecutionStepStack,
  KpiCard,
  OtpInput,
  Popover,
  ProgressRing,
  QrCodeSvg,
  SegmentedControl,
  Skeleton,
  SplitPane,
  StatusPulse,
  Tabs,
  ToastViewport,
  buildHeatmapGrid,
  computeAvatarMonogram,
  computeHeatmapLevel,
  formatStepTimestamp,
  generateQrMatrix,
  isAllowedAvatarUrl,
  isSafeInternalHref,
  MAX_QR_PAYLOAD_BYTES,
  sanitizeOtpDigits,
} = await import('../../components/ui/index.ts');

test('Avatar enforces CRIT-10 allowlist and renders deterministic SVG monogram by default', () => {
  assert.equal(isAllowedAvatarUrl('https://avatars.githubusercontent.com/u/12345?v=4'), true);
  assert.equal(
    isAllowedAvatarUrl('https://www.gravatar.com/avatar/00000000000000000000000000000000'),
    true,
  );
  assert.equal(isAllowedAvatarUrl('https://gravatar.com/avatar/abc123'), true);

  // Blocked external trackers, non-HTTPS, credentials, wrong paths
  assert.equal(isAllowedAvatarUrl('https://evil.tracker.example/pixel.png'), false);
  assert.equal(isAllowedAvatarUrl('http://avatars.githubusercontent.com/u/1'), false);
  assert.equal(isAllowedAvatarUrl('https://gravatar.com/profile/123'), false);
  assert.equal(isAllowedAvatarUrl('https://user:pass@avatars.githubusercontent.com/u/1'), false);
  assert.equal(isAllowedAvatarUrl('javascript:alert(1)'), false);

  assert.equal(computeAvatarMonogram('alice.nguyen@acme.test'), 'AN');
  assert.equal(computeAvatarMonogram('staff@acme.test'), 'ST');

  const fallbackSvg = renderToStaticMarkup(
    React.createElement(Avatar, {
      name: 'Alice Nguyen',
      src: 'https://evil.tracker.example/pixel.png',
    }),
  );
  assert.match(fallbackSvg, /<svg/);
  assert.match(fallbackSvg, />AN<\/text>/);
  assert.doesNotMatch(fallbackSvg, /evil\.tracker\.example/);

  const allowedImg = renderToStaticMarkup(
    React.createElement(Avatar, {
      name: 'Alice Nguyen',
      src: 'https://avatars.githubusercontent.com/u/42?v=4',
    }),
  );
  assert.match(allowedImg, /<img/);
  assert.match(allowedImg, /referrerPolicy="no-referrer"|referrerpolicy="no-referrer"/i);
  assert.match(allowedImg, /crossOrigin="anonymous"|crossorigin="anonymous"/i);
});

test('QrCodeSvg generates valid ISO QR matrices across versions 1..10 and renders clean SVG', () => {
  const shortQr = generateQrMatrix('HELLO');
  assert.equal(shortQr.version, 1);
  assert.equal(shortQr.size, 21);
  assert.equal(shortQr.modules.length, 21);
  // Top-left 7x7 finder outer border is dark
  assert.equal(shortQr.modules[0][0], true);
  assert.equal(shortQr.modules[0][6], true);
  assert.equal(shortQr.modules[6][0], true);
  assert.equal(shortQr.modules[1][1], false);
  assert.equal(shortQr.modules[3][3], true);

  const otpUri =
    'otpauth://totp/StackAtlas:staff@acme.test?secret=JBSWY3DPEHPK3PXP&issuer=StackAtlas&algorithm=SHA1&digits=6&period=30';
  const totpQr = generateQrMatrix(otpUri);
  assert.ok(totpQr.version >= 5 && totpQr.version <= 10);
  assert.equal(totpQr.size, 17 + 4 * totpQr.version);

  const html = renderToStaticMarkup(
    React.createElement(QrCodeSvg, {
      value: otpUri,
      label: 'TOTP MFA QR',
      caption: 'Scan with authenticator',
    }),
  );
  assert.match(html, /<svg/);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="TOTP MFA QR"/);
  assert.match(html, /<path d="M/);
  assert.match(html, /Scan with authenticator/);

  // P2-7: Overflow payloads must fail loudly rather than silently truncating
  const oversized = 'A'.repeat(MAX_QR_PAYLOAD_BYTES + 1);
  assert.throws(() => generateQrMatrix(oversized), RangeError);
  const overflowHtml = renderToStaticMarkup(React.createElement(QrCodeSvg, { value: oversized }));
  assert.match(overflowHtml, /role="alert"/);
  assert.match(overflowHtml, /QR code unavailable/);

  // P2-7: CommandPalette internal URL guard blocks protocol-relative & external schemes
  assert.equal(isSafeInternalHref('/dashboard/'), true);
  assert.equal(isSafeInternalHref('//evil.example/phish'), false);
  assert.equal(isSafeInternalHref('https://evil.example/'), false);
  assert.equal(isSafeInternalHref('javascript:alert(1)'), false);
});

test('ActivityHeatmap builds 52-week grid with SR summary and intensity levels', () => {
  assert.equal(computeHeatmapLevel(0), 0);
  assert.equal(computeHeatmapLevel(1), 1);
  assert.equal(computeHeatmapLevel(3), 2);
  assert.equal(computeHeatmapLevel(5), 3);
  assert.equal(computeHeatmapLevel(8), 4);

  const grid = buildHeatmapGrid(
    [
      { date: '2026-12-30', count: 5 },
      { date: '2026-12-29', count: 1 },
    ],
    52,
    '2026-12-30',
  );
  assert.equal(grid.length, 364);
  assert.equal(grid[grid.length - 1].count, 5);
  assert.equal(grid[grid.length - 1].level, 3);

  const html = renderToStaticMarkup(
    React.createElement(ActivityHeatmap, {
      days: [{ date: '2026-12-30', count: 4 }],
      weeks: 52,
      endDateIso: '2026-12-30',
    }),
  );
  assert.match(html, /52-week learning activity heatmap/);
  assert.match(html, /4 verified learning actions/);
  assert.match(html, /<svg/);
});

test('ExecutionStepStack formats HH:MM:SS.mmm timestamps and renders collapsible trace', () => {
  assert.equal(formatStepTimestamp(Date.UTC(2026, 11, 30, 14, 5, 9, 42)), '14:05:09.042');
  assert.equal(formatStepTimestamp(undefined), '--:--:--.---');

  const html = renderToStaticMarkup(
    React.createElement(ExecutionStepStack, {
      title: 'Sandbox trace',
      isRunning: true,
      steps: [
        {
          id: 'queued',
          label: 'Queued for Go runner',
          status: 'success',
          timestampMs: Date.UTC(2026, 11, 30, 10, 0, 0, 125),
        },
        {
          id: 'running',
          label: 'Executing hidden test suite',
          status: 'active',
          timestampMs: Date.UTC(2026, 11, 30, 10, 0, 1, 5),
        },
      ],
    }),
  );
  assert.match(html, /Sandbox trace/);
  assert.match(html, /10:00:00\.125/);
  assert.match(html, /10:00:01\.005/);
  assert.match(html, /1\/2 steps/);
});

test('OtpInput sanitizes digits and renders 6 slots or emerald merged verified state', () => {
  assert.equal(sanitizeOtpDigits('12a3-45 678', 6), '123456');

  const slotsHtml = renderToStaticMarkup(
    React.createElement(OtpInput, {
      value: '123456',
      onChange: () => {},
      secondsRemaining: 24,
    }),
  );
  assert.match(slotsHtml, /data-otp-complete="true"/);
  assert.match(slotsHtml, /inputMode="numeric"|inputmode="numeric"/i);
  assert.match(slotsHtml, /24s/);

  const verifiedHtml = renderToStaticMarkup(
    React.createElement(OtpInput, {
      value: '123456',
      onChange: () => {},
      verified: true,
      verifiedLabel: 'MFA Verified',
    }),
  );
  assert.match(verifiedHtml, /data-otp-verified="true"/);
  assert.match(verifiedHtml, /MFA Verified/);
});

test('Remaining UI primitives (Bento, CommandPalette, SplitPane, ProgressRing, Tabs, Drawer, Dialog, Toast, Popover, Badge, SegmentedControl, DataTable, Skeleton) render cleanly on SSR', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      'div',
      null,
      React.createElement(
        BentoGrid,
        null,
        React.createElement(BentoCard, { span: 8, title: 'Continue Learning' }, 'Body'),
        React.createElement(KpiCard, {
          span: 4,
          label: 'Streak',
          value: '12d',
          hint: 'Longest 24d',
        }),
      ),
      React.createElement(Badge, { tone: 'success' }, 'PASSED'),
      React.createElement(StatusPulse, { label: 'LIVE SSE' }),
      React.createElement(EvidenceTierBadge, { tier: 'VERIFIED_LATER' }),
      React.createElement(ProgressRing, {
        value: 4,
        max: 5,
        label: 'Weekly goal',
        displayValue: '4/5',
      }),
      React.createElement(SegmentedControl, {
        label: 'Timeframe',
        value: '30d',
        options: [
          { value: '7d', label: '7d' },
          { value: '30d', label: '30d' },
        ],
        onChange: () => {},
      }),
      React.createElement(Tabs, {
        label: 'Sections',
        activeId: 'one',
        onChange: () => {},
        tabs: [
          { id: 'one', label: 'Overview', content: React.createElement('p', null, 'Tab 1') },
          { id: 'two', label: 'Audit', content: React.createElement('p', null, 'Tab 2') },
        ],
      }),
      React.createElement(SplitPane, {
        first: React.createElement('div', null, 'Left'),
        second: React.createElement('div', null, 'Right'),
      }),
      React.createElement(
        Dialog,
        { open: false, onClose: () => {}, title: 'Confirm action' },
        'Dialog body',
      ),
      React.createElement(
        Drawer,
        { open: true, onClose: () => {}, title: 'Code Diff Drawer' },
        'Drawer body',
      ),
      React.createElement(
        Popover,
        {
          label: 'Inbox',
          open: true,
          trigger: ({ controlsId }) =>
            React.createElement('button', { type: 'button', 'aria-controls': controlsId }, 'Bell'),
        },
        () => React.createElement('p', null, 'All caught up'),
      ),
      React.createElement(CommandPalette, {
        open: false,
        onOpenChange: () => {},
        query: '',
        onQueryChange: () => {},
        items: [{ id: 'go', title: 'Go Practice', group: 'Quick Jump', href: '/practice/' }],
      }),
      React.createElement(DataTable, {
        caption: 'Submissions',
        rows: [{ id: '1', name: 'go-basics-sum' }],
        getRowKey: (row) => row.id,
        columns: [{ id: 'name', header: 'Exercise', render: (row) => row.name }],
      }),
      React.createElement(Skeleton, { variant: 'card' }),
      React.createElement(EmptyState, { title: 'No notes yet' }),
      React.createElement(ToastViewport, {
        toasts: [{ id: 't1', title: 'Saved', tone: 'success' }],
        onDismiss: () => {},
      }),
    ),
  );

  assert.match(html, /Continue Learning/);
  assert.match(html, /LIVE SSE/);
  assert.match(html, /Verified Later/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="separator"/);
  assert.match(html, /Code Diff Drawer/);
  assert.match(html, /All caught up/);
  assert.match(html, /go-basics-sum/);
  assert.match(html, /No notes yet/);
  assert.match(html, /Saved/);
});
