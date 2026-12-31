import styles from './avatar.module.css';

/**
 * CRIT-10 privacy-hardened avatar host allowlist.
 * Arbitrary external URLs are blocked to prevent IP / tracking-pixel leakage.
 */
export const ALLOWED_AVATAR_HOSTS = Object.freeze([
  'avatars.githubusercontent.com',
  'gravatar.com',
  'www.gravatar.com',
] as const);

export function isAllowedAvatarUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'avatars.githubusercontent.com') {
    return parsed.pathname.length > 1;
  }
  if (host === 'gravatar.com' || host === 'www.gravatar.com') {
    return parsed.pathname.startsWith('/avatar/');
  }
  return false;
}

export function computeAvatarMonogram(nameOrEmail: string): string {
  const cleaned = nameOrEmail.trim();
  if (!cleaned) return 'SA';
  const base = cleaned.includes('@') ? (cleaned.split('@')[0] ?? cleaned) : cleaned;
  const tokens = base
    .replace(/[^a-zA-Z0-9\p{L}\s._-]/gu, ' ')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (tokens.length >= 2) {
    return `${tokens[0]![0] ?? ''}${tokens[1]![0] ?? ''}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}

export function computeAvatarHue(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 360;
}

const AVATAR_PALETTE: ReadonlyArray<{ bg: string; fg: string }> = [
  { bg: '#066f62', fg: '#ffffff' },
  { bg: '#184c85', fg: '#ffffff' },
  { bg: '#58358a', fg: '#ffffff' },
  { bg: '#115e38', fg: '#ffffff' },
  { bg: '#7c4a03', fg: '#ffffff' },
  { bg: '#1b4965', fg: '#ffffff' },
];

export type AvatarProps = {
  name: string;
  src?: string | null;
  size?: number;
  alt?: string;
  className?: string;
};

export function Avatar({ name, src, size = 32, alt, className }: AvatarProps) {
  const safeSrc = src && isAllowedAvatarUrl(src) ? src.trim() : null;
  const monogram = computeAvatarMonogram(name);
  const hue = computeAvatarHue(name);
  const swatch = AVATAR_PALETTE[hue % AVATAR_PALETTE.length]!;
  const label = alt ?? `${name} avatar`;

  return (
    <span
      className={className ? `${styles.avatar} ${className}` : styles.avatar}
      style={{ width: size, height: size }}
    >
      {safeSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.image}
          src={safeSrc}
          alt={label}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          crossOrigin="anonymous"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <svg
          className={styles.svg}
          viewBox="0 0 40 40"
          width={size}
          height={size}
          role="img"
          aria-label={label}
        >
          <rect width="40" height="40" rx="20" fill={swatch.bg} />
          <text
            x="20"
            y="21"
            textAnchor="middle"
            dominantBaseline="central"
            fill={swatch.fg}
            fontFamily="var(--font-sans)"
            fontSize="15"
            fontWeight="800"
          >
            {monogram}
          </text>
        </svg>
      )}
    </span>
  );
}
