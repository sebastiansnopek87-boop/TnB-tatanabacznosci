#!/usr/bin/env bash
# Static type check of Supabase Edge Function entrypoints (read-only: nothing is
# deployed, invoked or changed). Usage:
#   bash scripts/check-edge-function-types.sh               # every function
#   bash scripts/check-edge-function-types.sh tnb-orders    # the named ones
# Prints PASS or FAIL per function and exits 1 when any fails. A failure is a
# real defect in the function source; it must be fixed in the function, never
# silenced here.
set -uo pipefail
ROOT="${EDGE_FUNCTIONS_DIR:-supabase/functions}"
if [[ $# -gt 0 ]]; then
  names=("$@")
else
  names=()
  for dir in "$ROOT"/*/; do
    name="$(basename "$dir")"
    [[ "$name" == _* ]] && continue
    names+=("$name")
  done
fi
if [[ ${#names[@]} -eq 0 ]]; then echo "FAIL: no Edge Functions found in $ROOT"; exit 1; fi
failed=()
for name in "${names[@]}"; do
  entry="$ROOT/$name/index.ts"
  if [[ ! -f "$entry" ]]; then echo "FAIL $name: missing $entry"; failed+=("$name"); continue; fi
  args=(check)
  [[ -f "$ROOT/$name/deno.json" ]] && args+=(--config "$ROOT/$name/deno.json")
  if output="$(deno "${args[@]}" "$entry" 2>&1)"; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    printf '%s\n' "$output" | sed 's/^/    /'
    failed+=("$name")
  fi
done
echo
echo "Edge Function type check: $(( ${#names[@]} - ${#failed[@]} )) PASS, ${#failed[@]} FAIL of ${#names[@]}"
if [[ ${#failed[@]} -gt 0 ]]; then echo "Failed: ${failed[*]}"; exit 1; fi
