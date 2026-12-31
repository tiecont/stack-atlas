export { ActivityHeatmap, buildHeatmapGrid, computeHeatmapLevel } from './activity-heatmap';
export type { ActivityDay, ActivityHeatmapProps, HeatmapCell } from './activity-heatmap';

export {
  ALLOWED_AVATAR_HOSTS,
  Avatar,
  computeAvatarHue,
  computeAvatarMonogram,
  isAllowedAvatarUrl,
} from './avatar';
export type { AvatarProps } from './avatar';

export { Badge, EvidenceTierBadge, StatusPulse } from './badge';
export type { BadgeProps, BadgeTone, MasteryTier, StatusPulseProps } from './badge';

export { BentoCard, BentoGrid, KpiCard } from './bento-grid';
export type {
  BentoCardProps,
  BentoCardVariant,
  BentoGridProps,
  BentoSpan,
  KpiCardProps,
} from './bento-grid';

export { CommandPalette, isSafeInternalHref } from './command-palette';
export type {
  CommandPaletteChip,
  CommandPaletteItem,
  CommandPaletteProps,
} from './command-palette';

export { DataTable } from './data-table';
export type { DataTableColumn, DataTableProps } from './data-table';

export { ConfirmDialog, Dialog } from './dialog';
export type { ConfirmDialogProps, DialogProps } from './dialog';

export { Drawer } from './drawer';
export type { DrawerProps, DrawerSide } from './drawer';

export { ExecutionStepStack, formatStepTimestamp } from './execution-step-stack';
export type {
  ExecutionStep,
  ExecutionStepStackProps,
  ExecutionStepStatus,
} from './execution-step-stack';

export { OtpInput, sanitizeOtpDigits } from './otp-input';
export type { OtpInputProps } from './otp-input';

export { Popover } from './popover';
export type { PopoverProps } from './popover';

export { ProgressRing } from './progress-ring';
export type { ProgressRingProps, ProgressRingTone } from './progress-ring';

export { MAX_QR_PAYLOAD_BYTES, QrCodeSvg, generateQrMatrix } from './qr-code-svg';
export type { QrCodeSvgProps, QrMatrixResult } from './qr-code-svg';

export { SegmentedControl } from './segmented-control';
export type { SegmentedControlProps, SegmentedOption } from './segmented-control';

export { EmptyState, Skeleton } from './skeleton';
export type { EmptyStateProps, SkeletonProps, SkeletonVariant } from './skeleton';

export { SplitPane } from './split-pane';
export type { SplitPaneProps } from './split-pane';

export { Tabs } from './tabs';
export type { TabItem, TabsProps } from './tabs';

export { ToastProvider, ToastViewport, useToast } from './toast';
export type { PushToastInput, ToastItem, ToastTone } from './toast';
