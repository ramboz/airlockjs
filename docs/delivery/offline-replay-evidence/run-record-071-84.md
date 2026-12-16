# 071-84 guarded offline run record

- Guarded run executed at commit `384f1e31c64e6754be02440c2d64e4a2ca8fa6df`, tree `64b988fca4efc53a38d96e055a558b54e180b295` (committed tree, no tracked changes at run time), 2026-12-17.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 309 passed, 103 failed, 44 skipped. The failure set is identical to the base's (04db8285) by test id (103); the passed set differs by the new 071-84 Chromium tests.
- Why rerun: 071-84 changed product code (link-filter chamber round trip) and the harness (`rig/adobe-b1-replay.mjs`, `chamberConfigFile` takes a path, as 071-83). The offline guard (`test/helpers/offline-guard.js`) is unchanged from the base; each chamber config file is written under `rig/out` and served by `path`. `guardSha256` stays `d52f060c…` and the `offline-guard.js` blob stays `cead6249`; `rig/adobe-b1-replay.mjs` equals the base (071-83).
- Outbound 0; no network, no downloads. One new local stock recording (SR-22.3, `local-recording-071-84.json`) under the owner grant `owner-decision-c41-batch2.md`, sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`; the 071-75 recording is the base's (071-83); the 071-84 recording cites recorder commit `06e8d3db`.
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored byte-identical from 04db8285 afterwards.
- SR-22.1 and SR-23.1 are accepted with the owner-accepted plain-data `clickedElement` divergence (ADR-0074): request counts, hook call counts and wire events match the recordings, so the chamber round trip causes no observable difference. No owner question is open.
- After 071-85: rebased onto vendor-adobe 04db8285 (69 of 304 before, 76 after). The Adobe-path record was regenerated in the preceding commit. This record is the only later change.
