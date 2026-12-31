import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';
import { CONTENT_BLOCK_RENDERER_REGISTRY } from '../../features/content-renderer/components/block-renderer.tsx';
import { BlockRenderer } from '../../features/content-renderer/index.ts';
import {
  CONTENT_BLOCK_TYPES_V1,
  isContentBlock,
  parseContentDocumentV1,
} from '../../features/content-renderer/types.ts';
import { structuredBlockDocument } from '../fixtures/structured-block-document.ts';

test('the renderer registry and canonical fixture cover every supported V1 block type', () => {
  const supportedTypes = [...CONTENT_BLOCK_TYPES_V1].sort();
  const registryTypes = Object.keys(CONTENT_BLOCK_RENDERER_REGISTRY).sort();
  const fixtureTypes = [
    ...new Set(structuredBlockDocument.blocks.map((block) => block.type)),
  ].sort();

  assert.deepEqual(registryTypes, supportedTypes);
  assert.deepEqual(fixtureTypes, supportedTypes);
});

test('the runtime parser accepts canonical external data and rejects invalid document envelopes', () => {
  assert.ok(parseContentDocumentV1(structuredBlockDocument));
  assert.equal(parseContentDocumentV1({ ...structuredBlockDocument, schema_version: 2 }), null);
  assert.equal(parseContentDocumentV1({ ...structuredBlockDocument, unsupported: true }), null);
});

test('the explicit registry renders structured blocks as semantic React elements', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document: structuredBlockDocument, mode: 'preview' }),
  );

  assert.match(html, /<p><span>Structured <\/span><strong><span>content<\/span><\/strong>/);
  assert.match(html, /<em><span>formatting<\/span><\/em>/);
  assert.match(html, /<code><span>safe\(\)<\/span><\/code>/);
  assert.match(
    html,
    /<a href="https:\/\/example\.com\/guide" rel="noopener noreferrer" target="_blank">/,
  );
  assert.match(html, /<ul><li><span>First item<\/span><\/li><\/ul>/);
  assert.match(html, /<ol><li><span>Second item<\/span><\/li><\/ol>/);
  assert.match(html, /<h2 id="overview">Overview<\/h2>/);
  assert.match(html, /<code data-language="go">fmt\.<span class="code-tok-func">Println<\/span>/);
  assert.match(html, /content-code-copy/);
  assert.match(html, /Run in Scratchpad/);
  assert.match(html, /content-callout-warning/);
  assert.match(html, /<img alt="A system diagram"/);
  assert.match(html, /<th scope="col">Layer<\/th>/);
  assert.match(html, /content-divider/);
  assert.match(html, /Architecture guide/);
  assert.match(html, /<figure class="content-diagram">/);
  assert.match(html, /<svg[^>]*role="img"[^>]*aria-label="Control plane topology diagram"/);
  assert.match(html, /Control Plane/);
  assert.match(html, /<figcaption>Inline architecture SVG<\/figcaption>/);
});

test('diagram block validates strict SVG allowlist and rejects unsafe tags, handlers, styles, and external hrefs', () => {
  const deeplyNestedSvg = `<svg viewBox="0 0 10 10">${'<g>'.repeat(33)}<rect width="1" height="1"/>${'</g>'.repeat(33)}</svg>`;
  const unsafePayloads = [
    '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>',
    '<svg viewBox="0 0 10 10"><foreignObject><body>bad</body></foreignObject></svg>',
    '<svg viewBox="0 0 10 10"><a href="https://evil.test"><rect width="10" height="10"/></a></svg>',
    '<svg viewBox="0 0 10 10"><image href="https://evil.test/x.png"/></svg>',
    '<svg viewBox="0 0 10 10" onload="alert(1)"><rect width="10" height="10"/></svg>',
    '<svg viewBox="0 0 10 10"><rect style="fill:url(javascript:alert(1))" width="10" height="10"/></svg>',
    '<svg viewBox="0 0 10 10"><rect href="https://evil.test/x" width="10" height="10"/></svg>',
    '<svg viewBox="0 0 10 10"><rect fill="url(https://evil.test/sprite.svg#x)" width="10" height="10"/></svg>',
    '<svg viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="10" marker-end="url(//evil.test/m#a)"/></svg>',
    deeplyNestedSvg,
    '<div><svg viewBox="0 0 10 10"></svg></div>',
  ];

  for (const [index, svg] of unsafePayloads.entries()) {
    assert.equal(
      isContentBlock({
        id: `unsafe-diagram-${index}`,
        type: 'diagram',
        version: 1,
        props: { format: 'svg', svg, alt: 'Unsafe diagram' },
      }),
      false,
      `Expected unsafe SVG payload #${index} to be rejected`,
    );
  }

  assert.equal(
    isContentBlock({
      id: 'safe-diagram',
      type: 'diagram',
      version: 1,
      props: {
        format: 'svg',
        svg: '<svg viewBox="0 0 120 40"><defs><linearGradient id="g"><stop offset="0%" stop-color="#087f70"/></linearGradient></defs><rect x="2" y="2" width="116" height="36" fill="url(#g)"/><text x="60" y="24" text-anchor="middle">Safe</text></svg>',
        alt: 'Safe gradient diagram',
        caption: 'Allowed defs and gradient',
      },
    }),
    true,
  );
});

test('text is escaped when rendering a valid rich-text block', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, {
      document: {
        schema_version: 1,
        title: 'Unsafe values',
        description: 'Renderer escaping behavior.',
        blocks: [
          {
            id: 'escaped-rich-text',
            type: 'rich_text',
            version: 1,
            props: {
              nodes: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', text: '<script>alert(1)</script>' }],
                },
              ],
            },
          },
        ],
      },
    }),
  );

  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test('unsafe link, image, and related-content URLs are rejected by the V1 renderer', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, {
      document: {
        schema_version: 1,
        title: 'Unsafe URLs',
        description: 'Executable schemes and credential URLs are not persisted V1.',
        blocks: [
          {
            id: 'unsafe-rich-text',
            type: 'rich_text',
            version: 1,
            props: {
              nodes: [
                {
                  type: 'paragraph',
                  children: [
                    {
                      type: 'link',
                      href: 'javascript:alert(1)',
                      children: [{ type: 'text', text: 'unsafe link' }],
                    },
                  ],
                },
              ],
            },
          },
          {
            id: 'unsafe-image',
            type: 'image',
            version: 1,
            props: { src: 'data:text/html,unsafe', alt: 'bad' },
          },
          {
            id: 'unsafe-related',
            type: 'related_content',
            version: 1,
            props: {
              items: [{ title: 'Unsafe', href: 'https://user:secret@example.com/' }],
            },
          },
        ],
      },
      mode: 'preview',
    }),
  );

  assert.match(html, /Unsupported content block: <code>rich_text<\/code>/);
  assert.match(html, /Unsupported content block: <code>image<\/code>/);
  assert.match(html, /Unsupported content block: <code>related_content<\/code>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /src="data:/);
  assert.doesNotMatch(html, /user:secret/);
});

test('unknown or malformed blocks stay visible with preview diagnostics or safe public fallback', () => {
  const document = {
    schema_version: 1,
    title: 'Unsupported blocks',
    description: 'Future and malformed blocks have safe fallbacks.',
    blocks: [
      {
        id: 'future',
        type: 'future_block',
        version: 1,
        props: { payload: '<script>bad</script>' },
      },
      { id: 'bad-code', type: 'code', version: 1, props: {} },
      { id: 'future-version', type: 'divider', version: 2, props: {} },
      { id: 'extra-prop', type: 'divider', version: 1, props: { visible: true } },
    ],
  };
  const previewHtml = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document, mode: 'preview' }),
  );
  const publicHtml = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document, mode: 'public' }),
  );

  assert.match(previewHtml, /Unsupported content block: <code>future_block<\/code>/);
  assert.match(previewHtml, /Unsupported content block: <code>code<\/code>/);
  assert.match(previewHtml, /Unsupported content block: <code>divider<\/code>/);
  assert.match(publicHtml, /This part of the content is not available/);
  assert.doesNotMatch(previewHtml, /<script>/);
  assert.doesNotMatch(publicHtml, /future_block/);
});

test('documents with duplicate block ids are rejected before rendering', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, {
      document: {
        schema_version: 1,
        title: 'Duplicate ids',
        description: 'Block ids are unique in V1 documents.',
        blocks: [
          { id: 'same-id', type: 'divider', version: 1, props: {} },
          { id: 'same-id', type: 'divider', version: 1, props: {} },
        ],
      },
    }),
  );

  assert.match(html, /This content document is not available in this version/);
  assert.doesNotMatch(html, /content-divider/);
});

test('the heading block id stays separate from its optional rendered anchor', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document: structuredBlockDocument }),
  );

  assert.match(html, /<h2 id="overview">Overview<\/h2>/);
  assert.doesNotMatch(html, /<h2 id="heading-overview">/);
});

test('accepts lowercase Unicode anchors and rejects uppercase anchors', () => {
  const unicodeAnchorDocument = structuredClone(structuredBlockDocument);
  const heading = unicodeAnchorDocument.blocks.find((block) => block.type === 'heading');
  assert.ok(heading);
  heading.props['anchor'] = 'uu-điem';
  assert.ok(isContentBlock(heading));

  heading.props['anchor'] = 'Uu-điem';
  assert.equal(isContentBlock(heading), false);
});

test('table row shape is validated before dispatch to the renderer', () => {
  const document = structuredClone(structuredBlockDocument);
  const table = document.blocks.find((block) => block.type === 'table');
  assert.ok(table);
  table.props['rows'] = [['one cell']];

  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document, mode: 'preview' }),
  );
  assert.match(html, /Unsupported content block: <code>table<\/code>/);
  assert.doesNotMatch(html, /<table/);
});

test('document and code byte limits are enforced before rendering content', () => {
  const oversizedDocument = {
    schema_version: 1,
    title: 'Oversized',
    description: 'Document byte limit.',
    blocks: [
      {
        id: 'body',
        type: 'rich_text',
        version: 1,
        props: {
          nodes: [{ type: 'paragraph', children: [{ type: 'text', text: 'x'.repeat(1_048_500) }] }],
        },
      },
    ],
  };
  const documentHtml = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document: oversizedDocument }),
  );

  const oversizedCode = {
    schema_version: 1,
    title: 'Oversized code',
    description: 'Code byte limit.',
    blocks: [
      {
        id: 'code',
        type: 'code',
        version: 1,
        props: { language: 'text', code: '€'.repeat(33_334) },
      },
    ],
  };
  const codeHtml = renderToStaticMarkup(
    React.createElement(BlockRenderer, { document: oversizedCode, mode: 'preview' }),
  );

  assert.match(documentHtml, /This content document is not available in this version/);
  assert.match(codeHtml, /Unsupported content block: <code>code<\/code>/);
  assert.doesNotMatch(codeHtml, /€{20}/);
});
