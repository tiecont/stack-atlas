import type { CreateSubmissionInput } from '@/lib/api/client';

export type PracticeExercise = {
  exerciseId: string;
  exerciseVersion: string;
  title: string;
  summary: string;
  instructions: string;
  runtime: 'go';
  entryPackage: string;
  goModContent: string;
  starterSolutionContent: string;
  testFileContent: string;
};

export const GO_PRACTICE_EXERCISES: readonly PracticeExercise[] = [
  {
    exerciseId: 'go-basics-sum',
    exerciseVersion: 'v1',
    title: 'Slice Sum',
    summary: 'Implement Sum(values []int) int without panicking on empty or nil slices.',
    instructions:
      'Complete Sum in solution.go so it returns the arithmetic sum of all integers in values and returns 0 when values is empty or nil.',
    runtime: 'go',
    entryPackage: '.',
    goModContent: 'module stackatlas.local/practice\n\ngo 1.24\n',
    starterSolutionContent: `package practice

// Sum returns the sum of all integers in values.
func Sum(values []int) int {
\ttotal := 0
\tfor _, v := range values {
\t\ttotal += v
\t}
\treturn total
}
`,
    testFileContent: `package practice

import "testing"

func TestSum(t *testing.T) {
\tcases := []struct {
\t\tname   string
\t\tvalues []int
\t\twant   int
\t}{
\t\t{name: "nil slice", values: nil, want: 0},
\t\t{name: "empty slice", values: []int{}, want: 0},
\t\t{name: "positive and negative", values: []int{3, -1, 8}, want: 10},
\t}

\tfor _, tc := range cases {
\t\tt.Run(tc.name, func(t *testing.T) {
\t\t\tif got := Sum(tc.values); got != tc.want {
\t\t\t\tt.Fatalf("Sum(%v) = %d, want %d", tc.values, got, tc.want)
\t\t\t}
\t\t})
\t}
}
`,
  },
  {
    exerciseId: 'go-basics-word-count',
    exerciseVersion: 'v1',
    title: 'Word Frequency Map',
    summary: 'Count whitespace-separated tokens into a Go map safely.',
    instructions:
      'Complete CountWords in solution.go to return a non-nil map of lowercased or exact whitespace-separated words using strings.Fields.',
    runtime: 'go',
    entryPackage: '.',
    goModContent: 'module stackatlas.local/practice\n\ngo 1.24\n',
    starterSolutionContent: `package practice

import "strings"

// CountWords counts whitespace-separated tokens in input.
func CountWords(input string) map[string]int {
\tcounts := make(map[string]int)
\tfor _, word := range strings.Fields(input) {
\t\tcounts[word]++
\t}
\treturn counts
}
`,
    testFileContent: `package practice

import (
\t"reflect"
\t"testing"
)

func TestCountWords(t *testing.T) {
\tgot := CountWords("go test go run")
\twant := map[string]int{"go": 2, "test": 1, "run": 1}
\tif !reflect.DeepEqual(got, want) {
\t\tt.Fatalf("CountWords() = %v, want %v", got, want)
\t}
}
`,
  },
];

export function findPracticeExercise(exerciseId: string): PracticeExercise {
  return (
    GO_PRACTICE_EXERCISES.find((exercise) => exercise.exerciseId === exerciseId) ??
    GO_PRACTICE_EXERCISES[0]!
  );
}

export function buildSubmissionInput(
  exercise: PracticeExercise,
  solutionContent: string,
): CreateSubmissionInput {
  return {
    exerciseId: exercise.exerciseId,
    exerciseVersion: exercise.exerciseVersion,
    runtime: exercise.runtime,
    sourceFiles: [
      { path: 'go.mod', content: exercise.goModContent },
      { path: 'solution.go', content: solutionContent },
    ],
    graderSpec: {
      mode: 'go_test',
      entryPackage: exercise.entryPackage,
      testFiles: [{ path: 'solution_test.go', content: exercise.testFileContent }],
    },
  };
}
