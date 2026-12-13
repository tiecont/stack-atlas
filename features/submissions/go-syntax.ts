export type GoTokenKind =
  'comment' | 'string' | 'keyword' | 'builtin' | 'type' | 'number' | 'func' | 'plain';

export type GoToken = {
  kind: GoTokenKind;
  value: string;
};

export type ParsedGoTestCase = {
  name: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  duration?: string;
};

const GO_KEYWORDS = new Set([
  'break',
  'case',
  'chan',
  'const',
  'continue',
  'default',
  'defer',
  'else',
  'fallthrough',
  'for',
  'func',
  'go',
  'goto',
  'if',
  'import',
  'interface',
  'map',
  'package',
  'range',
  'return',
  'select',
  'struct',
  'switch',
  'type',
  'var',
]);

const GO_BUILTINS = new Set([
  'append',
  'cap',
  'clear',
  'close',
  'complex',
  'copy',
  'delete',
  'false',
  'imag',
  'iota',
  'len',
  'make',
  'max',
  'min',
  'new',
  'nil',
  'panic',
  'print',
  'println',
  'real',
  'recover',
  'true',
]);

const GO_TYPES = new Set([
  'any',
  'bool',
  'byte',
  'comparable',
  'complex64',
  'complex128',
  'error',
  'float32',
  'float64',
  'int',
  'int8',
  'int16',
  'int32',
  'int64',
  'rune',
  'string',
  'uint',
  'uint8',
  'uint16',
  'uint32',
  'uint64',
  'uintptr',
]);

function pushToken(tokens: GoToken[], kind: GoTokenKind, value: string): void {
  if (!value) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.kind === kind) {
    previous.value += value;
  } else {
    tokens.push({ kind, value });
  }
}

export function tokenizeGoSource(source: string): GoToken[] {
  const tokens: GoToken[] = [];
  const length = source.length;
  let i = 0;

  while (i < length) {
    const ch = source[i]!;
    const next = source[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const sliceEnd = end === -1 ? length : end;
      pushToken(tokens, 'comment', source.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const sliceEnd = end === -1 ? length : end + 2;
      pushToken(tokens, 'comment', source.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // Raw string literal
    if (ch === '`') {
      const end = source.indexOf('`', i + 1);
      const sliceEnd = end === -1 ? length : end + 1;
      pushToken(tokens, 'string', source.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // Double-quoted string or rune literal
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < length) {
        const curr = source[j]!;
        if (curr === '\\') {
          j += 2;
          continue;
        }
        if (curr === ch || curr === '\n') {
          if (curr === ch) j += 1;
          break;
        }
        j += 1;
      }
      pushToken(tokens, 'string', source.slice(i, j));
      i = j;
      continue;
    }

    // Numeric literal
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && next !== undefined && next >= '0' && next <= '9')
    ) {
      let j = i;
      while (j < length && /[0-9a-fA-FxXoObB._+-]/.test(source[j]!)) {
        const current = source[j]!;
        if ((current === '+' || current === '-') && !/[eEpP]/.test(source[j - 1] ?? '')) {
          break;
        }
        j += 1;
      }
      pushToken(tokens, 'number', source.slice(i, j));
      i = j;
      continue;
    }

    // Identifier or keyword
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < length && /[a-zA-Z0-9_]/.test(source[j]!)) {
        j += 1;
      }
      const word = source.slice(i, j);
      if (GO_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (GO_BUILTINS.has(word)) {
        pushToken(tokens, 'builtin', word);
      } else if (GO_TYPES.has(word)) {
        pushToken(tokens, 'type', word);
      } else {
        // Check if followed by '(' (or '[...](', generic call)
        let k = j;
        while (k < length && source[k] === ' ') k += 1;
        if (source[k] === '(') {
          pushToken(tokens, 'func', word);
        } else {
          pushToken(tokens, 'plain', word);
        }
      }
      i = j;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}

const TEST_LINE_PATTERN = /^\s*---\s+(PASS|FAIL|SKIP):\s+(\S+)\s+\(([^)]+)\)/;

export function parseGoTestOutput(stdout: string): ParsedGoTestCase[] {
  if (!stdout.trim()) return [];
  const results: ParsedGoTestCase[] = [];

  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Support `go test -json` lines when present
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as {
          Action?: unknown;
          Test?: unknown;
          Elapsed?: unknown;
        };
        if (
          typeof parsed.Test === 'string' &&
          parsed.Test.length > 0 &&
          (parsed.Action === 'pass' || parsed.Action === 'fail' || parsed.Action === 'skip')
        ) {
          const status =
            parsed.Action === 'pass' ? 'PASS' : parsed.Action === 'fail' ? 'FAIL' : 'SKIP';
          const duration =
            typeof parsed.Elapsed === 'number' ? `${parsed.Elapsed.toFixed(2)}s` : undefined;
          results.push({ name: parsed.Test, status, duration });
          continue;
        }
      } catch {
        // Not valid JSON; fall through to text line parser.
      }
    }

    const match = TEST_LINE_PATTERN.exec(line);
    if (match) {
      results.push({
        status: match[1] as 'PASS' | 'FAIL' | 'SKIP',
        name: match[2]!,
        duration: match[3],
      });
    }
  }

  return results;
}
