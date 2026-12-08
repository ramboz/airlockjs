---
status: DRAFT
frame_review: false
dependencies: []
last_verified:
---

## Slice 070-04 — Preflight input check (checkout and fixture)

**Goal:** An operator can run one explicit, SDK-free command in the [070-03 runner](../../../rig/adobe-demo-preflight.mjs) that checks the real checkout and the real committed fixture against an exact expected commit, and prints a safe receipt. It never starts a run.

**What changes in plain words:** the runner gains one check-only invocation. It asks Git for the commit and the tree state, reads the fixture bytes Git stored for that commit, compares them with the file on disk and with the frozen SHA-256, then reads `.manifest` from those same bytes. Today the operator has to do these steps by hand ([run card section 12.9](preflight-run-card.md)). Main tradeoff: real Git needs a child process, which the runner's source-scan test forbids today. This slice must settle that on purpose (see Decision 1) and not by quietly loosening the test.

**Base:** published `vendor-adobe` `0794abd02244259be86d9e832ff315c7c11e076e`. Additive. It does not edit [070-03](slice-03-offline-preflight-runner.md) or any closed record.

**DoR:**
- ⬜ Independent readiness review of this draft.
- ⬜ Decision 1 accepted by the reviewer and recorded in the slice's deviation log.
- Not required: a browser, the SDK, the locked toolchain, an egress control, live access, any grant. This slice touches none of them.

**Invocation (shape, to be fixed at implementation):**
`node rig/adobe-demo-preflight.mjs --check-inputs --expect-commit <40-hex>`
No argument keeps today's behaviour: `main({})` runs, prints blocked evidence and exits 2. An unknown flag, a missing `--expect-commit`, or a short or non-hex value exits non-zero with a one-line reason and calls nothing else.

**Acceptance Criteria:**

1. **Check-only.** The invocation never calls `main`, a launcher, the build step, the SDK, a browser or the network. A test asserts the check path imports and calls none of them.
2. **Repo-root context.** The command resolves the repository top level from Git and requires it to equal the directory that holds the runner. A different working tree, a bare or absent repository, or a failing Git call fails closed.
3. **Exact commit.** `--expect-commit` must be a full 40-hex id. HEAD comes from actual Git and must equal it. A mismatch, an abbreviated id or a Git error fails.
4. **Clean tree.** Cleanliness comes from actual Git status (porcelain, untracked included). Any output, or an error reading it, fails. The result goes through the existing `checkGit`.
5. **Committed fixture bytes.** The bytes of `test/fixtures/adobe-capture/s10-base.json` are read from the expected commit with `git show <commit>:<path>` (argument list, no shell). A missing blob fails.
6. **Disk equals commit.** The on-disk file must be byte-identical to the committed bytes. A difference fails, even when both hash differently from the freeze.
7. **Frozen hash.** The SHA-256 of the whole committed file must equal the frozen `FIXTURE_SHA256`. The digest is of the whole file, never of the extracted object.
8. **Manifest from the same bytes.** `.manifest` is parsed from the very bytes just hashed, then passed to the existing `checkFixture` with `{ sha256, manifest }`. The receipt reports the viewport, screen and locale that function returns. Unparseable JSON or a wrong shape fails.
9. **Safe receipt.** One JSON line on stdout: `{ check: "preflight-input", ok, commit, fixtureSha256, viewport, locale, reason? }`. It never holds raw fixture content, URLs or responses from the fixture, Git stderr, absolute paths or environment values. `reason` is one of a fixed set of short codes (for example `commit-mismatch`, `tree-dirty`, `fixture-missing`, `disk-differs`, `hash-differs`, `shape-invalid`, `git-error`, `bad-argument`). Exit 0 only when every check passes, otherwise exit 1. Output passes through the existing `sanitizeEvidence`.
10. **Not authority.** The receipt states `launchAuthority: false`. Nothing in the runner reads a receipt, a flag or a file as proof that checks passed. `main` still takes its own inputs and still runs its own checks. A test asserts `main` ignores any such receipt.
11. **Scope held.** No change to pins, frozen fixtures, grants, accepted outcomes, build verification or the other artifact checks. Passing this check does not check any 070-01 gate, does not give acceptance credit, and does not touch the formal run in [run card section 8](preflight-run-card.md).

**Decision 1 — how real Git is reached (needs reviewer sign-off).**
The suite today fails if the runner source contains `child_process` ([source-scan test](../../../test/adobe-demo-preflight.test.js), "070-03 runner source"). Options:
- **A (recommended).** Keep the runner's pure checks and the pure `checkInputs({ git, readDisk, expectCommit })` flow in the runner, with Git and disk reading injected. The real Git reader is a small separate module imported only by the CLI branch, using `execFileSync("git", [...])` with a fixed argument list, no shell, a minimal environment and a timeout. The source scan keeps forbidding `child_process` in the runner file and gains a second, narrow assertion for the new module: it may import only `node:child_process`, may call only `execFileSync` with `git`, and has no network, browser, SDK or path literals. This needs no new file beyond that module. It adds one source file, so the file scope below is wider than "the runner and its test".
- **B.** Import `child_process` in the runner and carve one named exception into the scan. Fewer files, but it weakens a guard that protects the whole runner. Not recommended.
- **C.** Read `.git` objects by hand. Rejected: reimplements Git and fails on packed objects.

**Repeatable checks (for the coordinator):**
- Unit and in-process cases: `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-demo-preflight.test.js`, using injected Git and disk readers to cover every receipt reason code, the 40-hex rule, `.manifest` from the same bytes, no leakage (a planted marker in fixture content, Git stderr and a path never appears in output), and `launchAuthority: false`.
- Real child-process cases in a temporary Git repository created by the test, never the live checkout:
  - **Pass:** a clean repo with the committed fixture whose hash is the frozen one. Needs the real frozen bytes, so the test copies the committed fixture into the temporary repository. Expect exit 0 and `ok: true`.
  - **Fail:** wrong expected commit, dirty tree, modified on-disk fixture, missing blob, run outside the repo root. Expect exit 1, the matching reason code, and no leaked content.
  - **No-arg:** the runner with no arguments still exits 2 with blocked evidence.
- Structural: `node --check`, `git diff --check`, and the existing source-scan tests, which must stay unchanged for the runner file.

**File scope at implementation:** `rig/adobe-demo-preflight.mjs`, `test/adobe-demo-preflight.test.js`, and under Option A one new small Git-reader module. No other path.

**Claim limit.** This is a local input check. It is not acceptance, not a performance result, not vendor confirmation, not independent provenance of the library or worker builds and not a substitute for the separate section 8 grants. The tool and the checkout share a trust root, so a compromised checkout can lie to its own check.

## Assumptions

- Unverified: `git` is on the operator's PATH and honours a minimal environment (for example no user config that rewrites output).
- Unverified: Git status porcelain on a checkout with ignored files differs from the clean-tree meaning the freeze wants. Untracked, non-ignored files must count as dirty; ignored files are out of scope.
- Unverified: a Windows operator. The slice assumes POSIX paths and is not required to support it.
