'use client';

import { useMemo, useState, type ReactNode } from 'react';
import styles from './data-table.module.css';
import { Skeleton } from './skeleton';

export type DataTableColumn<T> = {
  id: string;
  header: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
};

export type DataTableProps<T> = {
  caption: string;
  rows: readonly T[];
  columns: ReadonlyArray<DataTableColumn<T>>;
  getRowKey: (row: T, index: number) => string;
  loading?: boolean;
  emptyMessage?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchPredicate?: (row: T, query: string) => boolean;
  toolbarAction?: ReactNode;
  className?: string;
};

export function DataTable<T>({
  caption,
  rows,
  columns,
  getRowKey,
  loading = false,
  emptyMessage = 'No records available.',
  searchable = false,
  searchPlaceholder = 'Filter rows…',
  searchPredicate,
  toolbarAction,
  className,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortColumnId, setSortColumnId] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const visibleRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered =
      searchable && normalized && searchPredicate
        ? rows.filter((row) => searchPredicate(row, normalized))
        : [...rows];

    if (!sortColumnId) return filtered;
    const column = columns.find((col) => col.id === sortColumnId);
    if (!column?.sortValue) return filtered;

    return [...filtered].sort((a, b) => {
      const av = column.sortValue!(a);
      const bv = column.sortValue!(b);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [columns, query, rows, searchPredicate, searchable, sortColumnId, sortDirection]);

  function toggleSort(columnId: string) {
    if (sortColumnId !== columnId) {
      setSortColumnId(columnId);
      setSortDirection('asc');
    } else {
      setSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    }
  }

  return (
    <div className={className ? `${styles.wrapper} ${className}` : styles.wrapper}>
      {(searchable || toolbarAction) && (
        <div className={styles.toolbar}>
          {searchable ? (
            <input
              type="search"
              className={styles.searchInput}
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          ) : (
            <span />
          )}
          {toolbarAction}
        </div>
      )}

      <div className={styles.scrollArea}>
        <table className={styles.table}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sortColumnId === col.id;
                const ariaSort = col.sortValue
                  ? isSorted
                    ? sortDirection === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                  : undefined;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={ariaSort}
                    className={col.align === 'right' ? styles.alignRight : undefined}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        className={styles.sortButton}
                        onClick={() => toggleSort(col.id)}
                      >
                        <span>{col.header}</span>
                        <span aria-hidden="true">
                          {isSorted ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}
                        </span>
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 4 }, (_, index) => (
                <tr key={`skeleton-${index}`}>
                  <td colSpan={columns.length}>
                    <Skeleton variant="table-row" />
                  </td>
                </tr>
              ))
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className={styles.emptyCell}>
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visibleRows.map((row, index) => (
                <tr key={getRowKey(row, index)}>
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={col.align === 'right' ? styles.alignRight : undefined}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
