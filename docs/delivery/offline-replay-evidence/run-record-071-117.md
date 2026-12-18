# 071-117 guarded offline run record

- Guarded run executed at commit `c1c3757e2507ca0c62637c74cee83ed1a4b90951` (on vendor-adobe `0ff48be07d3067d8159f07bfd5d5223fda06f4cb`), tree `5dbe12642da7a46db9d34d59704a26cecc75f087` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the gitignored rig/out martech cache moved aside, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 405 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id (base 395 passed).
- Why rerun: 071-117 changed `adapters/eds/index.js` and registered a new replay test in the hashed runner. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched (blob `cead6249`).
- Outbound 0; no network, no downloads, no live capture. The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.
- Tested at commit `c1c3757e`, which carries the map flip, the 071-56 checker pins, every count site and the Adobe-path record (naming the reachable parent `b6a472fb`, same SOURCE_PATHS) in one commit before this run; this record and the regenerated evidence are the only later changes.
- Tier A extensions (owner-granted): `adapters/eds/index.js` gated mbox/mboxEdgeCluster seeding, one ceiling entry `https://adobedc.demdex.net/ee/{hint}/v1/interact` in `connectors/alloy/connector.js`, mirrored in `probes/adobe-compatibility/hosted-pair/guard.mjs` `EXPECTED_CONTROLS.endpointCeiling` (coordinator ruling).
- Option-off divergence (disclosed, pinned): stock still honours an existing `mboxEdgeCluster` hint and sends `/ee/t34/v1/interact` with the option off; the chamber is granted no cookie then and sends `/ee/v1/interact`. The row's on-case claim is unaffected.
