# 072-06 smoke record (hosted demo)

**Result: passed.** Hosted repo `adobe-rnd/airlock-eds-demo` main `4d174243c37f634be0181af9fdadda92c64139b7` (generated from source `b21279b8`; GO from 96fe with coordinator29 co-sign, owner record for the adobe-rnd move in 96fe's `owner-decision-072-06-adobe-rnd.md`, sha256 `2ec3a03c…`). URL: `https://main--airlock-eds-demo--adobe-rnd.aem.page/index.html` (temporary; internal sharing; take down after the showcase).

## Setup facts
- Hosting uses a Config Service site config set by the coordinator (code `adobe-rnd/airlock-eds-demo`, content from a Drive folder that was newly created for this demo and was empty when mounted). The repo carries no `fstab.yaml`; `/fstab.yaml` answers 404.
- `/index.html` is served from the code bus (200, title "Airlock EDS Target demo"); `/scripts/demo-config.js` 200. The bare `/` answers 404 because the content folder is empty, so no Drive content is exposed.
- Pre-push: generator leak check passed (IDs only in `scripts/demo-config.js`), gitleaks clean, no `fixtures/`; generator tests 4/4 with the pinned bundle, 0 skipped.

## Loads (5 page loads, fresh headless Chromium contexts, no load testing)
| Load | Path | Hero | Offer box | Notice | Edge calls |
|---|---|---|---|---|---|
| v1 | `/index.html?audience=vip` | Hero A | VIP offer: 20% off | shown | set-consent 200, interact 200, collect 204 |
| v1 reload | `/index.html` | Hero A (sticky) | Control offer | shown | interact 200, collect 204 |
| v2 | `/index.html` | Hero B | Control offer | shown | set-consent 200, interact 200, collect 204 |
| v2 reload | `/index.html` | Hero B (sticky) | Control offer | shown | interact 200, collect 204 |
| v3 | `/index.html` | Hero B | Control offer | shown | set-consent 200, interact 200, collect 204 |

Both hero arms (A and B), VIP and non-VIP, and reload stickiness were seen. 0 page errors. The notice naming the first-party identifier cookies appears at the top of every load.

## Redaction
Only page copy, HTTP statuses and call names are recorded here: no IDs, request bodies, cookies or HARs. The claim is the same as run 2's: Target decisioning, display notifications and Analytics hit emission; no reporting or parity claim.

## Take-down (reminder)
Disable datastream `airlock-072-demo` first for abuse; deactivate the two Target activities; push a commit deleting the files and confirm 404; delete the adobe-rnd site config, remove the repo from the Code Sync installation and delete the repo.
