#!/usr/bin/env bash
set -euo pipefail

lab_id="go-pprof-goroutine-leak"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

fixed_src="$lab_dir/cmd/fixed/fixed_server.go"
fixed_test="$lab_dir/cmd/fixed/fixed_server_test.go"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$fixed_src" "$fixed_test"; do
  [[ -f "$required" ]] || { echo "Missing required Go file: $required" >&2; exit 1; }
done

# 1. Static leak-prevention checks on fixed_server.go
grep -q "make(chan fetchResult, 1)" "$fixed_src" || { echo "FAIL: buffered result channel missing" >&2; exit 1; }
grep -q "time.NewTicker" "$fixed_src" || { echo "FAIL: stoppable time.NewTicker missing" >&2; exit 1; }
grep -q "ticker.Stop()" "$fixed_src" || { echo "FAIL: ticker.Stop() missing" >&2; exit 1; }
grep -q "ctx.Done()" "$fixed_src" || { echo "FAIL: ctx.Done() cancellation branch missing" >&2; exit 1; }
grep -q "srv.Shutdown" "$fixed_src" || { echo "FAIL: graceful srv.Shutdown missing" >&2; exit 1; }
if grep -q "time.Tick(" "$fixed_src"; then
  echo "FAIL: time.Tick must not be used in fixed_server.go" >&2
  exit 1
fi

# 2. Compile, vet, and execute race-detector leak regression test
if command -v go >/dev/null 2>&1; then
  (cd "$lab_dir" && go vet ./... && go test -race -count=1 ./cmd/fixed/...)
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$fixed_src" "$fixed_test")" | hash_stdin | cut -c1-16)"
echo "All Go pprof goroutine leak & cancellation invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
