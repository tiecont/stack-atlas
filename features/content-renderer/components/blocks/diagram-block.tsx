import { createElement, type CSSProperties, type ReactNode } from 'react';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import {
  hasUnsafeSvgUrlReference,
  isSafeDiagramSvg,
  MAX_SVG_DEPTH,
  SAFE_SVG_TAGS,
  type DiagramContentBlock as DiagramContentBlockType,
} from '../../types';

type Node = DefaultTreeAdapterMap['childNode'];
type Element = DefaultTreeAdapterMap['element'];

const SVG_TAG_CASE_MAP: Record<string, string> = {
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  clippath: 'clipPath',
};

const SVG_ATTR_CASE_MAP: Record<string, string> = {
  class: 'className',
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  'fill-rule': 'fillRule',
  'fill-opacity': 'fillOpacity',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-opacity': 'strokeOpacity',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-family': 'fontFamily',
  'font-style': 'fontStyle',
  'letter-spacing': 'letterSpacing',
  'text-anchor': 'textAnchor',
  'dominant-baseline': 'dominantBaseline',
  'alignment-baseline': 'alignmentBaseline',
  'marker-start': 'markerStart',
  'marker-mid': 'markerMid',
  'marker-end': 'markerEnd',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  markerunits: 'markerUnits',
  refx: 'refX',
  refy: 'refY',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'clip-path': 'clipPath',
  'clip-rule': 'clipRule',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  patternunits: 'patternUnits',
  patterntransform: 'patternTransform',
  patterncontentunits: 'patternContentUnits',
  spreadmethod: 'spreadMethod',
  'xlink:href': 'href',
};

const SAFE_SVG_ATTRIBUTES = new Set([
  'id',
  'class',
  'role',
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'dx',
  'dy',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'stroke-opacity',
  'opacity',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerwidth',
  'markerheight',
  'markerunits',
  'refx',
  'refy',
  'orient',
  'offset',
  'stop-color',
  'stop-opacity',
  'transform',
  'clip-path',
  'clip-rule',
  'gradientunits',
  'gradienttransform',
  'patternunits',
  'patterntransform',
  'patterncontentunits',
  'preserveaspectratio',
  'spreadmethod',
  'fx',
  'fy',
  'fr',
  'href',
  'xlink:href',
  'xmlns',
]);

const SAFE_STYLE_PROPERTIES = new Set([
  'color',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'stop-color',
  'stop-opacity',
]);

const UNSAFE_STYLE_PATTERN = /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:/i;

function parseSafeSvgStyle(raw: string): CSSProperties | undefined {
  if (UNSAFE_STYLE_PATTERN.test(raw)) return undefined;
  const style: CSSProperties = {};
  for (const declaration of raw.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (!SAFE_STYLE_PROPERTIES.has(property) || !value || /[<>]/.test(value)) continue;
    const reactProp = SVG_ATTR_CASE_MAP[property] ?? property;
    Reflect.set(style, reactProp, value);
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

function isElement(node: Node): node is Element {
  return 'tagName' in node;
}

function renderSvgNode(
  node: Node,
  key: number,
  alt: string,
  isRoot: boolean,
  depth = 1,
): ReactNode {
  if (depth > MAX_SVG_DEPTH) return null;
  if ('value' in node && typeof node.value === 'string') {
    return node.value;
  }
  if (!isElement(node)) return null;

  const lowerTag = node.tagName.toLowerCase();
  if (!SAFE_SVG_TAGS.has(lowerTag)) return null;

  const props: Record<string, unknown> = { key };
  for (const attr of node.attrs) {
    const lowerName = attr.name.toLowerCase();
    const rawValue = attr.value;
    if (lowerName.startsWith('on')) continue;

    if (lowerName === 'style') {
      const style = parseSafeSvgStyle(rawValue);
      if (style) props['style'] = style;
      continue;
    }

    if (lowerName === 'href' || lowerName === 'xlink:href') {
      const trimmed = rawValue.trim();
      if (trimmed.startsWith('#') && !/[\u0000-\u0020<>]/.test(trimmed)) {
        props['href'] = trimmed;
      }
      continue;
    }

    if (hasUnsafeSvgUrlReference(rawValue)) continue;

    if (lowerName.startsWith('aria-') || lowerName.startsWith('data-')) {
      props[lowerName] = rawValue;
      continue;
    }

    if (SAFE_SVG_ATTRIBUTES.has(lowerName)) {
      if (/javascript:|vbscript:|data:text\/html/i.test(rawValue)) continue;
      props[SVG_ATTR_CASE_MAP[lowerName] ?? lowerName] = rawValue;
    }
  }

  if (isRoot && lowerTag === 'svg') {
    props['role'] = 'img';
    props['aria-label'] = alt;
  }

  const children =
    'childNodes' in node
      ? node.childNodes.map((child, index) => renderSvgNode(child, index, alt, false, depth + 1))
      : [];
  const reactTag = SVG_TAG_CASE_MAP[lowerTag] ?? lowerTag;
  return createElement(reactTag, props, ...children);
}

export function DiagramBlock({ block }: { block: DiagramContentBlockType }) {
  if (block.format !== 'svg' || !isSafeDiagramSvg(block.svg)) {
    return (
      <aside className="content-unsupported" role="status">
        This diagram could not be displayed safely.
      </aside>
    );
  }

  const fragment = parseFragment(block.svg);
  const rootSvg = fragment.childNodes.find(
    (node): node is Element => isElement(node) && node.tagName.toLowerCase() === 'svg',
  );
  if (!rootSvg) {
    return (
      <aside className="content-unsupported" role="status">
        This diagram could not be displayed safely.
      </aside>
    );
  }

  return (
    <figure className="content-diagram">
      <div className="content-diagram-canvas">{renderSvgNode(rootSvg, 0, block.alt, true)}</div>
      {block.caption ? <figcaption>{block.caption}</figcaption> : null}
    </figure>
  );
}
