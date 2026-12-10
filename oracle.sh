#!/usr/bin/env bash
# oracle.sh — weighted composite quality score (servo Tier-0 template)
#
# Exit codes (servo contract — do not change):
#   0  composite >= THRESHOLD
#   1  composite <  THRESHOLD
#   2  environment error (missing tool, no components, bad component rc)
#
# Each component contributes a score in [0.0, 1.0] via a `score_<name>` shell
# function, with a weight registered in the COMPONENTS array as "<name>:<weight>".
# The final composite is a weighted average: sum(weight * score) / sum(weight).
#
# Components live inside `# SEED:start <name>` / `# SEED:end <name>` blocks so
# servo can find, replace, or splice them on re-scaffold.  See README.md
# (section "Adding a component") for the full convention.
#
# Override at runtime:
#   THRESHOLD=0.8 ./oracle.sh   # raise the gate
#   THRESHOLD=0   ./oracle.sh   # accept any score (smoke test)

set -euo pipefail

# Default 1.0 (not the servo-template 0.5): the AND-gate below (see the
# COMPONENTS comment) depends on THRESHOLD=1.0. This line sits OUTSIDE any
# `# SEED:start/end` block, so a future `/servo:scaffold-init --force`
# re-emit could silently reset it back to the template default — if this
# value ever isn't 1.0, that's why; a human should notice and re-apply 1.0.
THRESHOLD="${THRESHOLD:-1.0}"

# Registered components — one "<name>:<weight>" entry per scoring function.
# THRESHOLD=1.0 turns the weighted average into an AND-gate (spec 007
# Overview / A1): composite == 1.0 iff every component scores 1.0, so a
# single 0.0 fails the gate. That property only holds if every gating
# component below returns exactly 1.0 or 0.0 (BINARY) — a fractional score
# would make THRESHOLD=1.0 a near-impossible bar instead of an AND. This is
# a convention `oracle.sh` does NOT enforce; keep every score_* here binary.
COMPONENTS=(
  "vitest:1.0"
  "eslint:1.0"
  "ga4_mp_conformance:1.0"
)

# SEED:start vitest
score_vitest() {
  if ! command -v npx >/dev/null 2>&1 || ! command -v python3 >/dev/null 2>&1; then
    echo "missing: npx and python3 (required by score_vitest)" >&2
    return 2
  fi
  # SDK-free: no real browser, no real Adobe SDK, no live/network tests.
  # Known baseline failures live in .servo/known-failures.txt; only failures
  # outside that list score 0.0.
  local out log
  out="$(mktemp)"
  log="$(mktemp)"
  AIRLOCK_REAL_CHROMIUM= npx --no-install vitest run \
    --reporter=json --reporter=dot --outputFile.json="$out" \
    --exclude '**/node_modules/**' --exclude '**/.claude/worktrees/**' \
    --exclude '**/.worktrees/**' --exclude 'test/oracle-ga4.test.js' \
    --exclude '**/*adobe-b[0-9]*' --exclude '**/*chromium*' \
    --exclude '**/*browser*' --exclude '**/alloy-live-*' --exclude 'test/adobe-hosted-pair-native-render.test.js' --exclude 'test/adobe-hosted-pair-production-driver.test.js' --exclude '**/*real-sdk*' \
    >"$log" 2>&1 || true
  # The JSON report omits run-level unhandled errors (success stays true), so read them from the dot reporter's output.
  python3 - "$out" .servo/known-failures.txt "$log" <<'PY'
import json, os, sys
try:
    d = json.load(open(sys.argv[1]))
except Exception:
    print("0.0"); sys.exit(0)
import re
if re.search(r"caught \d+ unhandled error", open(sys.argv[3], errors="replace").read()):
    print("0.0"); sys.exit(0)
known = set()
for line in open(sys.argv[2]):
    line = line.strip()
    if line and not line.startswith("#"):
        f, _, n = line.partition(" :: ")
        known.add((f.strip(), n.strip()))
root = os.getcwd() + os.sep
bad = 0
for t in d.get("testResults", []):
    f = t["name"].replace(root, "")
    failed = [a["fullName"] for a in t.get("assertionResults", []) if a["status"] == "failed"]
    if failed:
        # A bare-file waiver covers only a file that failed to load (no assertion results), never an assertion failure.
        bad += sum(1 for n in failed if (f, n) not in known)
    elif t["status"] != "passed" and (f, "") not in known:
        bad += 1
    elif t["status"] != "passed" and t.get("assertionResults"):
        bad += 1
print("1.0" if bad == 0 and d.get("numTotalTests", 0) > 0 else "0.0")
PY
  rm -f "$out" "$log"
}
# SEED:end vitest

# SEED:start eslint
score_eslint() {
  if ! command -v npx >/dev/null 2>&1; then
    echo "missing: npx (required by score_eslint)" >&2
    return 2
  fi
  if npx --no-install eslint . >/dev/null 2>&1; then
    echo "1.0"
  else
    echo "0.0"
  fi
}
# SEED:end eslint

# SEED:start ga4_mp_conformance
score_ga4_mp_conformance() {
  if ! command -v node >/dev/null 2>&1; then
    echo "missing: node (required by contracts/validate.mjs)" >&2
    return 2
  fi
  # contracts/validate.mjs exits 1/0 and never echoes a score itself — wrap it
  # (mirroring score_vitest) so a genuine conformance failure (rc=1) becomes a
  # 0.0 gate-fail, not a raw non-zero exit misclassified as an env-error (rc=2).
  if (cd contracts && node validate.mjs) >/dev/null 2>&1; then
    echo "1.0"
  else
    echo "0.0"
  fi
}
# SEED:end ga4_mp_conformance

weighted_sum="0"
total_weight="0"
missing=()

for entry in "${COMPONENTS[@]:+${COMPONENTS[@]}}"; do
  name="${entry%%:*}"
  weight="${entry##*:}"
  if score="$("score_${name}")"; then
    weighted_sum="$(awk -v s="$weighted_sum" -v c="$score" -v w="$weight" \
      'BEGIN { printf "%.6f", s + c*w }')"
    total_weight="$(awk -v t="$total_weight" -v w="$weight" \
      'BEGIN { printf "%.6f", t + w }')"
  else
    rc=$?
    if [ "$rc" -eq 2 ]; then
      missing+=("$name")
    else
      echo "oracle: score_${name} returned rc=${rc}" >&2
      exit 2
    fi
  fi
done

if [ "${#missing[@]}" -gt 0 ]; then
  echo "oracle: missing components: ${missing[*]}" >&2
  exit 2
fi

if awk -v t="$total_weight" 'BEGIN { exit !(t+0 == 0) }'; then
  echo "oracle: no components registered" >&2
  exit 2
fi

composite="$(awk -v s="$weighted_sum" -v t="$total_weight" \
  'BEGIN { printf "%.4f", s/t }')"

printf 'oracle: composite=%s threshold=%s\n' "$composite" "$THRESHOLD"

awk -v c="$composite" -v t="$THRESHOLD" 'BEGIN { exit !(c+0 >= t+0) }'
