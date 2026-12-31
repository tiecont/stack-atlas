import {
  resolveRunnableRuntime,
  tokenizeSource,
  type CodeTokenKind,
} from '@/features/submissions/code-syntax';
import type { CodeContentBlock as CodeContentBlockType } from '../../types';
import { CopyCodeButton } from './copy-code-button';
import { InlineScratchpad } from './inline-scratchpad';

const TOKEN_CLASS_MAP: Record<CodeTokenKind, string | undefined> = {
  comment: 'code-tok-comment',
  string: 'code-tok-string',
  keyword: 'code-tok-keyword',
  builtin: 'code-tok-builtin',
  type: 'code-tok-type',
  number: 'code-tok-number',
  func: 'code-tok-func',
  plain: undefined,
};

export function CodeBlock({ block }: { block: CodeContentBlockType }) {
  const tokens = tokenizeSource(block.code, block.language);
  const runnableRuntime =
    block.runnable === false ? null : resolveRunnableRuntime(block.runtime ?? block.language);

  return (
    <div className="content-code-block">
      <div className="content-code-bar">
        <span className="content-code-lang">{block.language}</span>
        <div className="content-code-actions">
          <CopyCodeButton code={block.code} />
        </div>
      </div>
      <pre className="content-code">
        <code data-language={block.language}>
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
        </code>
      </pre>
      {runnableRuntime && (
        <div className="content-code-bar">
          <span className="content-code-lang">Sandbox Scratchpad ({runnableRuntime})</span>
          <InlineScratchpad
            runtime={runnableRuntime}
            initialCode={block.code}
            exerciseId={block.exerciseId}
          />
        </div>
      )}
    </div>
  );
}
