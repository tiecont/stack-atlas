'use client';

import { useMemo, useState } from 'react';
import styles from './activity-heatmap.module.css';

export type ActivityDay = {
  date: string; // YYYY-MM-DD
  count: number;
};

export type HeatmapCell = {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  weekIndex: number;
  dayOfWeek: number;
};

export function computeHeatmapLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

export function buildHeatmapGrid(
  days: readonly ActivityDay[],
  weeks = 52,
  endDateIso?: string,
): HeatmapCell[] {
  const byDate = new Map<string, number>();
  for (const item of days) {
    byDate.set(item.date.slice(0, 10), Math.max(0, Math.floor(item.count)));
  }

  const end = endDateIso ? new Date(`${endDateIso.slice(0, 10)}T00:00:00Z`) : new Date();
  const safeEnd = Number.isFinite(end.valueOf()) ? end : new Date();
  const endUtc = new Date(
    Date.UTC(safeEnd.getUTCFullYear(), safeEnd.getUTCMonth(), safeEnd.getUTCDate()),
  );
  const totalDays = Math.max(7, weeks * 7);
  const startUtc = new Date(endUtc.getTime() - (totalDays - 1) * 86_400_000);

  const cells: HeatmapCell[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    const current = new Date(startUtc.getTime() + i * 86_400_000);
    const iso = current.toISOString().slice(0, 10);
    const count = byDate.get(iso) ?? 0;
    cells.push({
      date: iso,
      count,
      level: computeHeatmapLevel(count),
      weekIndex: Math.floor(i / 7),
      dayOfWeek: i % 7,
    });
  }
  return cells;
}

const LEVEL_CLASS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: styles.level0,
  1: styles.level1,
  2: styles.level2,
  3: styles.level3,
  4: styles.level4,
};

export type ActivityHeatmapProps = {
  days: readonly ActivityDay[];
  weeks?: number;
  endDateIso?: string;
  label?: string;
  lessLabel?: string;
  moreLabel?: string;
  className?: string;
};

export function ActivityHeatmap({
  days,
  weeks = 52,
  endDateIso,
  label = '52-week learning activity heatmap',
  lessLabel = 'Less',
  moreLabel = 'More',
  className,
}: ActivityHeatmapProps) {
  const cells = useMemo(() => buildHeatmapGrid(days, weeks, endDateIso), [days, weeks, endDateIso]);
  const [focused, setFocused] = useState<HeatmapCell | null>(null);

  const totalActions = useMemo(() => cells.reduce((sum, cell) => sum + cell.count, 0), [cells]);
  const activeDays = useMemo(() => cells.filter((cell) => cell.count > 0).length, [cells]);

  const cellSize = 11;
  const gap = 3;
  const pitch = cellSize + gap;
  const svgWidth = weeks * pitch + 2;
  const svgHeight = 7 * pitch + 2;

  return (
    <div className={className ? `${styles.wrapper} ${className}` : styles.wrapper}>
      <div className={styles.header}>
        <span className={styles.readout} aria-live="polite">
          {focused
            ? `${focused.date}: ${focused.count} ${focused.count === 1 ? 'action' : 'actions'}`
            : `${totalActions} verified learning actions across ${activeDays} active days (${weeks} weeks)`}
        </span>
      </div>

      <p className="sr-only">
        {label}: {totalActions} total verified learning actions across {activeDays} active days over
        the past {weeks} weeks.
      </p>

      <div className={styles.scrollArea}>
        <svg
          className={styles.svg}
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={label}
        >
          {cells.map((cell) => (
            <rect
              key={cell.date}
              className={`${styles.cell} ${LEVEL_CLASS[cell.level]}`}
              x={cell.weekIndex * pitch + 1}
              y={cell.dayOfWeek * pitch + 1}
              width={cellSize}
              height={cellSize}
              tabIndex={0}
              role="button"
              aria-label={`${cell.date}: ${cell.count} actions`}
              onMouseEnter={() => setFocused(cell)}
              onFocus={() => setFocused(cell)}
              onMouseLeave={() => setFocused(null)}
              onBlur={() => setFocused(null)}
            >
              <title>{`${cell.date}: ${cell.count} actions`}</title>
            </rect>
          ))}
        </svg>
      </div>

      <div className={styles.legend} aria-hidden="true">
        <span>{lessLabel}</span>
        <span className={`${styles.legendSwatch} ${styles.swatch0}`} />
        <span className={`${styles.legendSwatch} ${styles.swatch1}`} />
        <span className={`${styles.legendSwatch} ${styles.swatch2}`} />
        <span className={`${styles.legendSwatch} ${styles.swatch3}`} />
        <span className={`${styles.legendSwatch} ${styles.swatch4}`} />
        <span>{moreLabel}</span>
      </div>
    </div>
  );
}
