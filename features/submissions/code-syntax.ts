import type { SubmissionRuntime } from '@/lib/api/client';

export type CodeTokenKind =
  'comment' | 'string' | 'keyword' | 'builtin' | 'type' | 'number' | 'func' | 'plain';

export type CodeToken = {
  kind: CodeTokenKind;
  value: string;
};

export type GoTokenKind = CodeTokenKind;
export type GoToken = CodeToken;

export type CodeLanguage = SubmissionRuntime | 'typescript' | 'yaml' | 'bash' | 'json' | 'text';

export type ParsedGoTestCase = {
  name: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  duration?: string;
};

export type DiagnosticLocation = {
  line: number;
  column?: number;
  file?: string;
  message: string;
};

export type LineDiffEntry = {
  kind: 'same' | 'add' | 'remove';
  text: string;
  oldLine?: number;
  newLine?: number;
};

type LanguageGrammar = {
  keywords: ReadonlySet<string>;
  builtins: ReadonlySet<string>;
  types: ReadonlySet<string>;
  lineComment?: string;
  blockComment?: boolean;
  backtickString?: boolean;
  caseInsensitiveKeywords?: boolean;
  sqlDoubledSingleQuotes?: boolean;
  pythonTripleQuotes?: boolean;
  jsRegexLiterals?: boolean;
  yamlKeys?: boolean;
};

const GO_GRAMMAR: LanguageGrammar = {
  keywords: new Set([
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
  ]),
  builtins: new Set([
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
  ]),
  types: new Set([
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
  ]),
  lineComment: '//',
  blockComment: true,
  backtickString: true,
};

const PYTHON_GRAMMAR: LanguageGrammar = {
  keywords: new Set([
    'and',
    'as',
    'assert',
    'async',
    'await',
    'break',
    'class',
    'continue',
    'def',
    'del',
    'elif',
    'else',
    'except',
    'finally',
    'for',
    'from',
    'global',
    'if',
    'import',
    'in',
    'is',
    'lambda',
    'match',
    'nonlocal',
    'not',
    'or',
    'pass',
    'raise',
    'return',
    'try',
    'while',
    'with',
    'yield',
  ]),
  builtins: new Set([
    'True',
    'False',
    'None',
    'len',
    'range',
    'enumerate',
    'isinstance',
    'min',
    'max',
    'sum',
    'sorted',
    'print',
    'any',
    'all',
    'zip',
    'map',
    'filter',
    'super',
    'ValueError',
    'TypeError',
    'KeyError',
    'RuntimeError',
  ]),
  types: new Set([
    'int',
    'float',
    'str',
    'bool',
    'list',
    'dict',
    'set',
    'tuple',
    'bytes',
    'object',
    'Optional',
    'Callable',
    'Sequence',
    'Mapping',
  ]),
  lineComment: '#',
  pythonTripleQuotes: true,
};

const JS_GRAMMAR: LanguageGrammar = {
  keywords: new Set([
    'as',
    'async',
    'await',
    'break',
    'case',
    'catch',
    'class',
    'const',
    'continue',
    'default',
    'delete',
    'do',
    'else',
    'enum',
    'export',
    'extends',
    'finally',
    'for',
    'from',
    'function',
    'if',
    'implements',
    'import',
    'in',
    'instanceof',
    'interface',
    'keyof',
    'let',
    'new',
    'of',
    'private',
    'protected',
    'public',
    'readonly',
    'return',
    'static',
    'switch',
    'throw',
    'try',
    'type',
    'typeof',
    'var',
    'void',
    'while',
    'yield',
  ]),
  builtins: new Set([
    'true',
    'false',
    'null',
    'undefined',
    'this',
    'console',
    'Math',
    'JSON',
    'Object',
    'Array',
    'Promise',
    'Map',
    'Set',
    'Error',
    'Date',
    'RegExp',
    'URL',
    'AbortController',
    'setTimeout',
    'clearTimeout',
  ]),
  types: new Set([
    'string',
    'number',
    'boolean',
    'bigint',
    'symbol',
    'unknown',
    'never',
    'Record',
    'Partial',
    'Readonly',
    'ReadonlyArray',
  ]),
  lineComment: '//',
  blockComment: true,
  backtickString: true,
  jsRegexLiterals: true,
};

const SQL_GRAMMAR: LanguageGrammar = {
  keywords: new Set([
    'select',
    'from',
    'where',
    'join',
    'inner',
    'left',
    'right',
    'full',
    'cross',
    'outer',
    'on',
    'group',
    'by',
    'having',
    'order',
    'asc',
    'desc',
    'limit',
    'offset',
    'as',
    'distinct',
    'and',
    'or',
    'not',
    'in',
    'is',
    'null',
    'case',
    'when',
    'then',
    'else',
    'end',
    'with',
    'recursive',
    'over',
    'partition',
    'window',
    'create',
    'alter',
    'drop',
    'index',
    'table',
    'policy',
    'insert',
    'into',
    'values',
    'update',
    'set',
    'delete',
    'returning',
    'primary',
    'foreign',
    'references',
    'unique',
    'check',
    'default',
    'key',
    'union',
    'intersect',
    'except',
    'all',
    'exists',
    'between',
    'like',
    'ilike',
    'begin',
    'commit',
    'rollback',
  ]),
  builtins: new Set([
    'count',
    'sum',
    'avg',
    'min',
    'max',
    'coalesce',
    'nullif',
    'strftime',
    'substr',
    'round',
    'cast',
    'row_number',
    'rank',
    'dense_rank',
    'lag',
    'lead',
    'now',
    'current_setting',
  ]),
  types: new Set([
    'integer',
    'int',
    'bigint',
    'smallint',
    'text',
    'varchar',
    'char',
    'numeric',
    'decimal',
    'real',
    'boolean',
    'bool',
    'date',
    'timestamp',
    'timestamptz',
    'uuid',
    'json',
    'jsonb',
  ]),
  lineComment: '--',
  blockComment: true,
  caseInsensitiveKeywords: true,
  sqlDoubledSingleQuotes: true,
};

const YAML_GRAMMAR: LanguageGrammar = {
  keywords: new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off']),
  builtins: new Set([]),
  types: new Set([]),
  lineComment: '#',
  yamlKeys: true,
};

const BASH_GRAMMAR: LanguageGrammar = {
  keywords: new Set([
    'if',
    'then',
    'else',
    'elif',
    'fi',
    'for',
    'in',
    'do',
    'done',
    'while',
    'case',
    'esac',
    'function',
    'local',
    'export',
    'return',
    'exit',
    'set',
  ]),
  builtins: new Set([
    'echo',
    'printf',
    'cd',
    'pwd',
    'kubectl',
    'docker',
    'helm',
    'curl',
    'psql',
    'go',
    'node',
    'python3',
    'grep',
    'awk',
    'sed',
  ]),
  types: new Set([]),
  lineComment: '#',
};

const JSON_GRAMMAR: LanguageGrammar = {
  keywords: new Set(['true', 'false', 'null']),
  builtins: new Set([]),
  types: new Set([]),
};

const GRAMMARS: Record<Exclude<CodeLanguage, 'text'>, LanguageGrammar> = {
  go: GO_GRAMMAR,
  python: PYTHON_GRAMMAR,
  javascript: JS_GRAMMAR,
  typescript: JS_GRAMMAR,
  sql: SQL_GRAMMAR,
  yaml: YAML_GRAMMAR,
  bash: BASH_GRAMMAR,
  json: JSON_GRAMMAR,
};

export function normalizeCodeLanguage(raw: string | undefined): CodeLanguage {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'go' || lower === 'golang' || lower === 'gomod') return 'go';
  if (lower === 'python' || lower === 'py' || lower === 'python3') return 'python';
  if (
    lower === 'javascript' ||
    lower === 'js' ||
    lower === 'mjs' ||
    lower === 'cjs' ||
    lower === 'jsx'
  ) {
    return 'javascript';
  }
  if (lower === 'typescript' || lower === 'ts' || lower === 'tsx') return 'typescript';
  if (lower === 'sql' || lower === 'postgres' || lower === 'postgresql' || lower === 'sqlite') {
    return 'sql';
  }
  if (lower === 'yaml' || lower === 'yml') return 'yaml';
  if (lower === 'bash' || lower === 'sh' || lower === 'shell' || lower === 'zsh') return 'bash';
  if (lower === 'json' || lower === 'jsonc') return 'json';
  return 'text';
}

export function resolveRunnableRuntime(rawLanguage: string | undefined): SubmissionRuntime | null {
  const normalized = normalizeCodeLanguage(rawLanguage);
  if (normalized === 'go') return 'go';
  if (normalized === 'python') return 'python';
  if (normalized === 'javascript') return 'javascript';
  if (normalized === 'sql') return 'sql';
  return null;
}

function pushToken(tokens: CodeToken[], kind: CodeTokenKind, value: string): void {
  if (!value) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.kind === kind) {
    previous.value += value;
  } else {
    tokens.push({ kind, value });
  }
}

function canStartJsRegex(tokens: readonly CodeToken[]): boolean {
  for (let idx = tokens.length - 1; idx >= 0; idx -= 1) {
    const tok = tokens[idx]!;
    if (tok.kind === 'comment') continue;
    const trimmed = tok.value.trim();
    if (!trimmed) continue;
    if (tok.kind === 'keyword') {
      return /^(return|case|throw|in|of|typeof|instanceof|new|delete|void)$/.test(trimmed);
    }
    if (tok.kind === 'plain') {
      const lastChar = trimmed[trimmed.length - 1]!;
      return '(=,:;!?&|+-*%^~[{('.includes(lastChar);
    }
    return false;
  }
  return true;
}

export function tokenizeSource(
  source: string,
  language: CodeLanguage | string = 'go',
): CodeToken[] {
  const normalized = normalizeCodeLanguage(language);
  if (normalized === 'text') {
    return source ? [{ kind: 'plain', value: source }] : [];
  }

  const grammar = GRAMMARS[normalized];
  const tokens: CodeToken[] = [];
  const length = source.length;
  let i = 0;

  while (i < length) {
    const ch = source[i]!;
    const next = source[i + 1];

    // Line comment
    if (
      grammar.lineComment &&
      ((grammar.lineComment.length === 1 && ch === grammar.lineComment) ||
        (grammar.lineComment.length === 2 &&
          ch === grammar.lineComment[0] &&
          next === grammar.lineComment[1]))
    ) {
      const end = source.indexOf('\n', i);
      const sliceEnd = end === -1 ? length : end;
      pushToken(tokens, 'comment', source.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // Block comment
    if (grammar.blockComment && ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const sliceEnd = end === -1 ? length : end + 2;
      pushToken(tokens, 'comment', source.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // Python triple-quoted strings (including optional r/f/b/u prefixes)
    if (grammar.pythonTripleQuotes) {
      const prefixMatch = /^[rRfFbBuU]{1,2}(?:"""|''')/.exec(source.slice(i, i + 5));
      if (prefixMatch || source.startsWith('"""', i) || source.startsWith("'''", i)) {
        const prefixLen = prefixMatch ? prefixMatch[0].length - 3 : 0;
        const quote = source.slice(i + prefixLen, i + prefixLen + 3);
        let j = i + prefixLen + 3;
        while (j < length) {
          if (source[j] === '\\') {
            j += 2;
            continue;
          }
          if (source.startsWith(quote, j)) {
            j += 3;
            break;
          }
          j += 1;
        }
        pushToken(tokens, 'string', source.slice(i, j));
        i = j;
        continue;
      }
      // Python decorator
      if (ch === '@' && next && /[a-zA-Z_]/.test(next)) {
        let j = i + 1;
        while (j < length && /[a-zA-Z0-9_.]/.test(source[j]!)) j += 1;
        pushToken(tokens, 'func', source.slice(i, j));
        i = j;
        continue;
      }
    }

    // JS/TS regex literal
    if (
      grammar.jsRegexLiterals &&
      ch === '/' &&
      next &&
      next !== '/' &&
      next !== '*' &&
      canStartJsRegex(tokens)
    ) {
      let j = i + 1;
      let inCharClass = false;
      let closed = false;
      while (j < length) {
        const curr = source[j]!;
        if (curr === '\n') break;
        if (curr === '\\') {
          j += 2;
          continue;
        }
        if (curr === '[') {
          inCharClass = true;
        } else if (curr === ']') {
          inCharClass = false;
        } else if (curr === '/' && !inCharClass) {
          j += 1;
          while (j < length && /[gimsuydv]/.test(source[j]!)) j += 1;
          closed = true;
          break;
        }
        j += 1;
      }
      if (closed) {
        pushToken(tokens, 'string', source.slice(i, j));
        i = j;
        continue;
      }
    }

    // Raw / template string literal (handles escaped \` in JS/TS)
    if (grammar.backtickString && ch === '`') {
      let j = i + 1;
      while (j < length) {
        const curr = source[j]!;
        if (normalized !== 'go' && curr === '\\') {
          j += 2;
          continue;
        }
        if (curr === '`') {
          j += 1;
          break;
        }
        j += 1;
      }
      pushToken(tokens, 'string', source.slice(i, j));
      i = j;
      continue;
    }

    // SQL double-quoted identifiers ("col_name") vs SQL single-quoted strings ('it''s')
    if (grammar.sqlDoubledSingleQuotes && ch === "'") {
      let j = i + 1;
      while (j < length) {
        if (source[j] === "'") {
          if (source[j + 1] === "'") {
            j += 2;
            continue;
          }
          j += 1;
          break;
        }
        j += 1;
      }
      pushToken(tokens, 'string', source.slice(i, j));
      i = j;
      continue;
    }

    if (grammar.sqlDoubledSingleQuotes && ch === '"') {
      let j = i + 1;
      while (j < length) {
        if (source[j] === '"') {
          if (source[j + 1] === '"') {
            j += 2;
            continue;
          }
          j += 1;
          break;
        }
        if (source[j] === '\n') break;
        j += 1;
      }
      pushToken(tokens, 'type', source.slice(i, j));
      i = j;
      continue;
    }

    // Double-quoted or single-quoted string literal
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
      // In JSON, quoted keys followed by ':' get highlighted as type/property
      if (normalized === 'json' && ch === '"') {
        let k = j;
        while (k < length && (source[k] === ' ' || source[k] === '\t')) k += 1;
        pushToken(tokens, source[k] === ':' ? 'type' : 'string', source.slice(i, j));
      } else {
        pushToken(tokens, 'string', source.slice(i, j));
      }
      i = j;
      continue;
    }

    // YAML mapping keys at start of line or after "- "
    if (grammar.yamlKeys && /[a-zA-Z0-9_.-]/.test(ch)) {
      const prevChar = i > 0 ? source[i - 1] : '\n';
      if (prevChar === '\n' || prevChar === ' ' || prevChar === '\t') {
        let j = i;
        while (j < length && /[a-zA-Z0-9_.-]/.test(source[j]!)) j += 1;
        if (source[j] === ':' && (source[j + 1] === undefined || /[\s\r\n]/.test(source[j + 1]!))) {
          pushToken(tokens, 'type', source.slice(i, j));
          i = j;
          continue;
        }
      }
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
      const lookup = grammar.caseInsensitiveKeywords ? word.toLowerCase() : word;
      if (grammar.keywords.has(lookup)) {
        pushToken(tokens, 'keyword', word);
      } else if (grammar.builtins.has(lookup)) {
        pushToken(tokens, 'builtin', word);
      } else if (grammar.types.has(lookup)) {
        pushToken(tokens, 'type', word);
      } else {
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

export function tokenizeGoSource(source: string): GoToken[] {
  return tokenizeSource(source, 'go');
}

const TEST_LINE_PATTERN = /^\s*---\s+(PASS|FAIL|SKIP):\s+(\S+)\s+\(([^)]+)\)/;
const PY_UNITTEST_PATTERN = /^(\S+\s+\([^)]+\)|\S+)\s+\.\.\.\s+(ok|FAIL|ERROR|skipped.*)$/;
const NODE_TAP_PATTERN = /^(ok|not ok)\s+\d+\s+-\s+(.+)$/;
const NODE_SPEC_PATTERN = /^\s*([✔✖−])\s+(.+?)(?:\s+\(([^)]+)\))?$/;
const SQL_ASSERT_PATTERN = /^\s*(PASS|FAIL):\s+(.+)$/;

export function parseGoTestOutput(stdout: string): ParsedGoTestCase[] {
  return parseTestOutput(stdout, 'go');
}

export function parseTestOutput(
  stdout: string,
  runtime: SubmissionRuntime = 'go',
): ParsedGoTestCase[] {
  if (!stdout.trim()) return [];
  const results: ParsedGoTestCase[] = [];

  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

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
        // Fall through to text parsers.
      }
    }

    const goMatch = TEST_LINE_PATTERN.exec(line);
    if (goMatch) {
      results.push({
        status: goMatch[1] as 'PASS' | 'FAIL' | 'SKIP',
        name: goMatch[2]!,
        duration: goMatch[3],
      });
      continue;
    }

    if (runtime === 'python') {
      const pyMatch = PY_UNITTEST_PATTERN.exec(trimmed);
      if (pyMatch) {
        const rawStatus = pyMatch[2]!;
        results.push({
          name: pyMatch[1]!,
          status: rawStatus === 'ok' ? 'PASS' : rawStatus.startsWith('skipped') ? 'SKIP' : 'FAIL',
        });
        continue;
      }
    }

    if (runtime === 'javascript') {
      const tapMatch = NODE_TAP_PATTERN.exec(trimmed);
      if (tapMatch) {
        results.push({
          name: tapMatch[2]!,
          status: tapMatch[1] === 'ok' ? 'PASS' : 'FAIL',
        });
        continue;
      }
      const specMatch = NODE_SPEC_PATTERN.exec(line);
      if (specMatch) {
        results.push({
          name: specMatch[2]!,
          status: specMatch[1] === '✔' ? 'PASS' : specMatch[1] === '✖' ? 'FAIL' : 'SKIP',
          duration: specMatch[3],
        });
        continue;
      }
    }

    if (runtime === 'sql') {
      const sqlMatch = SQL_ASSERT_PATTERN.exec(trimmed);
      if (sqlMatch) {
        results.push({
          name: sqlMatch[2]!,
          status: sqlMatch[1] === 'PASS' ? 'PASS' : 'FAIL',
        });
      }
    }
  }

  return results;
}

const GO_DIAG_PATTERN = /(?:\.\/)?([a-zA-Z0-9_./-]+\.go):(\d+)(?::(\d+))?:\s*(.+)/;
const PY_DIAG_PATTERN = /File "([^"]+)", line (\d+)(?:,\s*(.*))?/;
const JS_DIAG_PATTERN = /([a-zA-Z0-9_./-]+\.(?:m?js|cjs|ts)):(\d+)(?::(\d+))?/;
const SQL_DIAG_PATTERN = /line (\d+)[:\s]+(.*)/i;

export function parseDiagnosticLines(
  stderr: string,
  runtime: SubmissionRuntime,
): DiagnosticLocation[] {
  if (!stderr.trim()) return [];
  const found: DiagnosticLocation[] = [];
  const seen = new Set<string>();

  for (const rawLine of stderr.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    let match: RegExpExecArray | null = null;
    if (runtime === 'go') {
      match = GO_DIAG_PATTERN.exec(line);
      if (match) {
        const lineNum = Number.parseInt(match[2]!, 10);
        const key = `${match[1]}:${lineNum}`;
        if (lineNum > 0 && !seen.has(key)) {
          seen.add(key);
          found.push({
            file: match[1],
            line: lineNum,
            column: match[3] ? Number.parseInt(match[3], 10) : undefined,
            message: match[4] ?? line,
          });
        }
      }
    } else if (runtime === 'python') {
      match = PY_DIAG_PATTERN.exec(line);
      if (match) {
        const lineNum = Number.parseInt(match[2]!, 10);
        const key = `${match[1]}:${lineNum}`;
        if (lineNum > 0 && !seen.has(key)) {
          seen.add(key);
          found.push({
            file: match[1],
            line: lineNum,
            message: match[3] || line,
          });
        }
      }
    } else if (runtime === 'javascript') {
      match = JS_DIAG_PATTERN.exec(line);
      if (match) {
        const lineNum = Number.parseInt(match[2]!, 10);
        const key = `${match[1]}:${lineNum}`;
        if (lineNum > 0 && !seen.has(key)) {
          seen.add(key);
          found.push({
            file: match[1],
            line: lineNum,
            column: match[3] ? Number.parseInt(match[3], 10) : undefined,
            message: line,
          });
        }
      }
    } else if (runtime === 'sql') {
      match = SQL_DIAG_PATTERN.exec(line);
      if (match) {
        const lineNum = Number.parseInt(match[1]!, 10);
        const key = `sql:${lineNum}`;
        if (lineNum > 0 && !seen.has(key)) {
          seen.add(key);
          found.push({
            line: lineNum,
            message: match[2] || line,
          });
        }
      }
    }

    if (found.length >= 6) break;
  }

  return found;
}

/**
 * Simple deterministic LCS line diff for submission Code Replay & Diff.
 */
export function computeLineDiff(before: string, after: string): LineDiffEntry[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const m = a.length;
  const n = b.length;

  // Guard against huge files with direct line-by-line fallback
  if (m * n > 40_000) {
    const out: LineDiffEntry[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ kind: 'same', text: a[i]!, oldLine: i + 1, newLine: i + 1 });
      } else {
        if (i < m) out.push({ kind: 'remove', text: a[i]!, oldLine: i + 1 });
        if (i < n) out.push({ kind: 'add', text: b[i]!, newLine: i + 1 });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i]![j] = a[i] === b[j] ? 1 + dp[i + 1]![j + 1]! : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }

  const entries: LineDiffEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      entries.push({ kind: 'same', text: a[i]!, oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      entries.push({ kind: 'remove', text: a[i]!, oldLine: i + 1 });
      i += 1;
    } else {
      entries.push({ kind: 'add', text: b[j]!, newLine: j + 1 });
      j += 1;
    }
  }
  while (i < m) {
    entries.push({ kind: 'remove', text: a[i]!, oldLine: i + 1 });
    i += 1;
  }
  while (j < n) {
    entries.push({ kind: 'add', text: b[j]!, newLine: j + 1 });
    j += 1;
  }

  return entries;
}
