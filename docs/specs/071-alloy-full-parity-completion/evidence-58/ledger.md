# Slice 071-58 ledger (pre-run)

Owner authority: the five items, once each, with secrets and identity redacted. A-11, A-13 and DS-12 are excluded and are neither run nor accepted.

## Pre-run checks (all before any live call)

- Runner commit under review and used: `f83c8c3273d9342964ee3ff9172cf321558cfb14` (fresh Opus review v3 passed; `7b8e17b06c6bd7ef3db27c55a6811fd69f32f54d` is an ancestor).
- AC15 retro scan of `7b8e17b0..f83c8c32`: `--verify-diff` scans (b) env values, (c) raw-capture identity values, (d) ECID and IP patterns and the TCF literal check all **pass** (exit 0); gitleaks over the range with `--log-opts` **passes** (exit 0). No hit.
- AC13: `rig/out/071-58/` created; `git check-ignore rig/out/071-58/` exits 0.
- AC8 pin: the pinned Alloy file's sha256 equals `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (verified 2026-12-12T16:35:14Z). The runner re-verifies it before every item.

## Excluded

A-11, A-13, DS-12.

Per-item outcomes, the once-only statement and the post-run scans are appended after the run.
