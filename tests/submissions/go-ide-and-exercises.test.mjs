import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EXERCISE_TRACKS,
  GO_PRACTICE_EXERCISES,
  buildSubmissionInput,
  findPracticeExercise,
  recommendPracticeExercise,
} from '../../features/submissions/exercises.ts';
import { parseGoTestOutput, tokenizeGoSource } from '../../features/submissions/go-syntax.ts';

test('practice catalog provides 18 unique Go exercises across all 4 tracks with go-basics-sum first', () => {
  assert.equal(GO_PRACTICE_EXERCISES.length, 18);
  assert.equal(GO_PRACTICE_EXERCISES[0].exerciseId, 'go-basics-sum');
  assert.equal(GO_PRACTICE_EXERCISES[0].title, 'Slice Sum');
  assert.ok(GO_PRACTICE_EXERCISES.some((item) => item.exerciseId === 'go-basics-word-count'));

  const ids = new Set(GO_PRACTICE_EXERCISES.map((item) => item.exerciseId));
  assert.equal(ids.size, 18);

  const coveredTracks = new Set(GO_PRACTICE_EXERCISES.map((item) => item.track));
  assert.deepEqual([...coveredTracks].sort(), [...EXERCISE_TRACKS].sort());

  for (const exercise of GO_PRACTICE_EXERCISES) {
    assert.ok(exercise.estimatedMinutes > 0);
    assert.ok(exercise.hints.length >= 2);
    assert.match(exercise.goModContent, /^module stackatlas\.local\/practice/);
    const input = buildSubmissionInput(exercise, exercise.starterSolutionContent);
    assert.equal(input.runtime, 'go');
    assert.equal(input.graderSpec.mode, 'go_test');
  }
});

test('findPracticeExercise and recommendPracticeExercise resolve expected challenges', () => {
  assert.equal(findPracticeExercise('go-worker-pool').title, 'Worker Pool Fan-Out');
  assert.equal(findPracticeExercise('does-not-exist').exerciseId, 'go-basics-sum');

  assert.equal(recommendPracticeExercise('error-propagation').exerciseId, 'go-errors-wrapping');
  assert.equal(recommendPracticeExercise('rate-limiting-quotas').exerciseId, 'go-rate-limiter');
  assert.equal(recommendPracticeExercise('context').exerciseId, 'go-context-timeout');
  assert.equal(
    recommendPracticeExercise('health-readiness-liveness').exerciseId,
    'go-http-health-router',
  );
  assert.equal(recommendPracticeExercise('unknown-topic').exerciseId, 'go-basics-sum');
});

test('tokenizeGoSource preserves exact source text and classifies Go syntax tokens', () => {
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
});

test('parseGoTestOutput extracts pass/fail results from verbose text and JSON output', () => {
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
});
