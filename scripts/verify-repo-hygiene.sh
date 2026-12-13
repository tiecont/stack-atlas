#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

max_file_bytes=$((5 * 1024 * 1024))
violations=()

while IFS= read -r -d '' file; do
  case "$file" in
    node_modules/*|*/node_modules/*|\
    .next/*|*/.next/*|\
    dist/*|*/dist/*|\
    build/*|*/build/*|\
    out/*|*/out/*|\
    target/*|*/target/*|\
    coverage/*|*/coverage/*|\
    playwright-report/*|*/playwright-report/*|\
    playwright-report-admin/*|*/playwright-report-admin/*|\
    test-results/*|*/test-results/*|\
    test-results-admin/*|*/test-results-admin/*)
      violations+=("forbidden build/dependency/report artifact: $file")
      continue
      ;;
  esac

  case "$file" in
    *.zip|*.tar.gz|*.tgz|*.bak|*.tmp|*.log|*.tsbuildinfo|*.pem|*.key)
      violations+=("forbidden archive, secret key, or temporary file: $file")
      continue
      ;;
  esac

  base_name="${file##*/}"
  case "$base_name" in
    scratch.*|test-local.*|seed-local.*)
      violations+=("forbidden scratch/local file: $file")
      continue
      ;;
    .env|.env.*)
      if [[ "$file" != ".env.example" && "$file" != ".env.local.example" ]]; then
        violations+=("forbidden environment file: $file")
        continue
      fi
      ;;
  esac

  if [[ -f "$file" ]]; then
    size_bytes="$(wc -c < "$file")"
    if (( size_bytes > max_file_bytes )); then
      violations+=("tracked file exceeds 5MB (${size_bytes} bytes): $file")
    fi
  fi
done < <(git ls-files -z)

if [[ ! -f ".env.example" ]]; then
  violations+=("missing required .env.example")
else
  for required_key in NEXT_PUBLIC_API_BASE_URL NEXT_PUBLIC_BASE_PATH SITE_URL WEB_PORT STACK_ATLAS_WEB_PLATFORM; do
    if ! grep -Eq "^${required_key}=" ".env.example"; then
      violations+=(".env.example missing required key: ${required_key}")
    fi
  done
fi

if (( ${#violations[@]} > 0 )); then
  printf 'Repository hygiene check failed:\n' >&2
  for item in "${violations[@]}"; do
    printf '  - %s\n' "$item" >&2
  done
  exit 1
fi

printf 'Repository hygiene check passed.\n'
