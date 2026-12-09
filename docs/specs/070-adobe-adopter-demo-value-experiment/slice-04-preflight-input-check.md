---
status: RECONCILED
frame_review: true
dependencies: [070-03]
last_verified: 2026-12-08
claimed_by: airlock-delivery-continuation
---

## Slice 070-04 — Preflight input check (checkout and fixture)

**Goal:** An operator can run one explicit, SDK-free command that checks the real checkout and the real committed fixture against an exact expected commit and prints one safe JSON receipt. It never starts a run.

**What changes in plain words:** one new standalone file, `rig/adobe-demo-preflight-check.mjs`, plus its tests. It asks Git for the commit and tree state, reads the fixture bytes Git stored for that commit, compares them with the file on disk and with the frozen SHA-256, then reads `.manifest` from those same bytes. Today the operator does this by hand ([run card section 12.9](preflight-run-card.md)). The runner `rig/adobe-demo-preflight.mjs`, its entry and its source guard stay unchanged. The new file owns the Git calls, so the runner never needs `child_process`.

This command prints fixture metadata. It renders nothing.

**Base:** published `vendor-adobe` `0794abd02244259be86d9e832ff315c7c11e076e`. Additive. It does not edit [070-03](slice-03-offline-preflight-runner.md) or any closed record.

**Invocation:** `node rig/adobe-demo-preflight-check.mjs --expect-commit <40-hex>`

**DoR:**
- The coordinator checks the draft against the verified fixture handoff and existing validators before dispatch.
- ✅ 070-03 exists and exports the validators and constants this slice reuses.
- Not required: a browser, the SDK, the locked toolchain, an egress control, live access or any grant.

**Requirements and limits (stated as requirements, not premises):**
- Supported: Linux and macOS with the Node the repository already requires and Git 2.36 or newer on a trusted operator `PATH`. This operator requirement covers `GIT_CONFIG_GLOBAL` and Git's ownership check. The command does not probe the version. Windows is out of scope.
- The checker and the checkout share a trust root. The operator's `PATH` and the checkout's own local Git config are trusted. Clamping the environment does not contain a hostile local config, and this slice does not claim it does. System and global config, hooks and fsmonitor are still disabled.
- Untracked files count as dirty unless the checkout's own `.gitignore` files or the repository-local `.git/info/exclude` ignore them. Only those two sources count. A file hidden solely by the operator's global ignore file (`core.excludesFile`) is reported dirty.
- The repository must be owned by the operator running the check. No global `safe.directory` exception is honored.

**Acceptance Criteria:**

1. **Imports and calls.** The file imports only `node:child_process`, `node:crypto`, `node:fs`, `node:path`, `node:url`, and from the unchanged runner the existing `checkGit`, `checkFixture` and `FIXTURE_SHA256`. It has no dynamic import, no SDK, browser, network or build call, and never calls the runner's `main`. A source-scan test pins this list. The existing runner source-scan test is not edited and still passes.
2. **Own Git calls.** Every Git call uses `execFileSync("git", [fixed args])`: no shell, a timeout, and `-c core.fsmonitor=false -c core.hooksPath=<null device> -c core.excludesFile=<null device>`. The child environment is an allowlist built from scratch (`PATH`, `HOME` set to the null device or an empty directory, `LC_ALL=C`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=<null device>`, `GIT_OPTIONAL_LOCKS=0`). Nothing else is inherited, so hostile `GIT_*` values in the parent have no effect. Because global config is the null device, no global `safe.directory` exception applies. Git stderr is never parsed.
3. **Argument handling.** Exactly `--expect-commit <40 lowercase hex>`. A missing, repeated, abbreviated, uppercase or non-hex value, a positional argument or an unknown flag prints the same single JSON receipt with `ok: false` and reason `bad-argument`, exits 1 and runs nothing else.
4. **Root binding.** The root is the directory above `rig/` that holds this CLI file. `realpath(cwd)` and the realpath of `git rev-parse --show-toplevel` must both equal it. A different or nested working directory, a missing or unusable working tree (including a repository Git refuses for unsafe ownership, decided by the failed root query alone), or a different Git top level fails with `wrong-root`. Tests copy both tool files into a temporary repository under `rig/` and commit them there. They never run against the live checkout.
5. **Ordered checks, one reason.** Checks run in this order and stop at the first miss:
   1. arguments (`bad-argument`);
   2. root (`wrong-root`), including a missing or unusable working tree;
   3. HEAD equals the expected commit (`commit-mismatch`), compared by the CLI itself before and apart from `checkGit`, so the revision mismatch is mapped by this check and `checkGit`'s stable result only ever means clean or dirty (the CLI passes it the verified HEAD as both revision and runner revision);
   4. one `git status --porcelain=v1 --untracked-files=all` covers tracked changes and non-ignored untracked files; any output is `tree-dirty`, through the existing `checkGit`;
   5. the fixture blob `test/fixtures/adobe-capture/s10-base.json` at the expected commit (`fixture-missing` on a Git object query's explicit `missing` response or a non-blob object);
   6. the file on disk equals the committed bytes (`disk-differs`);
   7. SHA-256 of the whole committed file equals the frozen `FIXTURE_SHA256` (`hash-differs`);
   8. `.manifest` from those same bytes through the existing `checkFixture` (`shape-invalid`).

   Any other failed Git operation is `git-error`. The receipt never reports a reason from a step that did not run. Because the frozen hash is immutable, a malformed committed fixture stops at `hash-differs`. `shape-invalid` is reachable only through the pure `checkFixture`, which its existing unit tests already cover.
6. **Tracked dirt versus changed committed bytes.** Tested separately. A tracked modification, including a modified on-disk fixture, stops at `tree-dirty` and computes no hash. A clean commit whose committed fixture bytes differ from the frozen file stops at `hash-differs`.
7. **Same bytes.** The fixture bytes read from Git are the bytes hashed and the bytes parsed. `.manifest` is never re-read from a second source, and the digest is of the whole file, never of the extracted object.
8. **Safe receipt, fixed projection.** One JSON line on stdout, following the receipt schema below. Commit, digest and context metadata appear only when their check passed. The failure code appears only on failure. It never holds fixture content, recorded URLs or responses, Git output, absolute paths or environment values. Exit 0 only when every check passes, otherwise 1.
9. **Not authority.** The receipt says `launchAuthority: false`. Nothing in the runner reads it, and `main` keeps running its own checks. A test asserts `main` does not accept a receipt, flag or file as proof.
10. **Scope held.** No change to the runner, its entry or its blocked no-argument behaviour, to pins, frozen fixtures, grants, accepted outcomes, artifact or build verification, or to any 070-01 gate. Passing earns no acceptance credit.

**Repeatable checks (for the coordinator):**
- Unit and source-scan cases: `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-demo-preflight.test.js`, covering the argument rules, the import list, and that no output holds a planted marker (in fixture content, Git stderr or a path).
- Real child-process cases, each in a temporary repository built by the test with copies of the CLI, the runner and the committed fixture:
  - Pass: clean commit, matching bytes and hash, run with hostile inherited `GIT_*` values set. Expect exit 0, `ok: true`, both dimensions and `launchAuthority: false`.
  - Pass with an in-repo ignored file (listed in the temporary repository's `.gitignore` or `.git/info/exclude`): still `ok: true`.
  - Fail, one case per reachable reason: `bad-argument`, `wrong-root` (nested working directory), `commit-mismatch`, `tree-dirty` (tracked change, modified on-disk fixture, an untracked file, and an untracked file hidden only by a global ignore file named in the parent's Git config, which the check must still report dirty), `fixture-missing`, `hash-differs` (clean commit with changed fixture bytes), `disk-differs` (only if reachable with a clean tree, for example a change hidden from status; otherwise covered by a unit case on the pure comparison), `git-error`. An unsafe-ownership `wrong-root` case is tested only if the test environment can create one without privileges; otherwise it is not claimed.
  - The no-argument runner still exits 2 with blocked evidence (existing test, unchanged).
- Structural: `node --check` on both files, `git diff --check`.

**File scope at implementation:** `rig/adobe-demo-preflight-check.mjs`, `test/adobe-demo-preflight.test.js`. No other path, no dependency.

**DoD:** The coordinator witnesses the SDK-free regression and real CLI invocations, records compliance and craft reviews, and reconciles the run card without changing the formal execution gates.

**Receipt schema:** `{ check: "preflight-input", ok, commit, fixtureSha256, contextOptions: { viewport: { width, height }, screen: { width, height }, locale }, launchAuthority: false, reason }`. The `contextOptions` come from `checkFixture`.

**Claim limit.** This is a local input check. It is not acceptance, not a performance result, not vendor confirmation, not provenance of the library or worker builds and not a substitute for the section 8 grants. The checker and the checkout share a trust root, so a compromised checkout can lie to its own check.

## Assumptions

None.

### Deviation log

- The test-first run at `e8e254e4` failed before the CLI existed (`070-04-test-first-vitest.log`). At `5de2b165`, 99 tests passed and one failed during temporary Git setup because no template supplied `.git/info` (`070-04-initial-vitest.log`). `b9bbaaa1` initializes without templates and creates the needed directory.
- `2fdc517a` added fixed `--no-replace-objects` and empty `GIT_ALLOW_PROTOCOL` settings. This keeps Git replacement refs from changing the named commit's objects and disallows Git transport if local objects are missing. The local replacement-ref regression verifies the byte-mismatch refusal. All 101 tests passed (`070-04-remediated-vitest.log`).
- Compliance and craft reviewed `2fdc517a`. The only deliverable change from there to `8591d610` was in `test/adobe-demo-preflight.test.js`: correct URL path decoding, stronger import checks, and an output marker assertion on the real `disk-differs` case. The CLI file is byte-identical. The final 101 tests passed (`070-04-final-vitest.log`), and the coordinator observed scoped ESLint exit 0.
- Clean-worktree invocation at `8591d610` from a path with spaces returned the frozen fixture hash, expected dimensions and locale, and `launchAuthority: false`. An untracked log hidden by global ignores correctly made the ordinary integration checkout fail with `tree-dirty`. The original no-argument runner still exited 2. Mismatched ownership was not exercised.

### Reconciliation sweep

- Updated: `rig/adobe-demo-preflight-check.mjs` and `test/adobe-demo-preflight.test.js` implement and test the command. The run card names the command, Git requirement, local ignore policy and limited receipt. The campaign manifest records assignment; delivery status records the check separately from formal execution. The slice, its review records and the generated spec board track the lifecycle.
- No-op: the original runner, frozen inputs, product contract, client behavior, and acceptance counts are unchanged. No browser, SDK, build, vendor network, or measurement was used for the check.
- Deferred: independent release build inputs, verified exact toolchain containment, and the separate section 8 execution grant. This slice does not supply them.
