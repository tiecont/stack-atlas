import type { CodeContentBlock as CodeContentBlockType } from '../../types';
import { CopyCodeButton } from './copy-code-button';

export function CodeBlock({ block }: { block: CodeContentBlockType }) {
  return (
    <div className="content-code-block">
      <div className="content-code-bar">
        <span className="content-code-lang">{block.language}</span>
        <CopyCodeButton code={block.code} />
      </div>
      <pre className="content-code">
        <code data-language={block.language}>{block.code}</code>
      </pre>
    </div>
  );
}
