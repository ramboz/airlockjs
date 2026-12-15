// 071-96: the Adobe-path budget's chamber arm runs the pinned stock aem-martech, whose own hook it installs with
// `alloy("configure", { onBeforeEventSend })`. The public wrapper rejects that function (ADR-0074 mode 4), so the arm used to report
// the rejection and produce no sample. The rig installs the hook the way the library does, through the module-internal
// library bridge (rig/adapter-entry.js); the public wrapper and every budget band are unchanged.
// Gated: AIRLOCK_REAL_CHROMIUM=1 and the pinned third-party files in AIRLOCK_MARTECH_DIR (nothing is fetched by this test).
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.env.AIRLOCK_MARTECH_DIR;
const ready = process.env.AIRLOCK_REAL_CHROMIUM === "1" && !!dir && existsSync(join(dir, "index.js")) && !!process.env.AIRLOCK_ALLOY_BUNDLE;

describe.runIf(ready)("071-96 path-budget chamber arm with the stock aem-martech hook (real Chromium)", () => {
  it("measures all three arms, with no error, a rendered offer, the edge calls and the stock hook having run in the chamber arm", () => {
    let out;
    let status = 0;
    try {
      out = execFileSync("node", ["rig/adobe-path-budget.mjs"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, ADOBE_PATH_N: "1", ADOBE_PATH_DELAY_MS: "20", AIRLOCK_OFFLINE: "1" }, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26, timeout: 100000 });
    } catch (e) { status = e.status ?? 1; out = String(e.stdout || ""); }
    // A hung or failed run leaves no record: the assertions below then fail on the empty arm, not on a parse error.
    const rec = out.includes("{") ? JSON.parse(out.slice(out.indexOf("{"))) : { errors: ["no record (run hung or failed)"], samples: { chamber: [] } };
    expect(rec.errors).toEqual([]);
    expect(rec.samples.chamber).toHaveLength(1);
    const c = rec.samples.chamber[0];
    expect(c.error).toBeNull();
    expect(c.complete).toBe(true);
    expect(c.rendered).toBe(true);
    expect(c.edge_calls).toBeGreaterThanOrEqual(3);
    expect(c.hook_calls).toBeGreaterThanOrEqual(3);
    expect(status).toBe(0);
  }, 180000);
});
