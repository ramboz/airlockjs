#!/usr/bin/env bash
# `aem up` needs a git repository root. This stages the demo into a scratch git repo (with a GitHub-shaped
# origin) and serves it from there. The demo directory itself stays a plain folder.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
stage="${1:-${TMPDIR:-/tmp}/airlock-eds-target-demo}"
# The stage directory is deleted below, so only a path that is clearly a demo scratch directory is accepted.
case "$(basename "$stage")" in
  *airlock-eds-target-demo*) ;;
  *) echo "refusing to delete $stage: its name must contain airlock-eds-target-demo" >&2; exit 1 ;;
esac
if [ "$(cd "$(dirname "$stage")" 2>/dev/null && pwd)/$(basename "$stage")" = "$here" ]; then echo "refusing to stage over the demo directory" >&2; exit 1; fi
rm -rf "$stage"
mkdir -p "$stage"
# Copy everything except local build tooling noise; scripts/airlock/ must already be built.
tar -C "$here" --exclude=node_modules --exclude=fixtures -cf - . | tar -C "$stage" -xf -
cd "$stage"
git init -q
git remote add origin https://github.com/demo-owner/airlock-eds-target-demo.git
git add -A
git -c user.name=demo -c user.email=demo@example.invalid commit -q -m "stage demo"
echo "staged at $stage"
npm install --no-audit --no-fund
exec npm run up
