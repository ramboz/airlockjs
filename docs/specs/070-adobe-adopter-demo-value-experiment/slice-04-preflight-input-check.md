---
status: DRAFT
frame_review: false
dependencies: [070-03]
last_verified:
---

## Slice 070-04 — Preflight input check (checkout and fixture)

**Goal:** An operator can run one explicit, SDK-free command that checks the real checkout and the real committed fixture against an exact expected commit and prints one safe JSON receipt. It never starts a run.

**What changes in plain words:** one new standalone file, `rig/adobe-demo-preflight-check.mjs`, plus its tests. It asks Git for the commit and tree state, reads the fixture bytes Git stored for that commit, compares them with the file on disk and with the frozen SHA-256, then reads `.manifest` from those same bytes. Today the operator does this by hand ([run card section 12.9](preflight-run-card.md)). The runner `rig/adobe-demo-preflight.mjs`, its entry and its source guard stay unchanged. The new file owns the Git calls, so the runner never needs `child_process`.

**This slice is CLI-only and not a UI slice.** It renders nothing. The "viewport" and "screen" in the receipt are numeric browser-context dimensions read from the fixture, reported as data. No design or UI owner gate applies.

**Base:** published `vendor-adobe` `0794abd02244259be86d9e832ff315c7c11e076e`. Additive. It does not edit [070-03](slice-03-offline-preflight-runner.md) or any closed record.

**Invocation:** `node rig/adobe-demo-preflight-check.mjs --expect-commit <40-hex>`

**DoR (describes readiness; no approval is assumed):**
- ⬜ Independent frame review of this draft. `frame_review` stays `false` until it passes.
- ✅ 070-03 exists and exports the validators and constants this slice reuses.
- Not required: a browser, the SDK, the locked toolchain, an egress control, live access or any grant.

**Requirements and limits (stated as requirements, not premises):**
- Supported: Linux and macOS, with a current Node that the repository already requires, and `git` 2.30 or newer on `PATH`. The check reads the version and refuses an older or unreadable one. Windows is out of scope.
- Untracked files that are not ignored count as dirty. Ignored files are out of scope and do not affect the result.

**Acceptance Criteria:**

1. **Imports and calls.** The file imports only `node:child_process`, `node:crypto`, `node:fs`, `node:path`, `node:url`, and from the unchanged runner the existing `checkGit`, `checkFixture` and `FIXTURE_SHA256`. It has no dynamic import, no SDK, browser, network or build call, and never calls the runner's `main`. A source-scan test pins this list. The existing runner source-scan test is not edited and still passes.
2. **Own Git calls.** Every Git call uses `execFileSync("git", [fixed args])`: no shell, a timeout, a minimal environment, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL` pointing at the null device, `GIT_OPTIONAL_LOCKS=0`, and `-c core.fsmonitor=false -c core.hooksPath=<null device>`. Inherited `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, `GIT_ALTERNATE_OBJECT_DIRECTORIES`, `GIT_NAMESPACE`, `GIT_CEILING_DIRECTORIES` and any `GIT_CONFIG_*` are dropped, not trusted. A test sets hostile values for them and still gets the right answer.
3. **Argument handling.** Exactly `--expect-commit <40 lowercase hex>`. A missing, repeated, abbreviated, uppercase or non-hex value, a positional argument or an unknown flag does not stop with free text: it prints the same single JSON receipt with `ok: false` and reason `bad-argument`, and exits 1. Nothing else runs after that.
4. **Root binding.** The repository top level (`git rev-parse --show-toplevel`, symlinks resolved) must equal the directory that holds this CLI file. A different working directory, a nested one or a missing repository fails with `wrong-root`. Tests copy both tool files into a temporary repository and commit them there. They never run against the live checkout.
5. **Ordered checks, one reason, no later reason on an early stop.** The checks run in this order and stop at the first miss: arguments, Git version, root, HEAD equals the expected commit (`commit-mismatch`), tracked changes (`tree-dirty`, via the existing `checkGit`), untracked non-ignored files (`tree-dirty`), fixture blob read from the expected commit (`fixture-missing`), disk bytes equal committed bytes (`disk-differs`), SHA-256 of the whole committed file equals the frozen `FIXTURE_SHA256` (`hash-differs`), `.manifest` from those same bytes through the existing `checkFixture` (`shape-invalid`). A Git failure at any step is `git-error`. The receipt never reports a reason from a step that did not run.
6. **Tracked dirt versus changed committed bytes.** Two different real cases, tested separately. A tracked modification (even of the fixture) stops early with `tree-dirty` and no hash is computed. A clean commit whose committed fixture bytes differ from the frozen file stops at `hash-differs`.
7. **Same bytes.** The fixture bytes read from Git are the bytes hashed and the bytes parsed. `.manifest` is never re-read from a second source, and the digest is of the whole file, never of the extracted object.
8. **Safe receipt, fixed projection.** One JSON line on stdout, built from a fixed list of fields and not routed through the runner's run-evidence projector: `{ check: "preflight-input", ok, commit, fixtureSha256, contextOptions: { viewport: { width, height }, screen: { width, height }, locale }, launchAuthority: false, reason }`. `commit`, `fixtureSha256` and `contextOptions` appear only when their step passed. `reason` is a code from the fixed set above, present only on failure. It never holds fixture content, recorded URLs or responses, Git output, absolute paths or environment values. Exit 0 only when every check passes, otherwise 1. Both `viewport` and `screen` come from `checkFixture`'s returned `contextOptions`.
9. **Not authority.** The receipt says `launchAuthority: false`. Nothing in the runner reads it, and `main` keeps running its own checks. A test asserts `main` does not accept a receipt, flag or file as proof.
10. **Scope held.** No change to the runner, its entry or its blocked no-argument behaviour, to pins, frozen fixtures, grants, accepted outcomes, artifact or build verification, or to any 070-01 gate. Passing earns no acceptance credit.

**Repeatable checks (for the coordinator):**
- Unit and source-scan cases: `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-demo-preflight.test.js`, covering each reason code, the argument rules, the import list, and that no output holds a planted marker (in fixture content, Git stderr or a path).
- Real child-process cases, each in a temporary repository built by the test with copies of the CLI, the runner and the committed fixture:
  - Pass: clean commit, matching bytes and hash. Expect exit 0, `ok: true`, both dimensions and `launchAuthority: false`.
  - Fail, one per case: wrong expected commit, tracked change, untracked file, changed fixture bytes in a clean commit (`hash-differs`), modified on-disk fixture, missing blob, nested working directory, hostile inherited Git variables, bad arguments.
  - The no-argument runner still exits 2 with blocked evidence (existing test, unchanged).
- Structural: `node --check` on both files, `git diff --check`.

**File scope at implementation:** `rig/adobe-demo-preflight-check.mjs`, `test/adobe-demo-preflight.test.js`. No other path, no dependency.

**Claim limit.** This is a local input check. It is not acceptance, not a performance result, not vendor confirmation, not provenance of the library or worker builds and not a substitute for the section 8 grants. The checker and the checkout share a trust root, so a compromised checkout can lie to its own check.

## Assumptions

None load-bearing. Platform, Git version and ignored-file handling are requirements above. Open for frame review only: the exact environment-variable list in AC2 is complete for the supported Git versions.
