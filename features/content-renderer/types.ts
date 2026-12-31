import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { isSafeHref, isSafeImageSrc } from './safe-url';

export type InlineContentNode =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: InlineContentNode[] }
  | { type: 'italic'; children: InlineContentNode[] }
  | { type: 'inline_code'; children: InlineContentNode[] }
  | { type: 'link'; href: string; children: InlineContentNode[] };

export type RichTextNode =
  | { type: 'paragraph'; children: InlineContentNode[] }
  | { type: 'bullet_list'; items: InlineContentNode[][] }
  | { type: 'ordered_list'; items: InlineContentNode[][] };

export type RichTextContentBlock = { nodes: RichTextNode[] };
export type HeadingContentBlock = {
  level: 2 | 3 | 4;
  text: string;
  anchor?: string;
};
export type CodeContentBlock = {
  language: string;
  code: string;
  runnable?: boolean;
  runtime?: string;
  exerciseId?: string;
};
export type CalloutContentBlock = {
  tone: 'info' | 'warning';
  text: string;
  title?: string;
};
export type ImageContentBlock = {
  src: string;
  alt: string;
  caption?: string;
};
export type TableContentBlock = {
  headers: string[];
  rows: string[][];
  caption?: string;
};
export type DividerContentBlock = Record<string, never>;
export type RelatedContentItem = {
  title: string;
  href: string;
  description?: string;
};
export type RelatedContentBlock = { items: RelatedContentItem[] };
export type DiagramContentBlock = {
  format: 'svg';
  svg: string;
  alt: string;
  caption?: string;
};

export type ContentBlockEnvelope<TType extends string, TProps> = {
  id: string;
  type: TType;
  version: 1;
  props: TProps;
};

export const CONTENT_BLOCK_TYPES_V1 = Object.freeze([
  'rich_text',
  'heading',
  'code',
  'callout',
  'image',
  'table',
  'divider',
  'related_content',
  'diagram',
] as const);

export type ContentBlockTypeV1 = (typeof CONTENT_BLOCK_TYPES_V1)[number];

type ContentBlockPropsV1 = {
  rich_text: RichTextContentBlock;
  heading: HeadingContentBlock;
  code: CodeContentBlock;
  callout: CalloutContentBlock;
  image: ImageContentBlock;
  table: TableContentBlock;
  divider: DividerContentBlock;
  related_content: RelatedContentBlock;
  diagram: DiagramContentBlock;
};

export type ContentBlock = {
  [TType in ContentBlockTypeV1]: ContentBlockEnvelope<TType, ContentBlockPropsV1[TType]>;
}[ContentBlockTypeV1];

/** Persisted V1 envelope for untrusted runtime data; block payloads are checked individually. */
export interface ContentDocumentV1 {
  schema_version: 1;
  title: string;
  description: string;
  blocks: readonly unknown[];
}

export type RendererMode = 'public' | 'preview';

/** Independently maintained Web mirror of the API-owned persisted V1 limits. */
export const CONTENT_DOCUMENT_LIMITS_V1 = Object.freeze({
  maxDocumentBytes: 1_048_576,
  maxBlocks: 500,
  maxBlockIdLength: 128,
  maxRichTextDepth: 16,
  maxCodeBytes: 100_000,
  maxDiagramBytes: 262_144,
  maxTableColumns: 20,
  maxTableRows: 100,
  maxRelatedItems: 20,
  maxUrlLength: 2048,
});

export const SAFE_SVG_TAGS: ReadonlySet<string> = new Set([
  'svg',
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'pattern',
  'title',
  'desc',
]);

export const MAX_SVG_DEPTH = 32;

const UNSAFE_SVG_STYLE_PATTERN =
  /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:/i;
const UNSAFE_SVG_VALUE_PATTERN = /javascript:|vbscript:|data:text\/html/i;
const SVG_URL_FUNCTION_PATTERN = /url\s*\(([^)]*)\)/gi;
const svgUtf8Encoder = new TextEncoder();

export function hasUnsafeSvgUrlReference(value: string): boolean {
  SVG_URL_FUNCTION_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SVG_URL_FUNCTION_PATTERN.exec(value)) !== null) {
    const rawTarget = (match[1] ?? '')
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .trim();
    if (!rawTarget.startsWith('#') || rawTarget.length < 2 || /[\u0000-\u0020<>]/.test(rawTarget)) {
      return true;
    }
  }
  return false;
}

export function isSafeDiagramSvg(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const byteLength = svgUtf8Encoder.encode(value).byteLength;
  if (byteLength < 1 || byteLength > CONTENT_DOCUMENT_LIMITS_V1.maxDiagramBytes) {
    return false;
  }

  let fragment: DefaultTreeAdapterMap['documentFragment'];
  try {
    fragment = parseFragment(value);
  } catch {
    return false;
  }

  const rootElements: DefaultTreeAdapterMap['element'][] = [];
  for (const child of fragment.childNodes) {
    if ('tagName' in child) {
      rootElements.push(child);
    } else if ('value' in child && typeof child.value === 'string') {
      if (child.value.trim().length > 0) return false;
    } else if (child.nodeName !== '#comment') {
      return false;
    }
  }

  if (rootElements.length !== 1 || rootElements[0]?.tagName.toLowerCase() !== 'svg') {
    return false;
  }

  const stack: Array<{ element: DefaultTreeAdapterMap['element']; depth: number }> = [
    { element: rootElements[0], depth: 1 },
  ];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    const { element, depth } = current;
    if (depth > MAX_SVG_DEPTH) return false;
    const tagName = element.tagName.toLowerCase();
    if (!SAFE_SVG_TAGS.has(tagName)) return false;

    for (const attr of element.attrs) {
      const name = attr.name.toLowerCase();
      const attrValue = attr.value;
      if (name.startsWith('on')) return false;
      if (name === 'style' && UNSAFE_SVG_STYLE_PATTERN.test(attrValue)) return false;
      if (name === 'href' || name === 'xlink:href') {
        const ref = attrValue.trim();
        if (!ref.startsWith('#') || /[\u0000-\u0020<>]/.test(ref)) return false;
      }
      if (hasUnsafeSvgUrlReference(attrValue)) return false;
      if (UNSAFE_SVG_VALUE_PATTERN.test(attrValue)) return false;
    }

    for (const child of element.childNodes) {
      if ('tagName' in child) {
        stack.push({ element: child, depth: depth + 1 });
      }
    }
  }

  return true;
}

const BLOCK_ID_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/;
const HEADING_ANCHOR_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

export function isContentDocumentV1(value: unknown): value is ContentDocumentV1 {
  if (
    !isRecord(value) ||
    !hasKeys(value, ['schema_version', 'title', 'description', 'blocks']) ||
    value['schema_version'] !== 1 ||
    !isBoundedText(value['title'], 160) ||
    !isBoundedText(value['description'], 500) ||
    !Array.isArray(value['blocks']) ||
    value['blocks'].length > CONTENT_DOCUMENT_LIMITS_V1.maxBlocks ||
    !isWithinDocumentSize(value)
  ) {
    return false;
  }

  const blockIds = new Set<string>();
  return value['blocks'].every((block) => {
    if (
      !isRecord(block) ||
      !isBoundedText(block['id'], CONTENT_DOCUMENT_LIMITS_V1.maxBlockIdLength) ||
      !BLOCK_ID_PATTERN.test(block['id']) ||
      blockIds.has(block['id'])
    ) {
      return false;
    }
    blockIds.add(block['id']);
    return true;
  });
}

/** Parse an external value into the V1 document envelope or reject it. */
export function parseContentDocumentV1(value: unknown): ContentDocumentV1 | null {
  return isContentDocumentV1(value) ? value : null;
}

function isWithinDocumentSize(value: Record<string, unknown>): boolean {
  try {
    const serialized = JSON.stringify(value);
    return (
      serialized !== undefined &&
      new TextEncoder().encode(serialized).byteLength <= CONTENT_DOCUMENT_LIMITS_V1.maxDocumentBytes
    );
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

function isBoundedText(value: unknown, maximum: number, allowEmpty = false): value is string {
  return (
    typeof value === 'string' && value.length <= maximum && (allowEmpty || value.trim().length > 0)
  );
}

function hasKeys(
  value: Record<string, unknown>,
  required: string[],
  optional: string[] = [],
): boolean {
  const allowed = new Set([...required, ...optional]);
  return (
    Object.keys(value).every((key) => allowed.has(key)) &&
    required.every((key) => Object.hasOwn(value, key))
  );
}

function isInlineNode(value: unknown, depth = 0): value is InlineContentNode {
  if (!isRecord(value) || depth > CONTENT_DOCUMENT_LIMITS_V1.maxRichTextDepth) {
    return false;
  }
  if (value['type'] === 'text') {
    return hasKeys(value, ['type', 'text']) && isBoundedText(value['text'], 10_000, true);
  }
  if (value['type'] === 'link') {
    return (
      hasKeys(value, ['type', 'href', 'children']) &&
      isBoundedText(value['href'], CONTENT_DOCUMENT_LIMITS_V1.maxUrlLength) &&
      isSafeHref(value['href']) &&
      isInlineNodes(value['children'], depth + 1)
    );
  }
  if (!['bold', 'italic', 'inline_code'].includes(String(value['type']))) {
    return false;
  }
  return hasKeys(value, ['type', 'children']) && isInlineNodes(value['children'], depth + 1);
}

function isInlineNodes(value: unknown, depth: number): value is InlineContentNode[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 500 &&
    value.every((child) => isInlineNode(child, depth))
  );
}

function isRichTextNode(value: unknown): value is RichTextNode {
  if (!isRecord(value)) return false;
  if (value['type'] === 'paragraph') {
    return hasKeys(value, ['type', 'children']) && isInlineNodes(value['children'], 0);
  }
  if (value['type'] === 'bullet_list' || value['type'] === 'ordered_list') {
    return (
      hasKeys(value, ['type', 'items']) &&
      Array.isArray(value['items']) &&
      value['items'].length > 0 &&
      value['items'].length <= 100 &&
      value['items'].every((item) => isInlineNodes(item, 0))
    );
  }
  return false;
}

function isStringArray(value: unknown, maxItems: number, maxLength: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= maxItems &&
    value.every((item) => isBoundedText(item, maxLength))
  );
}

export function isContentBlock(value: unknown): value is ContentBlock {
  if (
    !isRecord(value) ||
    !hasKeys(value, ['id', 'type', 'version', 'props']) ||
    !isBoundedText(value['id'], CONTENT_DOCUMENT_LIMITS_V1.maxBlockIdLength) ||
    !BLOCK_ID_PATTERN.test(value['id']) ||
    value['version'] !== 1 ||
    !isRecord(value['props'])
  ) {
    return false;
  }

  const props = value['props'];
  switch (value['type']) {
    case 'rich_text':
      return (
        hasKeys(props, ['nodes']) &&
        Array.isArray(props['nodes']) &&
        props['nodes'].length > 0 &&
        props['nodes'].length <= 500 &&
        props['nodes'].every(isRichTextNode)
      );
    case 'heading':
      return (
        hasKeys(props, ['level', 'text'], ['anchor']) &&
        (props['level'] === 2 || props['level'] === 3 || props['level'] === 4) &&
        isBoundedText(props['text'], 160) &&
        (props['anchor'] === undefined ||
          (isBoundedText(props['anchor'], 120) &&
            props['anchor'] === props['anchor'].toLowerCase() &&
            HEADING_ANCHOR_PATTERN.test(props['anchor'])))
      );
    case 'code':
      return (
        hasKeys(props, ['language', 'code'], ['runnable', 'runtime', 'exerciseId']) &&
        isBoundedText(props['language'], 40) &&
        isBoundedText(props['code'], CONTENT_DOCUMENT_LIMITS_V1.maxCodeBytes, true) &&
        new TextEncoder().encode(props['code']).byteLength <=
          CONTENT_DOCUMENT_LIMITS_V1.maxCodeBytes &&
        (props['runnable'] === undefined || typeof props['runnable'] === 'boolean') &&
        (props['runtime'] === undefined || isBoundedText(props['runtime'], 24)) &&
        (props['exerciseId'] === undefined || isBoundedText(props['exerciseId'], 128))
      );
    case 'callout':
      return (
        hasKeys(props, ['tone', 'text'], ['title']) &&
        (props['tone'] === 'info' || props['tone'] === 'warning') &&
        isBoundedText(props['text'], 10_000) &&
        (props['title'] === undefined || isBoundedText(props['title'], 160))
      );
    case 'image':
      return (
        hasKeys(props, ['src', 'alt'], ['caption']) &&
        isBoundedText(props['src'], CONTENT_DOCUMENT_LIMITS_V1.maxUrlLength) &&
        isSafeImageSrc(props['src']) &&
        isBoundedText(props['alt'], 1000, true) &&
        (props['caption'] === undefined || isBoundedText(props['caption'], 500))
      );
    case 'table': {
      const headers = props['headers'];
      const rows = props['rows'];
      return (
        hasKeys(props, ['headers', 'rows'], ['caption']) &&
        isStringArray(headers, CONTENT_DOCUMENT_LIMITS_V1.maxTableColumns, 500) &&
        Array.isArray(rows) &&
        rows.length > 0 &&
        rows.length <= CONTENT_DOCUMENT_LIMITS_V1.maxTableRows &&
        rows.every(
          (row) =>
            Array.isArray(row) &&
            row.length === headers.length &&
            row.every((cell) => isBoundedText(cell, 2000, true)),
        ) &&
        (props['caption'] === undefined || isBoundedText(props['caption'], 500))
      );
    }
    case 'divider':
      return hasKeys(props, []);
    case 'related_content':
      return (
        hasKeys(props, ['items']) &&
        Array.isArray(props['items']) &&
        props['items'].length > 0 &&
        props['items'].length <= CONTENT_DOCUMENT_LIMITS_V1.maxRelatedItems &&
        props['items'].every(
          (item) =>
            isRecord(item) &&
            hasKeys(item, ['title', 'href'], ['description']) &&
            isBoundedText(item['title'], 160) &&
            isBoundedText(item['href'], CONTENT_DOCUMENT_LIMITS_V1.maxUrlLength) &&
            isSafeHref(item['href']) &&
            (item['description'] === undefined || isBoundedText(item['description'], 500)),
        )
      );
    case 'diagram':
      return (
        hasKeys(props, ['format', 'svg', 'alt'], ['caption']) &&
        props['format'] === 'svg' &&
        isSafeDiagramSvg(props['svg']) &&
        isBoundedText(props['alt'], 300) &&
        (props['caption'] === undefined || isBoundedText(props['caption'], 300))
      );
    default:
      return false;
  }
}
