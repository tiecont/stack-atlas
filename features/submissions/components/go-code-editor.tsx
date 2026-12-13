'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { tokenizeGoSource, type GoTokenKind } from '../go-syntax';
import styles from '../submission-workspace.module.css';

export type GoCodeEditorProps = {
  id: string;
  name?: string;
  label: string;
  filename?: string;
  exerciseId?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSubmitShortcut?: () => void;
  onReset?: () => void;
  disabled?: boolean;
};

const TOKEN_CLASS_MAP: Record<GoTokenKind, string | undefined> = {
  comment: styles.tokComment,
  string: styles.tokString,
  keyword: styles.tokKeyword,
  builtin: styles.tokBuiltin,
  type: styles.tokType,
  number: styles.tokNumber,
  func: styles.tokFunc,
  plain: undefined,
};

export function GoHighlightedCode({ code }: { code: string }) {
  const tokens = useMemo(() => tokenizeGoSource(code), [code]);
  return (
    <>
      {tokens.map((token, index) => {
        const className = TOKEN_CLASS_MAP[token.kind];
        return className ? (
          <span key={index} className={className}>
            {token.value}
          </span>
        ) : (
          token.value
        );
      })}
    </>
  );
}

export function GoCodeEditor({
  id,
  name = 'solution',
  label,
  filename = 'solution.go',
  exerciseId,
  value,
  onChange,
  onSubmitShortcut,
  onReset,
  disabled = false,
}: GoCodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const [tabIndents, setTabIndents] = useState(true);
  const [copied, setCopied] = useState(false);

  const lineCount = useMemo(() => (value ? value.split('\n').length : 1), [value]);

  useEffect(() => {
    if (!pendingSelection.current || !textareaRef.current) return;
    const { start, end } = pendingSelection.current;
    pendingSelection.current = null;
    textareaRef.current.selectionStart = start;
    textareaRef.current.selectionEnd = end;
  }, [value]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function syncScroll() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (preRef.current) {
      preRef.current.scrollTop = textarea.scrollTop;
      preRef.current.scrollLeft = textarea.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = textarea.scrollTop;
    }
  }

  function applyEdit(nextValue: string, nextStart: number, nextEnd: number) {
    pendingSelection.current = { start: nextStart, end: nextEnd };
    onChange(nextValue);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!disabled) onSubmitShortcut?.();
      return;
    }

    if (event.key === 'Escape') {
      if (tabIndents) {
        event.preventDefault();
        setTabIndents(false);
      }
      return;
    }

    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (event.key === 'Tab' && tabIndents) {
      event.preventDefault();
      if (disabled) return;

      if (!event.shiftKey && start === end) {
        const nextValue = `${value.slice(0, start)}\t${value.slice(end)}`;
        applyEdit(nextValue, start + 1, start + 1);
        return;
      }

      const blockStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIndex = value.indexOf('\n', end);
      const blockEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
      const selectedBlock = value.slice(blockStart, blockEnd);
      const lines = selectedBlock.split('\n');

      if (!event.shiftKey) {
        const indented = lines.map((line) => `\t${line}`).join('\n');
        const nextValue = `${value.slice(0, blockStart)}${indented}${value.slice(blockEnd)}`;
        applyEdit(nextValue, start + 1, end + lines.length);
        return;
      }

      let removedFirst = 0;
      let removedTotal = 0;
      const outdented = lines
        .map((line, index) => {
          let removed = 0;
          if (line.startsWith('\t')) {
            removed = 1;
          } else {
            const spaces = line.match(/^ {1,4}/);
            if (spaces) removed = spaces[0].length;
          }
          if (index === 0) removedFirst = removed;
          removedTotal += removed;
          return line.slice(removed);
        })
        .join('\n');

      const nextValue = `${value.slice(0, blockStart)}${outdented}${value.slice(blockEnd)}`;
      const nextStart = Math.max(blockStart, start - removedFirst);
      const nextEnd = Math.max(nextStart, end - removedTotal);
      applyEdit(nextValue, nextStart, nextEnd);
      return;
    }

    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (disabled) return;

      const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineBeforeCursor = value.slice(lineStart, start);
      const baseIndent = lineBeforeCursor.match(/^[ \t]*/)?.[0] ?? '';
      const trimmed = lineBeforeCursor.trimEnd();
      const extraIndent = trimmed.endsWith('{') || trimmed.endsWith('(') ? '\t' : '';
      const insertion = `\n${baseIndent}${extraIndent}`;
      const nextValue = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
      const nextCaret = start + insertion.length;
      applyEdit(nextValue, nextCaret, nextCaret);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  const highlightedSuffix = value.endsWith('\n') ? ' ' : '';

  return (
    <div className={styles.editorShell} data-filename={filename}>
      <div className={styles.editorToolbar}>
        <div className={styles.editorFileMeta}>
          <label className={styles.editorFilename} htmlFor={id}>
            {label}
          </label>
          {exerciseId && <span className={styles.editorMetaPill}>{exerciseId}</span>}
          <span className={styles.editorMetaPill}>
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className={styles.editorToolbarActions}>
          <span className={styles.shortcutPill} title="Keyboard shortcut to run tests">
            Ctrl/⌘ + Enter
          </span>
          <button
            type="button"
            className={`${styles.toolbarButton}${tabIndents ? ` ${styles.toolbarButtonActive}` : ''}`}
            aria-pressed={tabIndents}
            title="Toggle Tab key behavior (press Escape in editor to switch to focus navigation)"
            onClick={() => setTabIndents((current) => !current)}
          >
            {tabIndents ? 'Tab: Indent' : 'Tab: Focus'}
          </button>
          <button type="button" className={styles.toolbarButton} onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy code'}
          </button>
          {onReset && (
            <button
              type="button"
              className={styles.toolbarButton}
              disabled={disabled}
              onClick={onReset}
            >
              Reset starter
            </button>
          )}
        </div>
      </div>

      <div className={styles.editorBody}>
        <div className={styles.lineGutter} ref={gutterRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, index) => (
            <span key={index} className={styles.lineNumber}>
              {index + 1}
            </span>
          ))}
        </div>

        <div className={styles.codeStage}>
          <pre ref={preRef} className={styles.highlightLayer} aria-hidden="true">
            <code>
              <GoHighlightedCode code={`${value}${highlightedSuffix}`} />
            </code>
          </pre>
          <textarea
            ref={textareaRef}
            id={id}
            name={name}
            aria-label={label}
            className={styles.editorTextareaOverlay}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>
    </div>
  );
}
