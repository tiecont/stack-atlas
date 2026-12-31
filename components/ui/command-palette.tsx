'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './command-palette.module.css';

export type CommandPaletteItem = {
  id: string;
  title: string;
  description?: string;
  group: string;
  badge?: string;
  href?: string;
  onSelect?: () => void;
};

export type CommandPaletteChip = {
  id: string;
  label: string;
};

export function isSafeInternalHref(href: string | undefined): href is string {
  if (!href || typeof href !== 'string') return false;
  return href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\');
}

export type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  eyebrow?: string;
  query: string;
  onQueryChange: (next: string) => void;
  placeholder?: string;
  chips?: ReadonlyArray<CommandPaletteChip>;
  activeChip?: string;
  onChipChange?: (chipId: string) => void;
  items: readonly CommandPaletteItem[];
  loading?: boolean;
  statusBanner?: ReactNode;
  emptyMessage?: string;
  hintText?: string;
  enableGlobalShortcut?: boolean;
  onNavigate?: (href: string) => void;
};

export function CommandPalette({
  open,
  onOpenChange,
  title = 'Search the Atlas',
  eyebrow = 'Stack Atlas',
  query,
  onQueryChange,
  placeholder = 'Search topics, articles, exercises, or jump to a command…',
  chips = [],
  activeChip,
  onChipChange,
  items,
  loading = false,
  statusBanner,
  emptyMessage = 'No matches. Try another term.',
  hintText = 'Use ↑↓ to navigate, ↵ to open, Esc to close',
  enableGlobalShortcut = true,
  onNavigate,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const linkRefs = useRef<Record<number, HTMLAnchorElement | null>>({});
  const titleId = useId();
  const listId = useId();
  const [activeIndex, setActiveIndex] = useState(0);

  const clampedIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      window.setTimeout(() => inputRef.current?.focus(), 20);
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    if (!enableGlobalShortcut) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
        return;
      }
      const target = event.target;
      const tag = target instanceof HTMLElement ? target.tagName : '';
      const editable = target instanceof HTMLElement && target.isContentEditable;
      if (event.key === '/' && !editable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        event.preventDefault();
        onOpenChange(true);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enableGlobalShortcut, onOpenChange, open]);

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      const selected = items[clampedIndex];
      if (!selected) return;
      event.preventDefault();
      if (selected.onSelect) {
        selected.onSelect();
        onOpenChange(false);
      } else if (isSafeInternalHref(selected.href)) {
        onOpenChange(false);
        if (onNavigate) {
          onNavigate(selected.href);
        } else {
          linkRefs.current[clampedIndex]?.click();
        }
      }
    }
  }

  const grouped = items.reduce<
    Array<{ group: string; entries: Array<{ item: CommandPaletteItem; flatIndex: number }> }>
  >((acc, item, flatIndex) => {
    let bucket = acc.find((entry) => entry.group === item.group);
    if (!bucket) {
      bucket = { group: item.group, entries: [] };
      acc.push(bucket);
    }
    bucket.entries.push({ item, flatIndex });
    return acc;
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onOpenChange(false);
      }}
    >
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>{eyebrow}</span>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Close search"
          onClick={() => onOpenChange(false)}
        >
          ×
        </button>
      </div>

      <div className={styles.inputWrap}>
        <label className="sr-only" htmlFor={`${titleId}-search`}>
          {placeholder}
        </label>
        <input
          ref={inputRef}
          id={`${titleId}-search`}
          type="search"
          role="searchbox"
          aria-autocomplete="list"
          aria-controls={listId}
          className={styles.input}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          autoComplete="off"
        />
      </div>

      {chips.length > 0 && onChipChange && (
        <div className={styles.chips} role="group" aria-label="Filter search results">
          {chips.map((chip) => {
            const isActive = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={isActive}
                className={`${styles.chip}${isActive ? ` ${styles.chipActive}` : ''}`}
                onClick={() => {
                  onChipChange(chip.id);
                  setActiveIndex(0);
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      <div className={styles.results} id={listId} aria-live="polite">
        {statusBanner}
        {loading ? (
          <p className={styles.empty}>Searching the library…</p>
        ) : grouped.length === 0 ? (
          <p className={styles.empty}>{emptyMessage}</p>
        ) : (
          grouped.map((section) => (
            <div key={section.group}>
              <div className={styles.groupLabel}>{section.group}</div>
              <ul className={styles.itemList}>
                {section.entries.map(({ item, flatIndex }) => {
                  const isHighlighted = flatIndex === clampedIndex;
                  const itemClass = `${styles.item}${isHighlighted ? ` ${styles.itemActive}` : ''}`;
                  return (
                    <li key={item.id}>
                      {isSafeInternalHref(item.href) ? (
                        <Link
                          ref={(node) => {
                            linkRefs.current[flatIndex] = node;
                          }}
                          href={item.href}
                          className={itemClass}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => onOpenChange(false)}
                        >
                          <span>
                            <strong className={styles.itemTitle}>{item.title}</strong>
                            {item.description && (
                              <small className={styles.itemDesc}>{item.description}</small>
                            )}
                          </span>
                          {item.badge && <span className={styles.itemKind}>{item.badge}</span>}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className={itemClass}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => {
                            item.onSelect?.();
                            onOpenChange(false);
                          }}
                        >
                          <span>
                            <strong className={styles.itemTitle}>{item.title}</strong>
                            {item.description && (
                              <small className={styles.itemDesc}>{item.description}</small>
                            )}
                          </span>
                          {item.badge && <span className={styles.itemKind}>{item.badge}</span>}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <footer className={styles.footer}>
        <span>{hintText}</span>
        <span className={styles.kbdGroup} aria-hidden="true">
          <kbd>⌘K</kbd>
          <kbd>/</kbd>
        </span>
      </footer>
    </dialog>
  );
}
