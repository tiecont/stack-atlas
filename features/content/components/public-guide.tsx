import type { ReactNode } from 'react';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { LabVerifyWidget } from '@/features/content/components/lab-verify-widget';
import { tokenizeSource } from '@/features/submissions/code-syntax';
import { sitePath } from '@/lib/site-path';

type PublicGuideProps = {
  kind: 'labs' | 'examples';
  id: string;
  title: string;
  guide: string;
  publicFiles: readonly string[];
};

type MarkdownBlock =
  | { kind: 'heading'; level: 2 | 3 | 4; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'table'; headers: string[]; rows: string[][] };

function parseMarkdownGuide(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_+-]*)/);
    if (fenceMatch) {
      const language = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1]!.length;
      const level = (rawLevel <= 2 ? 2 : rawLevel === 3 ? 3 : 4) as 2 | 3 | 4;
      blocks.push({ kind: 'heading', level, text: headingMatch[2]!.trim() });
      i += 1;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|/.test((lines[i + 1] ?? '').trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((cell) => cell.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(parseRow(lines[i]!));
        i += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? '').trim();
        const match = ordered ? cur.match(/^\d+\.\s+(.+)$/) : cur.match(/^[-*+]\s+(.+)$/);
        if (!match) break;
        items.push(match[1]!.trim());
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = (lines[i] ?? '').trim();
      if (
        !next ||
        next.startsWith('```') ||
        /^#{1,4}\s+/.test(next) ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        next.startsWith('|')
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0]!;
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={`c-${keyIdx}`}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${keyIdx}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(token);
    }
    keyIdx += 1;
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function PublicGuide({ kind, id, title, guide, publicFiles }: PublicGuideProps) {
  const label = kind === 'labs' ? 'Hands-on lab' : 'Example project';
  const blocks = parseMarkdownGuide(guide);

  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs
          items={[
            {
              label: kind === 'labs' ? 'Labs' : 'Examples',
              href: kind === 'labs' ? '/labs/' : '/examples/',
            },
            { label: title },
          ]}
        />
        <header className="page-intro">
          <span className="eyebrow">{label}</span>
          <h1>{title}</h1>
          <p>Learning content and project files for this guide.</p>
        </header>
        <article className="guide-source article-body">
          {blocks.map((block, idx) => {
            if (block.kind === 'heading') {
              if (block.level === 2) return <h2 key={idx}>{renderInlineMarkdown(block.text)}</h2>;
              if (block.level === 3) return <h3 key={idx}>{renderInlineMarkdown(block.text)}</h3>;
              return <h4 key={idx}>{renderInlineMarkdown(block.text)}</h4>;
            }
            if (block.kind === 'paragraph') {
              return <p key={idx}>{renderInlineMarkdown(block.text)}</p>;
            }
            if (block.kind === 'list') {
              const ListTag = block.ordered ? 'ol' : 'ul';
              return (
                <ListTag key={idx}>
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>{renderInlineMarkdown(item)}</li>
                  ))}
                </ListTag>
              );
            }
            if (block.kind === 'table') {
              return (
                <div className="content-table-wrap" key={idx}>
                  <table>
                    <thead>
                      <tr>
                        {block.headers.map((header, hIdx) => (
                          <th key={hIdx} scope="col">
                            {renderInlineMarkdown(header)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx}>{renderInlineMarkdown(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            const tokens = tokenizeSource(block.code, block.language);
            return (
              <div className="content-code-block" key={idx}>
                <div className="content-code-header">
                  <span>{block.language}</span>
                </div>
                <pre>
                  <code>
                    {tokens.map((tok, tIdx) =>
                      tok.kind === 'plain' ? (
                        tok.value
                      ) : (
                        <span key={tIdx} className={`code-tok-${tok.kind}`}>
                          {tok.value}
                        </span>
                      ),
                    )}
                  </code>
                </pre>
              </div>
            );
          })}
        </article>
        {kind === 'labs' && <LabVerifyWidget labId={id} />}
        {publicFiles.length > 0 && (
          <section className="guide-files" aria-labelledby="guide-files-title">
            <h2 id="guide-files-title">Downloadable files</h2>
            <ul>
              {publicFiles.map((file) => (
                <li key={file}>
                  <a href={sitePath(`/${kind}/${id}/files/${file}`)}>{file}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
