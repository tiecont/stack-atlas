'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { SubmissionRuntime } from '@/lib/api/client';
import { tokenizeSource, type CodeLanguage, type CodeTokenKind } from '../code-syntax';
import styles from '../submission-workspace.module.css';

export type GoCodeEditorProps = {
  id: string;
  name?: string;
  label: string;
  filename?: string;
  exerciseId?: string;
  runtime?: SubmissionRuntime;
  value: string;
  onChange: (nextValue: string) => void;
  onSubmitShortcut?: () => void;
  onScratchpadShortcut?: () => void;
  onReset?: () => void;
  jumpToLine?: { line: number; seq: number } | null;
  disabled?: boolean;
};

export type CodeWorkspaceEditorProps = GoCodeEditorProps;

type UndoSnapshot = {
  value: string;
  start: number;
  end: number;
};

const MAX_UNDO_HISTORY = 100;

const TOKEN_CLASS_MAP: Record<CodeTokenKind, string | undefined> = {
  comment: styles.tokComment,
  string: styles.tokString,
  keyword: styles.tokKeyword,
  builtin: styles.tokBuiltin,
  type: styles.tokType,
  number: styles.tokNumber,
  func: styles.tokFunc,
  plain: undefined,
};

export function HighlightedCode({
  code,
  runtime = 'go',
  language,
}: {
  code: string;
  runtime?: SubmissionRuntime;
  language?: CodeLanguage | string;
}) {
  const effectiveLang = language ?? runtime;
  const tokens = useMemo(() => tokenizeSource(code, effectiveLang), [code, effectiveLang]);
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

export const GoHighlightedCode = HighlightedCode;

function computeCursorPosition(text: string, offset: number): { line: number; col: number } {
  const safeOffset = Math.max(0, Math.min(text.length, offset));
  const before = text.slice(0, safeOffset);
  const lines = before.split('\n');
  return { line: lines.length, col: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

export function CodeWorkspaceEditor({
  id,
  name = 'solution',
  label,
  filename = 'solution.go',
  exerciseId,
  runtime = 'go',
  value,
  onChange,
  onSubmitShortcut,
  onScratchpadShortcut,
  onReset,
  jumpToLine,
  disabled = false,
}: CodeWorkspaceEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const undoStack = useRef<UndoSnapshot[]>([]);
  const redoStack = useRef<UndoSnapshot[]>([]);
  const lastExerciseId = useRef<string | undefined>(exerciseId);
  const [tabIndents, setTabIndents] = useState(true);
  const [copied, setCopied] = useState(false);
  const [cursor, setCursor] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const lineCount = useMemo(() => (value ? value.split('\n').length : 1), [value]);

  useEffect(() => {
    if (lastExerciseId.current !== exerciseId) {
      lastExerciseId.current = exerciseId;
      undoStack.current = [];
      redoStack.current = [];
      setCursor({ line: 1, col: 1 });
    }
  }, [exerciseId]);

  useEffect(() => {
    if (!pendingSelection.current || !textareaRef.current) return;
    const { start, end } = pendingSelection.current;
    pendingSelection.current = null;
    textareaRef.current.selectionStart = start;
    textareaRef.current.selectionEnd = end;
    setCursor(computeCursorPosition(value, start));
  }, [value]);

  useEffect(() => {
    if (!jumpToLine || !textareaRef.current) return;
    const targetLine = Math.max(1, Math.min(lineCount, jumpToLine.line));
    const lines = value.split('\n');
    let offset = 0;
    for (let idx = 0; idx < targetLine - 1; idx += 1) {
      offset += (lines[idx]?.length ?? 0) + 1;
    }
    textareaRef.current.focus();
    textareaRef.current.selectionStart = offset;
    textareaRef.current.selectionEnd = offset + (lines[targetLine - 1]?.length ?? 0);
    setCursor({ line: targetLine, col: 1 });
    const lineHeightPx = 20.15;
    textareaRef.current.scrollTop = Math.max(0, (targetLine - 4) * lineHeightPx);
    syncScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpToLine?.seq]);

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

  function updateCursorFromTextarea() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    setCursor(computeCursorPosition(textarea.value, textarea.selectionStart ?? 0));
  }

  function pushUndo(snapshot: UndoSnapshot) {
    const stack = undoStack.current;
    const prev = stack[stack.length - 1];
    if (prev && prev.value === snapshot.value) return;
    stack.push(snapshot);
    if (stack.length > MAX_UNDO_HISTORY) stack.shift();
    redoStack.current = [];
  }

  function applyEdit(nextValue: string, nextStart: number, nextEnd: number) {
    const textarea = textareaRef.current;
    pushUndo({
      value,
      start: textarea?.selectionStart ?? value.length,
      end: textarea?.selectionEnd ?? value.length,
    });
    pendingSelection.current = { start: nextStart, end: nextEnd };
    onChange(nextValue);
  }

  function handleUndo() {
    const previous = undoStack.current.pop();
    if (!previous) return false;
    const textarea = textareaRef.current;
    redoStack.current.push({
      value,
      start: textarea?.selectionStart ?? value.length,
      end: textarea?.selectionEnd ?? value.length,
    });
    pendingSelection.current = { start: previous.start, end: previous.end };
    onChange(previous.value);
    return true;
  }

  function handleRedo() {
    const next = redoStack.current.pop();
    if (!next) return false;
    const textarea = textareaRef.current;
    undoStack.current.push({
      value,
      start: textarea?.selectionStart ?? value.length,
      end: textarea?.selectionEnd ?? value.length,
    });
    pendingSelection.current = { start: next.start, end: next.end };
    onChange(next.value);
    return true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!disabled) onSubmitShortcut?.();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === "'") {
      event.preventDefault();
      if (!disabled) onScratchpadShortcut?.();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
      if (disabled) return;
      if (event.shiftKey) {
        if (handleRedo()) event.preventDefault();
      } else if (handleUndo()) {
        event.preventDefault();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'y') {
      if (!disabled && handleRedo()) event.preventDefault();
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
    // PEP 8: 4 spaces for Python, hard tab for Go, 2 spaces for JS/SQL
    const indentUnit = runtime === 'go' ? '\t' : runtime === 'python' ? '    ' : '  ';

    if (event.key === 'Tab' && tabIndents) {
      event.preventDefault();
      if (disabled) return;

      if (!event.shiftKey && start === end) {
        const nextValue = `${value.slice(0, start)}${indentUnit}${value.slice(end)}`;
        applyEdit(nextValue, start + indentUnit.length, start + indentUnit.length);
        return;
      }

      const blockStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIndex = value.indexOf('\n', end);
      const blockEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
      const selectedBlock = value.slice(blockStart, blockEnd);
      const lines = selectedBlock.split('\n');

      if (!event.shiftKey) {
        const indented = lines.map((line) => `${indentUnit}${line}`).join('\n');
        const nextValue = `${value.slice(0, blockStart)}${indented}${value.slice(blockEnd)}`;
        applyEdit(nextValue, start + indentUnit.length, end + lines.length * indentUnit.length);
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
      const opensBlock =
        trimmed.endsWith('{') ||
        trimmed.endsWith('(') ||
        (runtime === 'python' && trimmed.endsWith(':'));
      const extraIndent = opensBlock ? indentUnit : '';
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
    <div className={styles.editorShell} data-filename={filename} data-runtime={runtime}>
      <div className={styles.editorToolbar}>
        <div className={styles.editorFileMeta}>
          <label className={styles.editorFilename} htmlFor={id}>
            {label}
          </label>
          {exerciseId && <span className={styles.editorMetaPill}>{exerciseId}</span>}
          <span className={styles.editorMetaPill}>{runtime.toUpperCase()}</span>
          <span className={styles.editorMetaPill}>
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
          <span className={styles.editorMetaPill}>
            Ln {cursor.line}, Col {cursor.col}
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
              onClick={() => {
                pushUndo({
                  value,
                  start: textareaRef.current?.selectionStart ?? 0,
                  end: textareaRef.current?.selectionEnd ?? 0,
                });
                onReset();
              }}
            >
              Reset starter
            </button>
          )}
        </div>
      </div>

      <div className={styles.editorBody}>
        <div className={styles.lineGutter} ref={gutterRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, index) => {
            const lineNum = index + 1;
            const isCurrentLine = lineNum === cursor.line;
            return (
              <span
                key={index}
                className={`${styles.lineNumber}${isCurrentLine ? ` ${styles.lineNumberActive}` : ''}`}
              >
                {lineNum}
              </span>
            );
          })}
        </div>

        <div className={styles.codeStage}>
          <pre ref={preRef} className={styles.highlightLayer} aria-hidden="true">
            <code>
              <HighlightedCode code={`${value}${highlightedSuffix}`} runtime={runtime} />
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
            onChange={(event) => {
              pushUndo({
                value,
                start: event.target.selectionStart ?? value.length,
                end: event.target.selectionEnd ?? value.length,
              });
              onChange(event.target.value);
              setCursor(
                computeCursorPosition(event.target.value, event.target.selectionStart ?? 0),
              );
            }}
            onClick={updateCursorFromTextarea}
            onKeyUp={updateCursorFromTextarea}
            onSelect={updateCursorFromTextarea}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>
    </div>
  );
}

export const GoCodeEditor = CodeWorkspaceEditor;
