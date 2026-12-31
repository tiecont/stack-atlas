import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ALL_PRACTICE_EXERCISES,
  EXERCISE_TRACKS,
  GO_PRACTICE_EXERCISES,
  MULTI_RUNTIME_EXERCISES,
  buildPlaygroundInput,
  buildSubmissionInput,
  findPracticeExercise,
  fromCatalogExercise,
  recommendPracticeExercise,
  recommendPracticeExercises,
  relatedConceptGuideForExercise,
} from '../../features/submissions/exercises.ts';
import {
  computeLineDiff,
  parseDiagnosticLines,
  parseGoTestOutput,
  parseTestOutput,
  resolveRunnableRuntime,
  tokenizeGoSource,
  tokenizeSource,
} from '../../features/submissions/code-syntax.ts';

test('practice catalog provides 19 Go + 6 multi-runtime exercises synced 1:1 with API catalog', () => {
  assert.equal(GO_PRACTICE_EXERCISES.length, 19);
  assert.equal(MULTI_RUNTIME_EXERCISES.length, 6);
  assert.equal(ALL_PRACTICE_EXERCISES.length, 25);
  assert.equal(GO_PRACTICE_EXERCISES[0].exerciseId, 'go-basics-sum');
  assert.equal(GO_PRACTICE_EXERCISES[0].title, 'Slice Sum');
  assert.match(GO_PRACTICE_EXERCISES[0].starterSolutionContent, /\/\/ TODO/);

  const twoSum = GO_PRACTICE_EXERCISES.find((item) => item.exerciseId === 'go-two-sum');
  assert.ok(twoSum);
  assert.equal(twoSum.exerciseVersion, '1.0.0');

  const wordCount = GO_PRACTICE_EXERCISES.find(
    (item) => item.exerciseId === 'go-basics-word-count',
  );
  assert.ok(wordCount);
  assert.match(wordCount.starterSolutionContent, /\/\/ TODO/);

  const ids = new Set(ALL_PRACTICE_EXERCISES.map((item) => item.exerciseId));
  assert.equal(ids.size, 25);
  for (const expectedId of [
    'py-rate-window',
    'py-log-aggregator',
    'js-async-pool',
    'js-circuit-breaker',
    'sql-cohort-retention',
    'sql-top-k-per-group',
  ]) {
    assert.ok(ids.has(expectedId), `Expected synced catalog exercise ${expectedId}`);
  }

  const coveredTracks = new Set(ALL_PRACTICE_EXERCISES.map((item) => item.track));
  assert.deepEqual([...coveredTracks].sort(), [...EXERCISE_TRACKS].sort());

  const coveredRuntimes = new Set(ALL_PRACTICE_EXERCISES.map((item) => item.runtime));
  assert.deepEqual([...coveredRuntimes].sort(), ['go', 'javascript', 'python', 'sql']);

  for (const exercise of GO_PRACTICE_EXERCISES) {
    assert.ok(exercise.estimatedMinutes > 0);
    assert.ok(exercise.hints.length >= 2);
    assert.match(exercise.goModContent, /^module stackatlas\.local\/(practice|exercise)/);
    const catalogInput = buildSubmissionInput(exercise, exercise.starterSolutionContent);
    assert.equal(catalogInput.runtime, 'go');
    assert.equal(catalogInput.graderSpec, undefined);
    assert.equal(catalogInput.limits, undefined);

    const compatInput = buildSubmissionInput(exercise, exercise.starterSolutionContent, {
      includeClientGrader: true,
    });
    assert.equal(compatInput.graderSpec?.mode, 'go_test');
  }
});

test('findPracticeExercise, fromCatalogExercise, and recommendPracticeExercise resolve expected challenges', () => {
  assert.equal(findPracticeExercise('go-worker-pool').title, 'Worker Pool Fan-Out');
  assert.equal(findPracticeExercise('py-rate-window').runtime, 'python');
  assert.equal(findPracticeExercise('js-async-pool').runtime, 'javascript');
  assert.equal(findPracticeExercise('sql-cohort-retention').runtime, 'sql');
  assert.equal(findPracticeExercise('sql-top-k-per-group').runtime, 'sql');
  assert.equal(findPracticeExercise('does-not-exist').exerciseId, 'go-basics-sum');

  const mappedSql = fromCatalogExercise({
    exerciseId: 'sql-cohort-retention',
    exerciseVersion: 'v1',
    title: 'Active User Cohort Retention',
    track: 'SQL & Data Engineering',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Compute returning users per signup month.',
    instructions: 'Write SQL.',
    hints: ['Use strftime'],
    runtime: 'sql',
    graderMode: 'sql_assert',
    entryPackage: '.',
    starterFiles: [{ path: 'solution.sql', content: 'SELECT 1;' }],
    visibleTestFiles: [
      { path: 'schema.sql', content: 'CREATE TABLE users(id INT);' },
      { path: 'assertions.json', content: '{"assertions":[]}' },
    ],
  });
  assert.equal(mappedSql.secondaryFilename, 'schema.sql');
  assert.equal(mappedSql.testFilename, 'assertions.json');
  assert.match(mappedSql.goModContent, /CREATE TABLE users/);

  assert.equal(recommendPracticeExercise('error-propagation').exerciseId, 'go-errors-wrapping');
  assert.equal(recommendPracticeExercise('rate-limiting-quotas').exerciseId, 'go-rate-limiter');
  assert.equal(recommendPracticeExercise('context').exerciseId, 'go-context-timeout');
  assert.equal(recommendPracticeExercise('control-flow-loops').exerciseId, 'go-basics-fizzbuzz');
  assert.equal(recommendPracticeExercise('semantic-versioning').exerciseId, 'go-semver-sort');
  assert.equal(recommendPracticeExercise('ring-buffer-telemetry').exerciseId, 'go-ring-buffer');
  assert.equal(
    recommendPracticeExercise('health-readiness-liveness').exerciseId,
    'go-http-health-router',
  );
  assert.equal(recommendPracticeExercise('unknown-topic').exerciseId, 'go-basics-sum');
});

test('tokenizeSource preserves exact source text across Go, Python, JavaScript, and SQL', () => {
  const sample = [
    'package practice',
    '',
    '// Sum adds numbers.',
    'func Sum(values []int) int {',
    '\tmsg := "hello \\"go\\""',
    '\traw := `line1\nline2`',
    '\tif len(values) == 0 {',
    '\t\treturn 0',
    '\t}',
    '\treturn 42',
    '}',
  ].join('\n');

  const tokens = tokenizeGoSource(sample);
  assert.equal(tokens.map((t) => t.value).join(''), sample);
  assert.ok(tokens.some((t) => t.kind === 'keyword' && t.value === 'package'));
  assert.ok(tokens.some((t) => t.kind === 'keyword' && t.value === 'func'));
  assert.ok(tokens.some((t) => t.kind === 'comment' && t.value.includes('Sum adds numbers')));
  assert.ok(tokens.some((t) => t.kind === 'type' && t.value === 'int'));
  assert.ok(tokens.some((t) => t.kind === 'builtin' && t.value === 'len'));
  assert.ok(tokens.some((t) => t.kind === 'string' && t.value.includes('hello')));
  assert.ok(tokens.some((t) => t.kind === 'string' && t.value.includes('line1\nline2')));
  assert.ok(tokens.some((t) => t.kind === 'number' && t.value === '42'));
  assert.ok(tokens.some((t) => t.kind === 'func' && t.value === 'Sum'));

  const pySample = '# comment\ndef allow(x: int) -> bool:\n    return True\n';
  const pyTokens = tokenizeSource(pySample, 'python');
  assert.equal(pyTokens.map((t) => t.value).join(''), pySample);
  assert.ok(pyTokens.some((t) => t.kind === 'keyword' && t.value === 'def'));
  assert.ok(pyTokens.some((t) => t.kind === 'comment' && t.value === '# comment'));

  const sqlSample = "-- query\nSELECT COUNT(*) FROM invoices WHERE status = 'PAID';";
  const sqlTokens = tokenizeSource(sqlSample, 'sql');
  assert.equal(sqlTokens.map((t) => t.value).join(''), sqlSample);
  assert.ok(sqlTokens.some((t) => t.kind === 'keyword' && t.value === 'SELECT'));
  assert.ok(sqlTokens.some((t) => t.kind === 'builtin' && t.value === 'COUNT'));
});

test('parseTestOutput extracts pass/fail results across Go, Python, JavaScript, and SQL', () => {
  const verbose = [
    '=== RUN   TestSum',
    '--- PASS: TestSum (0.00s)',
    '--- FAIL: TestOverflow (0.01s)',
    'FAIL',
  ].join('\n');
  assert.deepEqual(parseGoTestOutput(verbose), [
    { status: 'PASS', name: 'TestSum', duration: '0.00s' },
    { status: 'FAIL', name: 'TestOverflow', duration: '0.01s' },
  ]);

  const jsonStream = [
    '{"Action":"run","Test":"TestPool"}',
    '{"Action":"pass","Test":"TestPool","Elapsed":0.12}',
    '{"Action":"skip","Test":"TestSkipped","Elapsed":0}',
  ].join('\n');
  assert.deepEqual(parseGoTestOutput(jsonStream), [
    { status: 'PASS', name: 'TestPool', duration: '0.12s' },
    { status: 'SKIP', name: 'TestSkipped', duration: '0.00s' },
  ]);

  assert.deepEqual(parseTestOutput('test_window (test_solution.TestRate) ... ok\n', 'python'), [
    { name: 'test_window (test_solution.TestRate)', status: 'PASS' },
  ]);
  assert.deepEqual(
    parseTestOutput('ok 1 - bounds concurrency\nnot ok 2 - handles errors\n', 'javascript'),
    [
      { name: 'bounds concurrency', status: 'PASS' },
      { name: 'handles errors', status: 'FAIL' },
    ],
  );
  assert.deepEqual(parseTestOutput('PASS: top 3 rows match\n', 'sql'), [
    { name: 'top 3 rows match', status: 'PASS' },
  ]);
});

test('polyglot code-syntax highlights Python triple quotes, JS regex/templates, SQL doubled quotes, YAML keys, diagnostics, and diffs', () => {
  const py = 'doc = r"""multi\nline"""\n@cache\ndef f(x: int) -> str:\n    return "ok"\n';
  const pyTokens = tokenizeSource(py, 'python');
  assert.equal(pyTokens.map((t) => t.value).join(''), py);
  assert.ok(pyTokens.some((t) => t.kind === 'string' && t.value.includes('multi\nline')));
  assert.ok(pyTokens.some((t) => t.kind === 'func' && t.value === '@cache'));

  const js = 'const re = /foo\\/bar/gi;\nconst s = `hi \\`world\\``;\n';
  const jsTokens = tokenizeSource(js, 'typescript');
  assert.equal(jsTokens.map((t) => t.value).join(''), js);
  assert.ok(jsTokens.some((t) => t.kind === 'string' && t.value === '/foo\\/bar/gi'));
  assert.ok(jsTokens.some((t) => t.kind === 'string' && t.value.includes('world')));

  const sql = `SELECT "user_id" FROM events WHERE note = 'it''s ok';`;
  const sqlTokens = tokenizeSource(sql, 'sql');
  assert.equal(sqlTokens.map((t) => t.value).join(''), sql);
  assert.ok(sqlTokens.some((t) => t.kind === 'type' && t.value === '"user_id"'));
  assert.ok(sqlTokens.some((t) => t.kind === 'string' && t.value === `'it''s ok'`));

  const yaml = 'apiVersion: v1\nkind: Deployment # k8s\n';
  const yamlTokens = tokenizeSource(yaml, 'yaml');
  assert.equal(yamlTokens.map((t) => t.value).join(''), yaml);
  assert.ok(yamlTokens.some((t) => t.kind === 'type' && t.value === 'apiVersion'));
  assert.ok(yamlTokens.some((t) => t.kind === 'comment' && t.value === '# k8s'));

  assert.equal(resolveRunnableRuntime('py'), 'python');
  assert.equal(resolveRunnableRuntime('mjs'), 'javascript');
  assert.equal(resolveRunnableRuntime('postgres'), 'sql');
  assert.equal(resolveRunnableRuntime('yaml'), null);

  const goDiags = parseDiagnosticLines('./solution.go:14:2: undefined: foo\n', 'go');
  assert.equal(goDiags.length, 1);
  assert.equal(goDiags[0].line, 14);
  assert.equal(goDiags[0].column, 2);

  const pyDiags = parseDiagnosticLines('  File "solution.py", line 9, in allow\n', 'python');
  assert.equal(pyDiags.length, 1);
  assert.equal(pyDiags[0].line, 9);

  const diff = computeLineDiff('a\nb\nc', 'a\nx\nc');
  assert.ok(diff.some((d) => d.kind === 'remove' && d.text === 'b'));
  assert.ok(diff.some((d) => d.kind === 'add' && d.text === 'x'));
});

test('multi-domain exercise recommendations and playground payloads work across all domains', () => {
  const pgLinked = recommendPracticeExercises('mvcc-vacuum', 'postgresql');
  assert.equal(pgLinked[0].runtime, 'sql');

  const nestLinked = recommendPracticeExercises('nestjs-architecture-di', 'nestjs');
  assert.equal(nestLinked[0].runtime, 'javascript');

  const explicit = recommendPracticeExercises('any-slug', 'linux', ['py-log-aggregator']);
  assert.equal(explicit.length, 1);
  assert.equal(explicit[0].exerciseId, 'py-log-aggregator');

  const guide = relatedConceptGuideForExercise(findPracticeExercise('sql-cohort-retention'));
  assert.match(guide.href, /^\/(topics|articles)\//);

  const playgroundPayload = buildPlaygroundInput(
    findPracticeExercise('go-basics-sum'),
    'package main\n',
    '1 2 3\n',
  );
  assert.equal(playgroundPayload.stdin, '1 2 3\n');
  assert.equal('exerciseVersion' in playgroundPayload, false);
  assert.deepEqual(
    playgroundPayload.sourceFiles.map((f) => f.path),
    ['go.mod', 'solution.go'],
  );
});
