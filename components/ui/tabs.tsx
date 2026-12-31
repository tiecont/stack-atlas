'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import styles from './tabs.module.css';

export type TabItem<T extends string = string> = {
  id: T;
  label: string;
  badge?: string | number;
  disabled?: boolean;
  content: ReactNode;
};

export type TabsProps<T extends string = string> = {
  label: string;
  tabs: ReadonlyArray<TabItem<T>>;
  activeId: T;
  onChange: (nextId: T) => void;
  className?: string;
};

export function Tabs<T extends string = string>({
  label,
  tabs,
  activeId,
  onChange,
  className,
}: TabsProps<T>) {
  const baseId = useId();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const enabledIndices = tabs.map((tab, i) => (tab.disabled ? -1 : i)).filter((i) => i !== -1);
    if (enabledIndices.length === 0) return;
    const pos = enabledIndices.indexOf(index);
    let targetIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      targetIndex = enabledIndices[(pos + 1) % enabledIndices.length]!;
    } else if (event.key === 'ArrowLeft') {
      targetIndex = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length]!;
    } else if (event.key === 'Home') {
      targetIndex = enabledIndices[0]!;
    } else if (event.key === 'End') {
      targetIndex = enabledIndices[enabledIndices.length - 1]!;
    }

    if (targetIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[targetIndex]!;
      onChange(targetTab.id);
      buttonRefs.current[targetIndex]?.focus();
    }
  }

  return (
    <div className={className ? `${styles.tabsRoot} ${className}` : styles.tabsRoot}>
      <div className={styles.tabList} role="tablist" aria-label={label}>
        {tabs.map((tab, index) => {
          const isSelected = activeTab?.id === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              disabled={tab.disabled}
              className={`${styles.tab}${isSelected ? ` ${styles.tabActive}` : ''}`}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && <span className={styles.tabBadge}>{tab.badge}</span>}
            </button>
          );
        })}
      </div>

      {activeTab && (
        <div
          id={`${baseId}-panel-${activeTab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          className={styles.tabPanel}
        >
          {activeTab.content}
        </div>
      )}
    </div>
  );
}
