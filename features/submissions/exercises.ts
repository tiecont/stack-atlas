import {
  DEFAULT_SUBMISSION_LIMITS,
  RUNTIME_TO_GRADER_MODE,
  type CatalogExercise,
  type CreateSubmissionInput,
  type PlaygroundRunInput,
  type SubmissionFile,
  type SubmissionRuntime,
} from '@/lib/api/client';

export const EXERCISE_TRACKS = [
  'Fundamentals',
  'Interfaces & Errors',
  'Concurrency',
  'Systems & Backend',
  'Polyglot & Data',
] as const;

export type ExerciseTrack = (typeof EXERCISE_TRACKS)[number];
export type ExerciseDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type PracticeExercise = {
  exerciseId: string;
  exerciseVersion: string;
  title: string;
  track: ExerciseTrack;
  difficulty: ExerciseDifficulty;
  estimatedMinutes: number;
  summary: string;
  instructions: string;
  hints: readonly string[];
  runtime: SubmissionRuntime;
  entryPackage: string;
  primaryFilename?: string;
  secondaryFilename?: string;
  testFilename?: string;
  goModContent: string;
  starterSolutionContent: string;
  testFileContent: string;
};

const BASE_GO_MOD = 'module stackatlas.local/practice\n\ngo 1.24\n';

export const GO_PRACTICE_EXERCISES: readonly PracticeExercise[] = [
  {
    exerciseId: 'go-basics-sum',
    exerciseVersion: 'v1',
    title: 'Slice Sum',
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 5,
    summary: 'Implement Sum(values []int) int without panicking on empty or nil slices.',
    instructions:
      'Complete Sum in solution.go so it returns the arithmetic sum of all integers in values and returns 0 when values is empty or nil.',
    hints: [
      'A `for _, v := range values` loop in Go safely performs zero iterations for both `nil` and empty slices.',
      'Initialize an accumulator `total := 0` before iterating so empty inputs return `0` without special cases.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

// Sum returns the sum of all integers in values.
func Sum(values []int) int {
\t// TODO: iterate over values and return their arithmetic sum (0 for nil/empty).
\t_ = values
\treturn 0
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
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    summary: 'Count whitespace-separated tokens into a Go map safely.',
    instructions:
      'Complete CountWords in solution.go to return a non-nil map of whitespace-separated words using strings.Fields.',
    hints: [
      'Always allocate maps with `make(map[string]int)` before writing keys to avoid nil-map panics.',
      '`strings.Fields(input)` splits on arbitrary runs of Unicode whitespace and returns an empty slice for blank strings.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "strings"

// CountWords counts whitespace-separated tokens in input.
func CountWords(input string) map[string]int {
\t_ = strings.Fields
\t// TODO: allocate a map and count occurrences of each whitespace-separated token.
\treturn make(map[string]int)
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
  {
    exerciseId: 'go-basics-reverse-words',
    exerciseVersion: 'v1',
    title: 'Reverse Words',
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    summary: 'Normalize whitespace and reverse word ordering cleanly.',
    instructions:
      'Implement ReverseWords(input string) string so it splits input on whitespace, reverses the word order, and joins them with single spaces.',
    hints: [
      'Use `strings.Fields(input)` to ignore leading, trailing, and repeated spaces.',
      'Swap words in place using two indices `left` and `right`, then return `strings.Join(words, " ")`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "strings"

// ReverseWords returns words in reverse order separated by single spaces.
func ReverseWords(input string) string {
\twords := strings.Fields(input)
\t// TODO: reverse words in place and join with single spaces.
\treturn strings.Join(words, " ")
}
`,
    testFileContent: `package practice

import "testing"

func TestReverseWords(t *testing.T) {
\tcases := []struct {
\t\tname  string
\t\tinput string
\t\twant  string
\t}{
\t\t{name: "empty", input: "   ", want: ""},
\t\t{name: "single", input: "golang", want: "golang"},
\t\t{name: "extra whitespace", input: "  build   systems   in go ", want: "go in systems build"},
\t}
\tfor _, tc := range cases {
\t\tt.Run(tc.name, func(t *testing.T) {
\t\t\tif got := ReverseWords(tc.input); got != tc.want {
\t\t\t\tt.Fatalf("ReverseWords(%q) = %q, want %q", tc.input, got, tc.want)
\t\t\t}
\t\t})
\t}
}
`,
  },
  {
    exerciseId: 'go-basics-dedupe',
    exerciseVersion: 'v1',
    title: 'Deduplicate Preserve Order',
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 10,
    summary: 'Generic slice deduplication preserving first-seen order.',
    instructions:
      'Implement Unique[T comparable](items []T) []T to return a new slice containing only the first occurrence of each element in its original order.',
    hints: [
      'Use a `seen := make(map[T]struct{}, len(items))` set to track previously encountered values in O(1) average time.',
      'Return a non-nil empty slice `[]T{}` (or `make([]T, 0, len(items))`) when `len(items) == 0` if callers expect non-nil.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

// Unique returns a new slice with duplicate items removed while preserving order.
func Unique[T comparable](items []T) []T {
\t// TODO: track seen elements and append first occurrences.
\treturn make([]T, 0)
}
`,
    testFileContent: `package practice

import (
\t"reflect"
\t"testing"
)

func TestUnique(t *testing.T) {
\tints := Unique([]int{4, 2, 4, 1, 2, 9})
\tif !reflect.DeepEqual(ints, []int{4, 2, 1, 9}) {
\t\tt.Fatalf("Unique(ints) = %v, want [4 2 1 9]", ints)
\t}

\tstrs := Unique([]string{"api", "db", "api", "cache"})
\tif !reflect.DeepEqual(strs, []string{"api", "db", "cache"}) {
\t\tt.Fatalf("Unique(strings) = %v, want [api db cache]", strs)
\t}

\tempty := Unique([]int(nil))
\tif len(empty) != 0 {
\t\tt.Fatalf("Unique(nil) length = %d, want 0", len(empty))
\t}
}
`,
  },
  {
    exerciseId: 'go-basics-fizzbuzz',
    exerciseVersion: 'v1',
    title: 'FizzBuzz Table',
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    summary: 'Generate deterministic FizzBuzz sequences with boundary validation.',
    instructions:
      'Implement FizzBuzz(n int) []string for 1..n. Multiples of 3 become "Fizz", multiples of 5 become "Buzz", multiples of 15 become "FizzBuzz", and other integers use strconv.Itoa. Return an empty slice if n <= 0.',
    hints: [
      'Check `n <= 0` first and return `[]string{}`.',
      'Preallocate `out := make([]string, 0, n)` and check `i%15 == 0` before checking 3 or 5.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "strconv"

// FizzBuzz produces FizzBuzz labels for 1..n.
func FizzBuzz(n int) []string {
\t_ = strconv.Itoa
\t// TODO: handle n <= 0 and populate 1..n.
\treturn []string{}
}
`,
    testFileContent: `package practice

import (
\t"reflect"
\t"testing"
)

func TestFizzBuzz(t *testing.T) {
\tif got := FizzBuzz(0); len(got) != 0 {
\t\tt.Fatalf("FizzBuzz(0) = %v, want empty", got)
\t}
\tif got := FizzBuzz(-3); len(got) != 0 {
\t\tt.Fatalf("FizzBuzz(-3) = %v, want empty", got)
\t}
\twant := []string{
\t\t"1", "2", "Fizz", "4", "Buzz",
\t\t"Fizz", "7", "8", "Fizz", "Buzz",
\t\t"11", "Fizz", "13", "14", "FizzBuzz",
\t}
\tif got := FizzBuzz(15); !reflect.DeepEqual(got, want) {
\t\tt.Fatalf("FizzBuzz(15) = %v, want %v", got, want)
\t}
}
`,
  },
  {
    exerciseId: 'go-errors-wrapping',
    exerciseVersion: 'v1',
    title: 'Custom Error Wrapping',
    track: 'Interfaces & Errors',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Implement structured error wrapping compatible with errors.Is and errors.As.',
    instructions:
      'Complete OpError (Error() and Unwrap() error) and LookupPort(service string, registry map[string]int) (int, error). Return a wrapped ErrServiceNotFound when missing and ErrInvalidPort when port <= 0 or > 65535.',
    hints: [
      'Implement `Unwrap() error { return e.Err }` on `*OpError` so `errors.Is` and `errors.As` traverse the error chain.',
      'Include the operation and service name in `OpError.Error()`, e.g., `fmt.Sprintf("%s %s: %v", e.Op, e.Service, e.Err)`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"errors"
\t"fmt"
)

var (
\tErrServiceNotFound = errors.New("service not found")
\tErrInvalidPort     = errors.New("invalid port")
)

type OpError struct {
\tOp      string
\tService string
\tErr     error
}

func (e *OpError) Error() string {
\t// TODO: format error message with Op, Service, and Err.
\treturn fmt.Sprintf("%s", e.Op)
}

func (e *OpError) Unwrap() error {
\t// TODO: return underlying error for errors.Is / errors.As.
\treturn nil
}

// LookupPort finds and validates a TCP port for service in registry.
func LookupPort(service string, registry map[string]int) (int, error) {
\t// TODO: check registry presence and validate port range 1..65535.
\treturn 0, nil
}
`,
    testFileContent: `package practice

import (
\t"errors"
\t"testing"
)

func TestLookupPort(t *testing.T) {
\treg := map[string]int{"api": 8080, "broken": 0, "high": 70000}

\tport, err := LookupPort("api", reg)
\tif err != nil || port != 8080 {
\t\tt.Fatalf("LookupPort(api) = (%d, %v), want (8080, nil)", port, err)
\t}

\t_, err = LookupPort("worker", reg)
\tif !errors.Is(err, ErrServiceNotFound) {
\t\tt.Fatalf("expected ErrServiceNotFound, got %v", err)
\t}
\tvar opErr *OpError
\tif !errors.As(err, &opErr) || opErr.Service != "worker" {
\t\tt.Fatalf("expected *OpError for worker, got %#v", opErr)
\t}

\tfor _, bad := range []string{"broken", "high"} {
\t\t_, err = LookupPort(bad, reg)
\t\tif !errors.Is(err, ErrInvalidPort) {
\t\t\tt.Fatalf("LookupPort(%s) error = %v, want ErrInvalidPort", bad, err)
\t\t}
\t}
}
`,
  },
  {
    exerciseId: 'go-cache-lru',
    exerciseVersion: 'v1',
    title: 'Bounded LRU Cache',
    track: 'Interfaces & Errors',
    difficulty: 'Intermediate',
    estimatedMinutes: 18,
    summary: 'Build an O(1) generic Least Recently Used cache using container/list.',
    instructions:
      'Complete LRUCache[K comparable, V any] with NewLRU, Get, Put, and Len. Reading or updating an existing key promotes it to most-recently-used; inserting past capacity evicts the least-recently-used entry.',
    hints: [
      'Store `*list.Element` pointers in `map[K]*list.Element` where each element holds a `{key K; value V}` struct.',
      'Use `l.MoveToFront(elem)` on hits and `l.Back()` + `l.Remove(back)` when exceeding capacity.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "container/list"

type lruEntry[K comparable, V any] struct {
\tkey   K
\tvalue V
}

type LRUCache[K comparable, V any] struct {
\tcapacity int
\titems    map[K]*list.Element
\torder    *list.List
}

func NewLRU[K comparable, V any](capacity int) *LRUCache[K, V] {
\tif capacity < 1 {
\t\tcapacity = 1
\t}
\treturn &LRUCache[K, V]{
\t\tcapacity: capacity,
\t\titems:    make(map[K]*list.Element, capacity),
\t\torder:    list.New(),
\t}
}

func (c *LRUCache[K, V]) Get(key K) (V, bool) {
\t// TODO: return value and promote entry to front.
\tvar zero V
\treturn zero, false
}

func (c *LRUCache[K, V]) Put(key K, value V) {
\t// TODO: update existing or insert new and evict least-recently-used if over capacity.
\t_ = lruEntry[K, V]{key: key, value: value}
}

func (c *LRUCache[K, V]) Len() int {
\treturn c.order.Len()
}
`,
    testFileContent: `package practice

import "testing"

func TestLRUCache(t *testing.T) {
\tcache := NewLRU[string, int](2)
\tcache.Put("a", 1)
\tcache.Put("b", 2)

\tif got, ok := cache.Get("a"); !ok || got != 1 {
\t\tt.Fatalf("Get(a) = (%d, %v), want (1, true)", got, ok)
\t}

\t// "b" is now least recently used and should be evicted when "c" is inserted.
\tcache.Put("c", 3)
\tif _, ok := cache.Get("b"); ok {
\t\tt.Fatalf("expected b to be evicted")
\t}

\tcache.Put("a", 10)
\tif got, ok := cache.Get("a"); !ok || got != 10 {
\t\tt.Fatalf("Get(a) after update = (%d, %v), want (10, true)", got, ok)
\t}
\tif cache.Len() != 2 {
\t\tt.Fatalf("Len() = %d, want 2", cache.Len())
\t}
}
`,
  },
  {
    exerciseId: 'go-retry-backoff',
    exerciseVersion: 'v1',
    title: 'Retry with Exponential Backoff',
    track: 'Interfaces & Errors',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Retry transient failures with exponential delays and context cancellation.',
    instructions:
      'Implement Retry(ctx context.Context, maxAttempts int, baseDelay time.Duration, fn func(context.Context) error) error. Stop immediately on nil error, context cancellation, or a PermanentError. Sleep delay doubles after each failure: baseDelay << attemptIndex.',
    hints: [
      'Define `type PermanentError struct { Err error }` (or check `errors.As`) so non-retryable errors exit immediately without sleeping.',
      'Use `select { case <-ctx.Done(): return ctx.Err(); case <-timer.C: }` for interruptible backoff sleeps.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"context"
\t"errors"
\t"time"
)

type PermanentError struct {
\tErr error
}

func (e *PermanentError) Error() string { return e.Err.Error() }
func (e *PermanentError) Unwrap() error { return e.Err }

// Retry invokes fn up to maxAttempts times with exponential backoff.
func Retry(
\tctx context.Context,
\tmaxAttempts int,
\tbaseDelay time.Duration,
\tfn func(context.Context) error,
) error {
\t_ = errors.As
\t// TODO: implement retry loop, permanent error short-circuit, and backoff sleep.
\treturn fn(ctx)
}
`,
    testFileContent: `package practice

import (
\t"context"
\t"errors"
\t"testing"
\t"time"
)

func TestRetrySuccessAfterFailures(t *testing.T) {
\tattempts := 0
\terr := Retry(context.Background(), 4, time.Millisecond, func(context.Context) error {
\t\tattempts++
\t\tif attempts < 3 {
\t\t\treturn errors.New("transient")
\t\t}
\t\treturn nil
\t})
\tif err != nil {
\t\tt.Fatalf("Retry() unexpected error: %v", err)
\t}
\tif attempts != 3 {
\t\tt.Fatalf("attempts = %d, want 3", attempts)
\t}
}

func TestRetryPermanentError(t *testing.T) {
\tattempts := 0
\troot := errors.New("bad input")
\terr := Retry(context.Background(), 5, time.Millisecond, func(context.Context) error {
\t\tattempts++
\t\treturn &PermanentError{Err: root}
\t})
\tif !errors.Is(err, root) {
\t\tt.Fatalf("expected root error, got %v", err)
\t}
\tif attempts != 1 {
\t\tt.Fatalf("permanent error retried %d times, want 1", attempts)
\t}
}

func TestRetryRespectsContextCancel(t *testing.T) {
\tctx, cancel := context.WithCancel(context.Background())
\tattempts := 0
\terr := Retry(ctx, 5, 50*time.Millisecond, func(context.Context) error {
\t\tattempts++
\t\tcancel()
\t\treturn errors.New("transient")
\t})
\tif !errors.Is(err, context.Canceled) {
\t\tt.Fatalf("expected context.Canceled, got %v", err)
\t}
}
`,
  },
  {
    exerciseId: 'go-semver-sort',
    exerciseVersion: 'v1',
    title: 'Semver Sort',
    track: 'Interfaces & Errors',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Parse and sort semantic versions (`vMAJOR.MINOR.PATCH`) cleanly.',
    instructions:
      'Implement ParseSemver(raw string) (Semver, error) and SortSemver(versions []string) ([]string, error). Accept optional leading "v", require three non-negative integer parts, and return a new sorted slice ascending.',
    hints: [
      'Trim an optional `"v"` prefix with `strings.TrimPrefix(raw, "v")`, then split by `"."` into 3 segments.',
      'Use `slices.SortFunc` or `sort.Slice` comparing Major, then Minor, then Patch without mutating the caller’s input slice.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"errors"
\t"strconv"
\t"strings"
)

type Semver struct {
\tMajor int
\tMinor int
\tPatch int
\tRaw   string
}

var ErrInvalidSemver = errors.New("invalid semantic version")

func ParseSemver(raw string) (Semver, error) {
\t_ = strconv.Atoi
\t_ = strings.TrimPrefix
\t// TODO: parse major.minor.patch with optional v prefix.
\treturn Semver{}, ErrInvalidSemver
}

func SortSemver(versions []string) ([]string, error) {
\t// TODO: parse all versions, sort ascending, and return raw strings.
\treturn nil, ErrInvalidSemver
}
`,
    testFileContent: `package practice

import (
\t"reflect"
\t"testing"
)

func TestSortSemver(t *testing.T) {
\tgot, err := SortSemver([]string{"v1.10.0", "1.2.1", "v1.2.0", "2.0.0", "v0.9.4"})
\tif err != nil {
\t\tt.Fatalf("SortSemver() unexpected error: %v", err)
\t}
\twant := []string{"v0.9.4", "v1.2.0", "1.2.1", "v1.10.0", "2.0.0"}
\tif !reflect.DeepEqual(got, want) {
\t\tt.Fatalf("SortSemver() = %v, want %v", got, want)
\t}

\tif _, err := SortSemver([]string{"v1.2"}); err == nil {
\t\tt.Fatalf("expected error for invalid semver")
\t}
}
`,
  },
  {
    exerciseId: 'go-context-timeout',
    exerciseVersion: 'v1',
    title: 'Context Cancellation Timeout',
    track: 'Concurrency',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Enforce strict context deadlines without leaking goroutines.',
    instructions:
      'Implement FetchWithTimeout(ctx context.Context, timeout time.Duration, work func(context.Context) (string, error)) (string, error). Derive a timeout context, run work in a goroutine with a buffered result channel (size 1) so cancelled senders never leak, and return ctx.Err() if deadline expires first.',
    hints: [
      'Always `defer cancel()` right after `context.WithTimeout(ctx, timeout)`.',
      'Make the result channel buffered (`make(chan result, 1)`) so the worker goroutine can exit even if the caller returns early on `<-tCtx.Done()`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"context"
\t"time"
)

// FetchWithTimeout runs work bounded by timeout and ctx cancellation.
func FetchWithTimeout(
\tctx context.Context,
\ttimeout time.Duration,
\twork func(context.Context) (string, error),
) (string, error) {
\t// TODO: derive timeout context, run work concurrently without goroutine leaks.
\treturn work(ctx)
}
`,
    testFileContent: `package practice

import (
\t"context"
\t"errors"
\t"testing"
\t"time"
)

func TestFetchWithTimeout(t *testing.T) {
\tgot, err := FetchWithTimeout(context.Background(), 50*time.Millisecond, func(context.Context) (string, error) {
\t\treturn "ready", nil
\t})
\tif err != nil || got != "ready" {
\t\tt.Fatalf("fast work = (%q, %v), want (ready, nil)", got, err)
\t}

\t_, err = FetchWithTimeout(context.Background(), 10*time.Millisecond, func(c context.Context) (string, error) {
\t\ttime.Sleep(60 * time.Millisecond)
\t\treturn "late", nil
\t})
\tif !errors.Is(err, context.DeadlineExceeded) {
\t\tt.Fatalf("slow work error = %v, want DeadlineExceeded", err)
\t}
}
`,
  },
  {
    exerciseId: 'go-worker-pool',
    exerciseVersion: 'v1',
    title: 'Worker Pool Fan-Out',
    track: 'Concurrency',
    difficulty: 'Intermediate',
    estimatedMinutes: 18,
    summary: 'Process tasks across bounded workers while preserving output order.',
    instructions:
      'Implement ProcessPool[T any, R any](ctx context.Context, workers int, items []T, fn func(context.Context, T) (R, error)) ([]R, error). Run at most workers goroutines concurrently, preserve result index order, and abort cleanly if any item returns an error.',
    hints: [
      'Send `(index, value)` jobs over a channel, or use an `atomic.Int64` work index cursor so workers pull items in O(1) without extra allocations.',
      'Create a derived `ctx, cancel := context.WithCancel(ctx)` and call `cancel()` when the first worker sees an error.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"context"
\t"sync"
)

// ProcessPool executes fn over items using at most workers goroutines, preserving order.
func ProcessPool[T any, R any](
\tctx context.Context,
\tworkers int,
\titems []T,
\tfn func(context.Context, T) (R, error),
) ([]R, error) {
\tvar _ sync.WaitGroup
\t_ = fn
\t_ = workers
\t// TODO: distribute work across bounded workers and preserve item order.
\treturn make([]R, len(items)), ctx.Err()
}
`,
    testFileContent: `package practice

import (
\t"context"
\t"errors"
\t"reflect"
\t"sync/atomic"
\t"testing"
\t"time"
)

func TestProcessPool(t *testing.T) {
\tvar active atomic.Int32
\tvar peak atomic.Int32
\titems := []int{1, 2, 3, 4, 5, 6}

\tgot, err := ProcessPool(context.Background(), 2, items, func(_ context.Context, v int) (int, error) {
\t\tcur := active.Add(1)
\t\tfor {
\t\t\tp := peak.Load()
\t\t\tif cur <= p || peak.CompareAndSwap(p, cur) {
\t\t\t\tbreak
\t\t\t}
\t\t}
\t\ttime.Sleep(3 * time.Millisecond)
\t\tactive.Add(-1)
\t\treturn v * v, nil
\t})
\tif err != nil {
\t\tt.Fatalf("ProcessPool() unexpected error: %v", err)
\t}
\twant := []int{1, 4, 9, 16, 25, 36}
\tif !reflect.DeepEqual(got, want) {
\t\tt.Fatalf("ProcessPool() = %v, want %v", got, want)
\t}
\tif peak.Load() > 2 {
\t\tt.Fatalf("concurrency peak = %d, want <= 2", peak.Load())
\t}

\tboom := errors.New("boom")
\t_, err = ProcessPool(context.Background(), 2, items, func(_ context.Context, v int) (int, error) {
\t\tif v == 3 {
\t\t\treturn 0, boom
\t\t}
\t\treturn v, nil
\t})
\tif !errors.Is(err, boom) {
\t\tt.Fatalf("expected boom error, got %v", err)
\t}
}
`,
  },
  {
    exerciseId: 'go-rate-limiter',
    exerciseVersion: 'v1',
    title: 'Rate Limiter Token Bucket',
    track: 'Concurrency',
    difficulty: 'Advanced',
    estimatedMinutes: 20,
    summary: 'Thread-safe token bucket limiter with injectable clock for deterministic tests.',
    instructions:
      'Complete TokenBucket (NewTokenBucket and Allow() bool) protected by sync.Mutex. Refill tokens lazily based on elapsed time from the injected now() clock, capped at burst, and consume 1 token when >= 1.0 is available.',
    hints: [
      'Compute `elapsed := now.Sub(b.last).Seconds()` under mutex lock and add `elapsed * b.ratePerSec` clamped to `float64(b.burst)`.',
      'If `b.tokens >= 1.0`, subtract `1.0` and return `true`; otherwise return `false`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"sync"
\t"time"
)

type TokenBucket struct {
\tmu         sync.Mutex
\tratePerSec float64
\tburst      float64
\ttokens     float64
\tlast       time.Time
\tnow        func() time.Time
}

func NewTokenBucket(ratePerSec float64, burst int, now func() time.Time) *TokenBucket {
\tif now == nil {
\t\tnow = time.Now
\t}
\tif burst < 1 {
\t\tburst = 1
\t}
\treturn &TokenBucket{
\t\tratePerSec: ratePerSec,
\t\tburst:      float64(burst),
\t\ttokens:     float64(burst),
\t\tlast:       now(),
\t\tnow:        now,
\t}
}

// Allow consumes one token if available after refilling elapsed tokens.
func (b *TokenBucket) Allow() bool {
\t// TODO: lock mutex, refill tokens based on elapsed time, clamp to burst, consume 1.
\treturn false
}
`,
    testFileContent: `package practice

import (
\t"testing"
\t"time"
)

func TestTokenBucket(t *testing.T) {
\tcurrent := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
\tbucket := NewTokenBucket(2, 3, func() time.Time { return current })

\tfor i := 0; i < 3; i++ {
\t\tif !bucket.Allow() {
\t\t\tt.Fatalf("expected burst token %d to succeed", i+1)
\t\t}
\t}
\tif bucket.Allow() {
\t\tt.Fatalf("expected 4th immediate token to be rejected")
\t}

\tcurrent = current.Add(600 * time.Millisecond) // +1.2 tokens
\tif !bucket.Allow() {
\t\tt.Fatalf("expected 1 refilled token to succeed")
\t}
\tif bucket.Allow() {
\t\tt.Fatalf("expected second token before 1s to be rejected")
\t}

\tcurrent = current.Add(5 * time.Second) // capped at burst=3
\tfor i := 0; i < 3; i++ {
\t\tif !bucket.Allow() {
\t\t\tt.Fatalf("expected capped burst token %d to succeed", i+1)
\t\t}
\t}
\tif bucket.Allow() {
\t\tt.Fatalf("expected burst cap to prevent >3 tokens")
\t}
}
`,
  },
  {
    exerciseId: 'go-ring-buffer',
    exerciseVersion: 'v1',
    title: 'Ring Buffer',
    track: 'Concurrency',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Bounded circular queue with O(1) push/pop and overwrite policy.',
    instructions:
      'Implement a fixed-capacity generic RingBuffer[T any] with Push(v T), Pop() (T, bool), and Len() int. When full, Push overwrites the oldest element and advances the read cursor.',
    hints: [
      'Track `head` (read index), `count` (number of stored items), and compute write index as `(head + count) % cap`.',
      'When `count == len(buf)`, writing to `head` and advancing `head = (head + 1) % cap` overwrites the oldest value cleanly.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

type RingBuffer[T any] struct {
\tdata  []T
\thead  int
\tcount int
}

func NewRingBuffer[T any](capacity int) *RingBuffer[T] {
\tif capacity < 1 {
\t\tcapacity = 1
\t}
\treturn &RingBuffer[T]{data: make([]T, capacity)}
}

func (r *RingBuffer[T]) Push(value T) {
\t// TODO: write value at tail and advance head when overwriting oldest entry.
\t_ = value
}

func (r *RingBuffer[T]) Pop() (T, bool) {
\t// TODO: read oldest item if count > 0.
\tvar zero T
\treturn zero, false
}

func (r *RingBuffer[T]) Len() int {
\treturn r.count
}
`,
    testFileContent: `package practice

import "testing"

func TestRingBuffer(t *testing.T) {
\trb := NewRingBuffer[string](3)
\tif _, ok := rb.Pop(); ok {
\t\tt.Fatalf("expected empty Pop to return false")
\t}

\trb.Push("a")
\trb.Push("b")
\trb.Push("c")
\trb.Push("d") // overwrites "a"

\tif rb.Len() != 3 {
\t\tt.Fatalf("Len() = %d, want 3", rb.Len())
\t}

\twant := []string{"b", "c", "d"}
\tfor _, expected := range want {
\t\tgot, ok := rb.Pop()
\t\tif !ok || got != expected {
\t\t\tt.Fatalf("Pop() = (%q, %v), want (%q, true)", got, ok, expected)
\t\t}
\t}
\tif rb.Len() != 0 {
\t\tt.Fatalf("Len() after drain = %d, want 0", rb.Len())
\t}
}
`,
  },
  {
    exerciseId: 'go-http-middleware',
    exerciseVersion: 'v1',
    title: 'Middleware Chain',
    track: 'Systems & Backend',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Compose net/http middleware in predictable outer-to-inner execution order.',
    instructions:
      'Implement Chain(h http.Handler, middlewares ...Middleware) http.Handler and RequestIDMiddleware(headerName string) Middleware. Chain must apply middlewares[0] as the outermost wrapper; RequestIDMiddleware sets the header on the response if missing from the request (using "req-generated") or echoes the incoming header.',
    hints: [
      'Iterate backwards from `len(middlewares) - 1` down to `0` wrapping `h = middlewares[i](h)` so `middlewares[0]` runs first.',
      'In `RequestIDMiddleware`, read `id := r.Header.Get(headerName)` and if empty use `"req-generated"`, then call `w.Header().Set(headerName, id)` before `next.ServeHTTP`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "net/http"

type Middleware func(http.Handler) http.Handler

// Chain wraps h so middlewares[0] runs outermost.
func Chain(h http.Handler, middlewares ...Middleware) http.Handler {
\t// TODO: compose middlewares in reverse order.
\treturn h
}

// RequestIDMiddleware propagates or generates a request ID response header.
func RequestIDMiddleware(headerName string) Middleware {
\treturn func(next http.Handler) http.Handler {
\t\treturn http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
\t\t\t// TODO: read or default headerName and write it to w.Header().
\t\t\tnext.ServeHTTP(w, r)
\t\t})
\t}
}
`,
    testFileContent: `package practice

import (
\t"net/http"
\t"net/http/httptest"
\t"testing"
)

func TestMiddlewareChain(t *testing.T) {
\tvar trace string
\trecord := func(tag string) Middleware {
\t\treturn func(next http.Handler) http.Handler {
\t\t\treturn http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
\t\t\t\ttrace += tag + ">"
\t\t\t\tnext.ServeHTTP(w, r)
\t\t\t\ttrace += "<" + tag
\t\t\t})
\t\t}
\t}

\tbase := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
\t\ttrace += "H"
\t\tw.WriteHeader(http.StatusOK)
\t})

\th := Chain(base, RequestIDMiddleware("X-Request-Id"), record("A"), record("B"))

\trec1 := httptest.NewRecorder()
\treq1 := httptest.NewRequest(http.MethodGet, "/ping", nil)
\th.ServeHTTP(rec1, req1)
\tif trace != "A>B>H<B<A" {
\t\tt.Fatalf("execution order = %q, want A>B>H<B<A", trace)
\t}
\tif rec1.Header().Get("X-Request-Id") != "req-generated" {
\t\tt.Fatalf("missing generated X-Request-Id header")
\t}

\trec2 := httptest.NewRecorder()
\treq2 := httptest.NewRequest(http.MethodGet, "/ping", nil)
\treq2.Header.Set("X-Request-Id", "abc-123")
\th.ServeHTTP(rec2, req2)
\tif rec2.Header().Get("X-Request-Id") != "abc-123" {
\t\tt.Fatalf("X-Request-Id = %q, want abc-123", rec2.Header().Get("X-Request-Id"))
\t}
}
`,
  },
  {
    exerciseId: 'go-http-health-router',
    exerciseVersion: 'v1',
    title: 'HTTP Health Router',
    track: 'Systems & Backend',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Implement Kubernetes-style /health/live and /health/ready JSON endpoints.',
    instructions:
      'Complete NewHealthHandler(readyCheck func() bool) http.Handler. Serve GET /health/live with 200 {"status":"ok"}, and GET /health/ready with 200 {"status":"ready"} when readyCheck() returns true or 503 {"status":"unavailable"} when false. Reject non-GET methods with 405.',
    hints: [
      'Use `http.NewServeMux()` with Go 1.22+ method patterns like `"GET /health/live"` or inspect `r.Method != http.MethodGet`.',
      'Always set `w.Header().Set("Content-Type", "application/json")` before `w.WriteHeader(status)` and `json.NewEncoder(w).Encode(...)`.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"encoding/json"
\t"net/http"
)

// NewHealthHandler returns a handler exposing /health/live and /health/ready.
func NewHealthHandler(readyCheck func() bool) http.Handler {
\tmux := http.NewServeMux()
\t_ = json.NewEncoder
\t_ = readyCheck
\t// TODO: register /health/live and /health/ready routes with JSON payloads.
\treturn mux
}
`,
    testFileContent: `package practice

import (
\t"encoding/json"
\t"net/http"
\t"net/http/httptest"
\t"testing"
)

func TestHealthHandler(t *testing.T) {
\tready := false
\th := NewHealthHandler(func() bool { return ready })

\trecLive := httptest.NewRecorder()
\th.ServeHTTP(recLive, httptest.NewRequest(http.MethodGet, "/health/live", nil))
\tif recLive.Code != http.StatusOK {
\t\tt.Fatalf("/health/live status = %d, want 200", recLive.Code)
\t}

\trecNotReady := httptest.NewRecorder()
\th.ServeHTTP(recNotReady, httptest.NewRequest(http.MethodGet, "/health/ready", nil))
\tif recNotReady.Code != http.StatusServiceUnavailable {
\t\tt.Fatalf("not-ready status = %d, want 503", recNotReady.Code)
\t}

\tready = true
\trecReady := httptest.NewRecorder()
\th.ServeHTTP(recReady, httptest.NewRequest(http.MethodGet, "/health/ready", nil))
\tif recReady.Code != http.StatusOK {
\t\tt.Fatalf("ready status = %d, want 200", recReady.Code)
\t}
\tvar payload map[string]string
\tif err := json.Unmarshal(recReady.Body.Bytes(), &payload); err != nil || payload["status"] != "ready" {
\t\tt.Fatalf("ready payload = %v (err=%v), want status=ready", payload, err)
\t}

\trecMethod := httptest.NewRecorder()
\th.ServeHTTP(recMethod, httptest.NewRequest(http.MethodPost, "/health/live", nil))
\tif recMethod.Code != http.StatusMethodNotAllowed {
\t\tt.Fatalf("POST /health/live status = %d, want 405", recMethod.Code)
\t}
}
`,
  },
  {
    exerciseId: 'go-config-env-parser',
    exerciseVersion: 'v1',
    title: 'Config Env Parser',
    track: 'Systems & Backend',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Parse and validate typed runtime configuration from an environment lookup map.',
    instructions:
      'Implement LoadConfig(lookup func(string) (string, bool)) (ServiceConfig, error). Parse APP_PORT (default 8080, valid 1..65535), APP_TIMEOUT (default 5s via time.ParseDuration, must be > 0), and APP_DEBUG (default false via strconv.ParseBool).',
    hints: [
      'Trim surrounding whitespace on looked-up values and treat empty strings the same as unset defaults.',
      'Return descriptive errors when `strconv.Atoi`, `time.ParseDuration`, or `strconv.ParseBool` fails or ranges are invalid.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"strconv"
\t"strings"
\t"time"
)

type ServiceConfig struct {
\tPort    int
\tTimeout time.Duration
\tDebug   bool
}

// LoadConfig parses ServiceConfig from an environment lookup function.
func LoadConfig(lookup func(string) (string, bool)) (ServiceConfig, error) {
\t_ = strconv.Atoi
\t_ = strings.TrimSpace
\t// TODO: apply defaults and validate APP_PORT, APP_TIMEOUT, APP_DEBUG.
\treturn ServiceConfig{}, nil
}
`,
    testFileContent: `package practice

import (
\t"testing"
\t"time"
)

func mapLookup(env map[string]string) func(string) (string, bool) {
\treturn func(key string) (string, bool) {
\t\tv, ok := env[key]
\t\treturn v, ok
\t}
}

func TestLoadConfig(t *testing.T) {
\tcfg, err := LoadConfig(mapLookup(map[string]string{}))
\tif err != nil {
\t\tt.Fatalf("defaults error: %v", err)
\t}
\tif cfg.Port != 8080 || cfg.Timeout != 5*time.Second || cfg.Debug {
\t\tt.Fatalf("unexpected defaults: %+v", cfg)
\t}

\tcfg, err = LoadConfig(mapLookup(map[string]string{
\t\t"APP_PORT":    " 9090 ",
\t\t"APP_TIMEOUT": "250ms",
\t\t"APP_DEBUG":   "true",
\t}))
\tif err != nil {
\t\tt.Fatalf("custom env error: %v", err)
\t}
\tif cfg.Port != 9090 || cfg.Timeout != 250*time.Millisecond || !cfg.Debug {
\t\tt.Fatalf("unexpected custom config: %+v", cfg)
\t}

\tfor _, bad := range []map[string]string{
\t\t{"APP_PORT": "0"},
\t\t{"APP_TIMEOUT": "-1s"},
\t\t{"APP_DEBUG": "maybe"},
\t} {
\t\tif _, err := LoadConfig(mapLookup(bad)); err == nil {
\t\t\tt.Fatalf("expected error for invalid env %v", bad)
\t\t}
\t}
}
`,
  },
  {
    exerciseId: 'go-json-schema-validator',
    exerciseVersion: 'v1',
    title: 'JSON Schema Validator',
    track: 'Systems & Backend',
    difficulty: 'Advanced',
    estimatedMinutes: 20,
    summary: 'Decode and validate strict API request payloads with DisallowUnknownFields.',
    instructions:
      'Implement DecodeCreateUser(raw []byte) (CreateUserRequest, error). Reject unknown JSON fields, trailing tokens, empty Name, invalid Email (must contain "@" with non-empty local and domain parts), and Age outside 13..130.',
    hints: [
      'Use `dec := json.NewDecoder(bytes.NewReader(raw))` and call `dec.DisallowUnknownFields()`.',
      'After `dec.Decode(&req)`, check `if dec.More()` or attempt a second `Decode` expecting `io.EOF` so trailing JSON objects are rejected.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import (
\t"bytes"
\t"encoding/json"
\t"errors"
\t"io"
\t"strings"
)

type CreateUserRequest struct {
\tName  string \`json:"name"\`
\tEmail string \`json:"email"\`
\tAge   int    \`json:"age"\`
}

var ErrValidation = errors.New("invalid request payload")

// DecodeCreateUser strictly decodes and validates a CreateUserRequest JSON payload.
func DecodeCreateUser(raw []byte) (CreateUserRequest, error) {
\t_ = bytes.NewReader
\t_ = json.NewDecoder
\t_ = io.EOF
\t_ = strings.Contains
\t// TODO: reject unknown fields, trailing bytes, and invalid field constraints.
\treturn CreateUserRequest{}, ErrValidation
}
`,
    testFileContent: `package practice

import "testing"

func TestDecodeCreateUser(t *testing.T) {
\tvalid := []byte(\`{"name":"Ada Lovelace","email":"ada@example.com","age":28}\`)
\treq, err := DecodeCreateUser(valid)
\tif err != nil || req.Name != "Ada Lovelace" {
\t\tt.Fatalf("valid payload failed: %+v, err=%v", req, err)
\t}

\tinvalidPayloads := []string{
\t\t\`{"name":"Ada","email":"ada@example.com","age":28,"admin":true}\`,
\t\t\`{"name":"Ada","email":"ada@example.com","age":28}{"extra":1}\`,
\t\t\`{"name":"  ","email":"ada@example.com","age":28}\`,
\t\t\`{"name":"Ada","email":"not-an-email","age":28}\`,
\t\t\`{"name":"Ada","email":"ada@example.com","age":10}\`,
\t}
\tfor _, payload := range invalidPayloads {
\t\tif _, err := DecodeCreateUser([]byte(payload)); err == nil {
\t\t\tt.Fatalf("expected error for invalid payload %s", payload)
\t\t}
\t}
}
`,
  },
  {
    exerciseId: 'go-audit-redactor',
    exerciseVersion: 'v1',
    title: 'Structured Audit Redactor',
    track: 'Systems & Backend',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary:
      'Recursively redact sensitive keys from structured audit maps without mutating inputs.',
    instructions:
      'Implement RedactAudit(record map[string]any) map[string]any. Return a deep-copied map where keys matching (case-insensitively) "password", "token", "secret", "authorization", or "api_key" have their values replaced with "[REDACTED]", including inside nested map[string]any and []any slices.',
    hints: [
      'Normalize keys with `strings.ToLower(strings.TrimSpace(k))` before checking the sensitive-key set.',
      'Write a recursive helper `redactValue(v any) any` that clones `map[string]any` and `[]any` so callers’ original maps remain untouched.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: BASE_GO_MOD,
    starterSolutionContent: `package practice

import "strings"

const RedactedValue = "[REDACTED]"

// RedactAudit clones record and masks sensitive fields recursively.
func RedactAudit(record map[string]any) map[string]any {
\t_ = strings.ToLower
\t// TODO: clone record and redact sensitive keys recursively.
\treturn make(map[string]any)
}
`,
    testFileContent: `package practice

import "testing"

func TestRedactAudit(t *testing.T) {
\tinput := map[string]any{
\t\t"actor":         "alice",
\t\t"Authorization": "Bearer topsecret",
\t\t"meta": map[string]any{
\t\t\t"api_key": "sk_live_123",
\t\t\t"region":  "us-east-1",
\t\t},
\t\t"events": []any{
\t\t\tmap[string]any{"token": "tok_999", "ok": true},
\t\t},
\t}

\tout := RedactAudit(input)
\tif out["Authorization"] != RedactedValue {
\t\tt.Fatalf("Authorization = %v, want %s", out["Authorization"], RedactedValue)
\t}
\tmeta := out["meta"].(map[string]any)
\tif meta["api_key"] != RedactedValue || meta["region"] != "us-east-1" {
\t\tt.Fatalf("unexpected nested meta: %v", meta)
\t}
\tevent := out["events"].([]any)[0].(map[string]any)
\tif event["token"] != RedactedValue || event["ok"] != true {
\t\tt.Fatalf("unexpected slice event: %v", event)
\t}
      \tif input["Authorization"] != "Bearer topsecret" {
\t\tt.Fatalf("original input map was mutated")
\t}
}
`,
  },
  {
    exerciseId: 'go-two-sum',
    exerciseVersion: '1.0.0',
    title: 'Two Sum',
    track: 'Fundamentals',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    summary: 'Return indices of the two numbers that add up to target in O(n) time.',
    instructions:
      'Implement TwoSum(nums []int, target int) []int returning the two 0-based indices whose values sum to target, or nil if none exist.',
    hints: [
      'Store previously visited `value -> index` pairs in a map so each lookup is O(1).',
      'Check `target - num` before inserting `num` so an element is never paired with itself.',
    ],
    runtime: 'go',
    entryPackage: '.',
    goModContent: 'module stackatlas.local/exercise\n\ngo 1.22\n',
    starterSolutionContent: `package exercise

func TwoSum(nums []int, target int) []int {
\t// TODO: find two indices adding up to target in O(n) time.
\treturn nil
}
`,
    testFileContent: `package exercise

import (
\t"reflect"
\t"testing"
)

func TestTwoSum(t *testing.T) {
\tgot := TwoSum([]int{2, 7, 11, 15}, 9)
\twant := []int{0, 1}
\tif !reflect.DeepEqual(got, want) {
\t\tt.Fatalf("got %v, want %v", got, want)
\t}
}
`,
  },
];

export const MULTI_RUNTIME_EXERCISES: readonly PracticeExercise[] = [
  {
    exerciseId: 'py-rate-window',
    exerciseVersion: 'v1',
    title: 'Sliding Window Rate Limiter',
    track: 'Polyglot & Data',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Implement a per-key sliding-window rate limiter using collections.deque.',
    instructions:
      'Implement SlidingWindowLimiter(max_requests: int, window_seconds: float) with allow(key: str, now: float) -> bool. Evict timestamps <= now - window_seconds before checking capacity.',
    hints: [
      'Store a `collections.deque()` per key and pop timestamps from the left while `dq[0] <= now - self.window_seconds`.',
      'Append `now` and return `True` only when `len(dq) < self.max_requests`.',
    ],
    runtime: 'python',
    entryPackage: '.',
    primaryFilename: 'solution.py',
    testFilename: 'test_solution.py',
    goModContent: '',
    starterSolutionContent: `from collections import deque


class SlidingWindowLimiter:
    def __init__(self, max_requests: int, window_seconds: float) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = {}

    def allow(self, key: str, now: float) -> bool:
        # TODO: evict expired entries and enforce max_requests within window_seconds.
        return False
`,
    testFileContent: `import unittest
from solution import SlidingWindowLimiter


class TestSlidingWindowLimiter(unittest.TestCase):
    def test_enforces_quota_and_recovers(self) -> None:
        limiter = SlidingWindowLimiter(2, 10.0)
        self.assertTrue(limiter.allow("ip:1", 100.0))
        self.assertTrue(limiter.allow("ip:1", 104.0))
        self.assertFalse(limiter.allow("ip:1", 105.0))
        self.assertTrue(limiter.allow("ip:1", 110.0))


if __name__ == "__main__":
    unittest.main()
`,
  },
  {
    exerciseId: 'py-log-aggregator',
    exerciseVersion: 'v1',
    title: 'Structured Log Error Aggregator',
    track: 'Polyglot & Data',
    difficulty: 'Beginner',
    estimatedMinutes: 10,
    summary: 'Parse JSONL access logs and summarize 5xx error counts per service.',
    instructions:
      'Implement summarize_errors(lines: list[str]) -> dict[str, int] counting records with status >= 500 per "service" field while skipping malformed JSON lines safely.',
    hints: [
      'Wrap `json.loads(line)` in `try/except ValueError` so corrupted lines are ignored.',
      'Check `isinstance(row, dict)` and `isinstance(row.get("status"), int) and row["status"] >= 500`.',
    ],
    runtime: 'python',
    entryPackage: '.',
    primaryFilename: 'solution.py',
    testFilename: 'test_solution.py',
    goModContent: '',
    starterSolutionContent: `import json


def summarize_errors(lines: list[str]) -> dict[str, int]:
    # TODO: count 5xx responses per service while skipping malformed JSON lines.
    _ = json.loads
    return {}
`,
    testFileContent: `import unittest
from solution import summarize_errors


class TestLogAggregator(unittest.TestCase):
    def test_counts_5xx_and_ignores_corrupt_lines(self) -> None:
        logs = [
            '{"service":"api","status":503}',
            'not-json',
            '{"service":"api","status":200}',
            '{"service":"billing","status":500}',
            '{"service":"api","status":502}',
        ]
        self.assertEqual(summarize_errors(logs), {"api": 2, "billing": 1})


if __name__ == "__main__":
    unittest.main()
`,
  },
  {
    exerciseId: 'js-async-pool',
    exerciseVersion: 'v1',
    title: 'Bounded Async Concurrency Pool',
    track: 'Polyglot & Data',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Execute async worker tasks with bounded parallelism while preserving result order.',
    instructions:
      'Export async function runPool(items, concurrency, worker) in solution.mjs running at most `concurrency` promises simultaneously and resolving results in original index order.',
    hints: [
      'Share an integer `nextIndex = 0` cursor across `Math.min(concurrency, items.length)` async worker loops.',
      'Store each resolved value into `results[index]` to preserve input order.',
    ],
    runtime: 'javascript',
    entryPackage: '.',
    primaryFilename: 'solution.mjs',
    testFilename: 'solution.test.mjs',
    goModContent: '',
    starterSolutionContent: `export async function runPool(items, concurrency, worker) {
  // TODO: run worker over items with at most \`concurrency\` active promises, preserving order.
  void concurrency;
  void worker;
  return new Array(items.length);
}
`,
    testFileContent: `import test from 'node:test';
import assert from 'node:assert/strict';
import { runPool } from './solution.mjs';

test('runPool preserves order and bounds concurrency', async () => {
  let active = 0;
  let peak = 0;
  const out = await runPool([1, 2, 3, 4, 5], 2, async (n) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active -= 1;
    return n * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50]);
  assert.ok(peak <= 2);
});
`,
  },
  {
    exerciseId: 'js-circuit-breaker',
    exerciseVersion: 'v1',
    title: 'State-Machine Circuit Breaker',
    track: 'Polyglot & Data',
    difficulty: 'Advanced',
    estimatedMinutes: 18,
    summary: 'Protect downstream dependencies with CLOSED -> OPEN -> HALF_OPEN state transitions.',
    instructions:
      'Export class CircuitBreaker({ failureThreshold, cooldownMs, now }) with async execute(fn) and get state(). Open after failureThreshold consecutive failures, fast-fail while cooldown has not elapsed, and transition to HALF_OPEN after cooldown.',
    hints: [
      'Track `failures`, `openedAt`, and `state` (`CLOSED`, `OPEN`, `HALF_OPEN`).',
      'Reset `failures = 0` and return to `CLOSED` once a `HALF_OPEN` probe succeeds.',
    ],
    runtime: 'javascript',
    entryPackage: '.',
    primaryFilename: 'solution.mjs',
    testFilename: 'solution.test.mjs',
    goModContent: '',
    starterSolutionContent: `export class CircuitBreaker {
  constructor({ failureThreshold = 3, cooldownMs = 1000, now = () => Date.now() } = {}) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.now = now;
    this._state = 'CLOSED';
  }

  get state() {
    return this._state;
  }

  async execute(fn) {
    // TODO: enforce CLOSED / OPEN / HALF_OPEN transitions.
    return fn();
  }
}
`,
    testFileContent: `import test from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker } from './solution.mjs';

test('CircuitBreaker opens on threshold and recovers after cooldown', async () => {
  let clock = 1000;
  const cb = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 500, now: () => clock });
  await assert.rejects(() => cb.execute(async () => { throw new Error('boom'); }));
  await assert.rejects(() => cb.execute(async () => { throw new Error('boom'); }));
  assert.equal(cb.state, 'OPEN');
  await assert.rejects(() => cb.execute(async () => 'blocked'), /open/i);
  clock += 600;
  const res = await cb.execute(async () => 'ok');
  assert.equal(res, 'ok');
  assert.equal(cb.state, 'CLOSED');
});
`,
  },
  {
    exerciseId: 'sql-cohort-retention',
    exerciseVersion: 'v1',
    title: 'Active User Cohort Retention',
    track: 'Polyglot & Data',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Compute returning users per signup month using SQL CTEs and joins.',
    instructions:
      'Write a SQL query in solution.sql returning columns (cohort_month, active_users) ordered by cohort_month ASC counting distinct users who have at least one event strictly after their signup month.',
    hints: [
      "Use `strftime('%Y-%m', signup_date)` to bucket signup cohorts in SQLite.",
      "Join `users` to `events` where `strftime('%Y-%m', event_date) > strftime('%Y-%m', signup_date)`.",
    ],
    runtime: 'sql',
    entryPackage: '.',
    primaryFilename: 'solution.sql',
    secondaryFilename: 'schema.sql',
    testFilename: 'assertions.json',
    goModContent: `CREATE TABLE users (id INTEGER PRIMARY KEY, signup_date TEXT NOT NULL);
CREATE TABLE events (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, event_date TEXT NOT NULL);
INSERT INTO users VALUES (1, '2026-01-05'), (2, '2026-01-10'), (3, '2026-02-02');
INSERT INTO events VALUES
  (10, 1, '2026-01-06'),
  (11, 1, '2026-02-14'),
  (12, 2, '2026-01-20'),
  (13, 3, '2026-03-01');
`,
    starterSolutionContent: `-- Return (cohort_month, active_users) ordered by cohort_month ASC.
-- Tables: users(id, signup_date), events(id, user_id, event_date)
SELECT '' AS cohort_month, 0 AS active_users WHERE 1 = 0;
`,
    testFileContent: JSON.stringify(
      {
        assertions: [
          {
            name: 'cohort_retention_counts',
            expected_columns: ['cohort_month', 'active_users'],
            expected_rows: [
              { cohort_month: '2026-01', active_users: 1 },
              { cohort_month: '2026-02', active_users: 1 },
            ],
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    exerciseId: 'sql-top-k-per-group',
    exerciseVersion: 'v1',
    title: 'Top-2 Revenue Per Region',
    track: 'Polyglot & Data',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Rank top accounts per region with SQL window functions (DENSE_RANK / ROW_NUMBER).',
    instructions:
      'Write a SQL query in solution.sql returning (region, account_name, revenue) for the top 2 accounts by revenue DESC within each region, ordered by region ASC, revenue DESC.',
    hints: [
      'Wrap a `ROW_NUMBER() OVER (PARTITION BY region ORDER BY revenue DESC, account_name ASC) AS rn` inside a CTE.',
      'Filter `WHERE rn <= 2` in the outer query and order by `region ASC, revenue DESC`.',
    ],
    runtime: 'sql',
    entryPackage: '.',
    primaryFilename: 'solution.sql',
    secondaryFilename: 'schema.sql',
    testFilename: 'assertions.json',
    goModContent: `CREATE TABLE accounts (id INTEGER PRIMARY KEY, region TEXT NOT NULL, account_name TEXT NOT NULL, revenue INTEGER NOT NULL);
INSERT INTO accounts VALUES
  (1, 'APAC', 'Atlas', 900),
  (2, 'APAC', 'Boreal', 1200),
  (3, 'APAC', 'Cinder', 700),
  (4, 'EMEA', 'Delta', 1500),
  (5, 'EMEA', 'Echo', 1100),
  (6, 'EMEA', 'Fjord', 400);
`,
    starterSolutionContent: `-- Return top 2 accounts per region: (region, account_name, revenue)
-- Table: accounts(id, region, account_name, revenue)
SELECT '' AS region, '' AS account_name, 0 AS revenue WHERE 1 = 0;
`,
    testFileContent: JSON.stringify(
      {
        assertions: [
          {
            name: 'top_2_revenue_per_region',
            expected_columns: ['region', 'account_name', 'revenue'],
            expected_rows: [
              { region: 'APAC', account_name: 'Boreal', revenue: 1200 },
              { region: 'APAC', account_name: 'Atlas', revenue: 900 },
              { region: 'EMEA', account_name: 'Delta', revenue: 1500 },
              { region: 'EMEA', account_name: 'Echo', revenue: 1100 },
            ],
          },
        ],
      },
      null,
      2,
    ),
  },
];

export const ALL_PRACTICE_EXERCISES: readonly PracticeExercise[] = [
  ...GO_PRACTICE_EXERCISES,
  ...MULTI_RUNTIME_EXERCISES,
];

export function primarySourceFilename(
  exercise: Pick<PracticeExercise, 'runtime' | 'primaryFilename'>,
): string {
  if (exercise.primaryFilename) return exercise.primaryFilename;
  switch (exercise.runtime) {
    case 'python':
      return 'solution.py';
    case 'javascript':
      return 'solution.mjs';
    case 'sql':
      return 'solution.sql';
    case 'go':
    default:
      return 'solution.go';
  }
}

export function testReferenceFilename(
  exercise: Pick<PracticeExercise, 'runtime' | 'testFilename'>,
): string {
  if (exercise.testFilename) return exercise.testFilename;
  switch (exercise.runtime) {
    case 'python':
      return 'test_solution.py';
    case 'javascript':
      return 'solution.test.mjs';
    case 'sql':
      return 'tests.sql';
    case 'go':
    default:
      return 'solution_test.go';
  }
}

export function fromCatalogExercise(item: CatalogExercise): PracticeExercise {
  const existing = ALL_PRACTICE_EXERCISES.find((ex) => ex.exerciseId === item.exerciseId);
  const primaryFile =
    item.starterFiles.find((f) => f.path !== 'go.mod' && f.path !== 'schema.sql') ??
    item.starterFiles[0];
  const secondaryFile =
    item.starterFiles.find((f) => f.path === 'go.mod' || f.path === 'schema.sql') ??
    item.visibleTestFiles.find((f) => f.path === 'schema.sql');
  const visibleTest =
    item.visibleTestFiles.find((f) => f.path !== 'schema.sql') ?? item.visibleTestFiles[0];
  const track = (EXERCISE_TRACKS as readonly string[]).includes(item.track)
    ? (item.track as ExerciseTrack)
    : item.runtime === 'go'
      ? 'Systems & Backend'
      : 'Polyglot & Data';

  return {
    exerciseId: item.exerciseId,
    exerciseVersion: item.exerciseVersion,
    title: item.title,
    track,
    difficulty: item.difficulty,
    estimatedMinutes: item.estimatedMinutes,
    summary: item.summary,
    instructions: item.instructions,
    hints: item.hints.length > 0 ? item.hints : (existing?.hints ?? []),
    runtime: item.runtime,
    entryPackage: item.entryPackage || '.',
    primaryFilename: primaryFile?.path ?? existing?.primaryFilename,
    secondaryFilename: secondaryFile?.path ?? existing?.secondaryFilename,
    testFilename: visibleTest?.path ?? existing?.testFilename,
    goModContent: secondaryFile?.content ?? existing?.goModContent ?? '',
    starterSolutionContent: primaryFile?.content ?? existing?.starterSolutionContent ?? '',
    testFileContent: visibleTest?.content ?? existing?.testFileContent ?? '',
  };
}

export function findPracticeExercise(
  exerciseId: string,
  catalog: readonly PracticeExercise[] = ALL_PRACTICE_EXERCISES,
): PracticeExercise {
  return (
    catalog.find((exercise) => exercise.exerciseId === exerciseId) ??
    ALL_PRACTICE_EXERCISES.find((exercise) => exercise.exerciseId === exerciseId) ??
    catalog[0] ??
    GO_PRACTICE_EXERCISES[0]!
  );
}

const ARTICLE_EXERCISE_HINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ring-?buffer|circular-?queue/i, 'go-ring-buffer'],
  [/semver|semantic-?version|version-?sort/i, 'go-semver-sort'],
  [/fizzbuzz|control-?flow|loop|branch/i, 'go-basics-fizzbuzz'],
  [/error|panic|defer|recover/i, 'go-errors-wrapping'],
  [/goroutine|channel|mutex|atomic|deadlock|race|scheduler|gmp/i, 'go-worker-pool'],
  [/context|cancellation|shutdown|timeout/i, 'go-context-timeout'],
  [/rate-limit|quota|backpressure/i, 'go-rate-limiter'],
  [/middleware|routing|response-error|idempotency/i, 'go-http-middleware'],
  [/health|readiness|liveness/i, 'go-http-health-router'],
  [/config|feature-flag|dependency-wiring/i, 'go-config-env-parser'],
  [/request-parsing|validation|json/i, 'go-json-schema-validator'],
  [/auth|secret|audit|security/i, 'go-audit-redactor'],
  [/slice|array|allocation|escape/i, 'go-basics-dedupe'],
  [/map|hash/i, 'go-basics-word-count'],
  [/string|io-standard/i, 'go-basics-reverse-words'],
  [/cache|lru|buffer/i, 'go-cache-lru'],
  [/fan-out|pipeline|worker/i, 'go-worker-pool'],
  [/retry|backoff/i, 'go-retry-backoff'],
  [
    /cohort|retention|window|cte|sql|index|mvcc|transaction|isolation|query|join|postgres/i,
    'sql-cohort-retention',
  ],
  [/rank|top-?k|partition|revenue|aggregate|group-by/i, 'sql-top-k-per-group'],
  [/circuit-?breaker|resilience|fault|bulkhead|outage|slo/i, 'js-circuit-breaker'],
  [/async|promise|concurrency-limit|pool|nestjs|typescript|event-loop/i, 'js-async-pool'],
  [/log|telemetry|observability|metric|trace|alert/i, 'py-log-aggregator'],
  [/sliding-?window|throttle|python/i, 'py-rate-window'],
];

const DOMAIN_DEFAULT_EXERCISES: Readonly<Record<string, readonly string[]>> = {
  golang: ['go-basics-sum', 'go-worker-pool'],
  postgresql: ['sql-cohort-retention', 'sql-top-k-per-group'],
  databases: ['sql-cohort-retention', 'sql-top-k-per-group'],
  redis: ['go-cache-lru', 'py-rate-window'],
  elasticsearch: ['py-log-aggregator', 'sql-top-k-per-group'],
  kafka: ['go-worker-pool', 'js-async-pool'],
  messaging: ['go-retry-backoff', 'go-worker-pool'],
  'distributed-systems': ['js-circuit-breaker', 'go-retry-backoff'],
  reliability: ['js-circuit-breaker', 'go-rate-limiter'],
  observability: ['py-log-aggregator', 'go-ring-buffer'],
  security: ['go-audit-redactor', 'go-json-schema-validator'],
  nestjs: ['js-async-pool', 'js-circuit-breaker'],
  architecture: ['go-http-middleware', 'js-circuit-breaker'],
  'system-design': ['go-rate-limiter', 'go-cache-lru'],
  networking: ['go-context-timeout', 'go-http-health-router'],
  grpc: ['go-context-timeout', 'go-retry-backoff'],
  kubernetes: ['go-http-health-router', 'py-log-aggregator'],
  linux: ['go-ring-buffer', 'py-log-aggregator'],
  devops: ['go-config-env-parser', 'go-http-health-router'],
  performance: ['go-cache-lru', 'go-ring-buffer'],
};

export function recommendPracticeExercise(
  articleSlugOrId: string,
  domain?: string,
): PracticeExercise {
  for (const [pattern, exerciseId] of ARTICLE_EXERCISE_HINTS) {
    if (pattern.test(articleSlugOrId)) {
      return findPracticeExercise(exerciseId);
    }
  }
  const domainDefaults = domain ? DOMAIN_DEFAULT_EXERCISES[domain.toLowerCase()] : undefined;
  if (domainDefaults && domainDefaults.length > 0) {
    return findPracticeExercise(domainDefaults[0]!);
  }
  return GO_PRACTICE_EXERCISES[0]!;
}

export function recommendPracticeExercises(
  articleSlugOrId: string,
  domain?: string,
  explicitIds?: readonly string[],
): PracticeExercise[] {
  const resolved: PracticeExercise[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    const found = ALL_PRACTICE_EXERCISES.find((ex) => ex.exerciseId === id);
    if (found && !seen.has(found.exerciseId)) {
      seen.add(found.exerciseId);
      resolved.push(found);
    }
  };

  for (const id of explicitIds ?? []) {
    add(id);
  }
  if (resolved.length === 0) {
    const primary = recommendPracticeExercise(articleSlugOrId, domain);
    add(primary.exerciseId);
    const domainDefaults = domain ? DOMAIN_DEFAULT_EXERCISES[domain.toLowerCase()] : undefined;
    for (const fallbackId of domainDefaults ?? []) {
      if (resolved.length >= 2) break;
      add(fallbackId);
    }
  }
  return resolved;
}

const EXERCISE_TO_CONCEPT_GUIDE: Readonly<Record<string, { title: string; href: string }>> = {
  'go-basics-sum': {
    title: 'Types, Variables & Zero Values',
    href: '/articles/golang/types-zero-values/',
  },
  'go-basics-word-count': { title: 'Maps & Hash Internals', href: '/topics/golang/' },
  'go-basics-reverse-words': { title: 'Strings & Standard IO', href: '/topics/golang/' },
  'go-basics-dedupe': { title: 'Slices & Memory Internals', href: '/topics/golang/' },
  'go-basics-fizzbuzz': { title: 'Go Fundamentals', href: '/topics/golang/' },
  'go-errors-wrapping': { title: 'Error Handling & Wrapping', href: '/topics/golang/' },
  'go-cache-lru': { title: 'Caching & Eviction Strategies', href: '/topics/redis/' },
  'go-retry-backoff': { title: 'Retries, Backoff & Resilience', href: '/topics/reliability/' },
  'go-semver-sort': { title: 'Go Interfaces & Sorting', href: '/topics/golang/' },
  'go-context-timeout': { title: 'Context Cancellation & Deadlines', href: '/topics/golang/' },
  'go-worker-pool': { title: 'Go Concurrency & Worker Pools', href: '/topics/golang/' },
  'go-rate-limiter': { title: 'Rate Limiting & Backpressure', href: '/topics/reliability/' },
  'go-ring-buffer': { title: 'Bounded Buffers & Telemetry', href: '/topics/performance/' },
  'go-http-middleware': { title: 'Production HTTP Services', href: '/topics/golang/' },
  'go-http-health-router': { title: 'Health, Readiness & Liveness', href: '/topics/kubernetes/' },
  'go-config-env-parser': { title: 'Configuration & 12-Factor Wiring', href: '/topics/devops/' },
  'go-json-schema-validator': { title: 'Request Parsing & Validation', href: '/topics/security/' },
  'go-audit-redactor': { title: 'Security & Audit Redaction', href: '/topics/security/' },
  'py-rate-window': { title: 'Rate Limiting & Quotas', href: '/topics/reliability/' },
  'py-log-aggregator': {
    title: 'Structured Logging & Observability',
    href: '/topics/observability/',
  },
  'js-async-pool': { title: 'Async Concurrency & Backpressure', href: '/topics/architecture/' },
  'js-circuit-breaker': {
    title: 'Circuit Breakers & Fault Tolerance',
    href: '/topics/reliability/',
  },
  'sql-cohort-retention': { title: 'PostgreSQL Analytics & Queries', href: '/topics/postgresql/' },
  'sql-top-k-per-group': { title: 'PostgreSQL Window Functions', href: '/topics/postgresql/' },
  'go-consistent-hash': {
    title: 'Consistent Hashing & Sharding',
    href: '/topics/distributed-systems/',
  },
  'go-jwt-hmac-verifier': { title: 'HMAC, JWT & Auth Security', href: '/topics/security/' },
  'go-tcp-framing': { title: 'TCP Framing & Protocols', href: '/topics/networking/' },
  'go-k8s-probe-state': { title: 'Kubernetes Probes & Lifecycle', href: '/topics/kubernetes/' },
  'go-singleflight-cache': { title: 'Singleflight & Cache Stampedes', href: '/topics/redis/' },
  'py-sli-burn-rate': { title: 'SLIs, SLOs & Burn-Rate Alerts', href: '/topics/observability/' },
  'py-cgroups-mem-parser': { title: 'Linux cgroups v2 & Memory', href: '/topics/linux/' },
  'py-k8s-pod-binpack': {
    title: 'Kubernetes Scheduling & Binpacking',
    href: '/topics/kubernetes/',
  },
  'py-token-bucket': { title: 'Rate Limiting Algorithms', href: '/topics/system-design/' },
  'py-circuit-breaker': { title: 'Circuit Breakers & Resilience', href: '/topics/reliability/' },
  'py-consistent-ring': {
    title: 'Partitioning & Consistent Rings',
    href: '/topics/distributed-systems/',
  },
  'js-lru-ttl-cache': { title: 'Caching & Eviction Policies', href: '/topics/redis/' },
  'js-token-bucket-limiter': { title: 'API Rate Limiting', href: '/topics/system-design/' },
  'js-event-emitter-typed': { title: 'NestJS & Event-Driven Node', href: '/topics/nestjs/' },
  'js-rbac-policy-eval': { title: 'RBAC & Tenant Authorization', href: '/topics/security/' },
  'js-stream-chunk-batcher': { title: 'Streaming & Backpressure', href: '/topics/messaging/' },
  'js-deep-merge-safe': { title: 'Prototype Pollution Defense', href: '/topics/security/' },
  'js-idempotency-store': {
    title: 'Idempotency Keys & Retries',
    href: '/topics/distributed-systems/',
  },
  'js-retry-jitter-backoff': { title: 'Retries, Jitter & Backoff', href: '/topics/reliability/' },
  'sql-running-total-window': {
    title: 'Window Functions & Partitioning',
    href: '/topics/postgresql/',
  },
  'sql-deduplicate-latest-event': {
    title: 'Deduplication & DISTINCT ON',
    href: '/topics/postgresql/',
  },
  'sql-sessionization-gaps': { title: 'Gaps & Islands Analytics', href: '/topics/postgresql/' },
  'sql-funnel-conversion': { title: 'Event Funnel Queries', href: '/topics/postgresql/' },
  'sql-hierarchy-recursive-cte': {
    title: 'Recursive CTEs in PostgreSQL',
    href: '/topics/postgresql/',
  },
  'sql-jsonb-event-extract': { title: 'PostgreSQL JSONB Indexing', href: '/topics/postgresql/' },
  'sql-anti-join-churn': { title: 'Anti-Joins & Query Plans', href: '/topics/postgresql/' },
  'sql-moving-average-7d': { title: 'Rolling Frames in SQL', href: '/topics/postgresql/' },
};

export function relatedConceptGuideForExercise(
  exercise: Pick<PracticeExercise, 'exerciseId' | 'runtime'>,
): { title: string; href: string } {
  const mapped = EXERCISE_TO_CONCEPT_GUIDE[exercise.exerciseId];
  if (mapped) return mapped;
  if (exercise.runtime === 'sql')
    return { title: 'PostgreSQL Internals', href: '/topics/postgresql/' };
  if (exercise.runtime === 'javascript')
    return { title: 'Architecture & TypeScript', href: '/topics/architecture/' };
  if (exercise.runtime === 'python')
    return { title: 'Observability & Reliability', href: '/topics/observability/' };
  return { title: 'Go Engineering Guide', href: '/topics/golang/' };
}

export function buildPlaygroundInput(
  exercise: PracticeExercise,
  solutionContent: string,
  stdin?: string,
): PlaygroundRunInput {
  const sourceFiles: SubmissionFile[] = [];
  if (exercise.runtime === 'go' && exercise.goModContent) {
    sourceFiles.push({ path: 'go.mod', content: exercise.goModContent });
  }
  sourceFiles.push({
    path: primarySourceFilename(exercise),
    content: solutionContent,
  });
  return {
    runtime: exercise.runtime,
    sourceFiles,
    exerciseId: exercise.exerciseId,
    ...(stdin ? { stdin } : {}),
  };
}

export function buildSubmissionInput(
  exercise: PracticeExercise,
  solutionContent: string,
  options: { includeClientGrader?: boolean } = {},
): CreateSubmissionInput {
  const sourceFiles: SubmissionFile[] = [];
  if (exercise.runtime === 'go' && exercise.goModContent) {
    sourceFiles.push({ path: 'go.mod', content: exercise.goModContent });
  }
  sourceFiles.push({
    path: primarySourceFilename(exercise),
    content: solutionContent,
  });

  const payload: CreateSubmissionInput = {
    exerciseId: exercise.exerciseId,
    exerciseVersion: exercise.exerciseVersion,
    runtime: exercise.runtime,
    sourceFiles,
  };

  if (options.includeClientGrader) {
    payload.graderSpec = {
      mode: RUNTIME_TO_GRADER_MODE[exercise.runtime],
      entryPackage: exercise.entryPackage,
      testFiles: [{ path: testReferenceFilename(exercise), content: exercise.testFileContent }],
    };
    payload.limits = { ...DEFAULT_SUBMISSION_LIMITS };
  }

  return payload;
}
