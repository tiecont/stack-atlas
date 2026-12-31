import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';

process.env.NEXT_PUBLIC_BASE_PATH = '/preview';
const { BlockRenderer } = await import('../../features/content-renderer/index.ts');
const { sitePath } = await import('../../lib/site-path.ts');

test('prefixes raw image URLs with basePath without double-prefixing Next Link hrefs', () => {
  const html = renderToStaticMarkup(
    React.createElement(BlockRenderer, {
      document: {
        schema_version: 1,
        title: 'Base path',
        description: 'Local V1 URLs follow Next.js basePath without doubling.',
        blocks: [
          {
            id: 'links',
            type: 'rich_text',
            version: 1,
            props: {
              nodes: [
                {
                  type: 'paragraph',
                  children: [
                    {
                      type: 'link',
                      href: '/articles/golang/guide/',
                      children: [{ type: 'text', text: 'Internal article' }],
                    },
                    { type: 'text', text: ' and ' },
                    {
                      type: 'link',
                      href: 'https://example.com/guide',
                      children: [{ type: 'text', text: 'external guide' }],
                    },
                  ],
                },
              ],
            },
          },
          {
            id: 'diagram',
            type: 'image',
            version: 1,
            props: { src: '/images/diagram.svg', alt: 'Diagram' },
          },
        ],
      },
    }),
  );

  // Next <Link> receives clean app-relative paths so Next router applies basePath once (never /preview/preview/).
  assert.match(html, /href="\/articles\/golang\/guide\/?"/);
  assert.doesNotMatch(html, /\/preview\/preview\//);
  assert.match(html, /href="https:\/\/example\.com\/guide"/);
  // Raw <img> tags do not go through Next <Link>, so they use sitePath().
  assert.match(html, /src="\/preview\/images\/diagram\.svg"/);
  assert.equal(sitePath('/api/search?q=go'), '/preview/api/search?q=go');
  assert.equal(sitePath('/preview/api/search?q=go'), '/preview/api/search?q=go');
});
