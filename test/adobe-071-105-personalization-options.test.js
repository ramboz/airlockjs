// Spec 071-105 (SR-29.1, SR-29.2, SR-06; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a):
// `prehidingStyle` and `targetMigrationEnabled` compared between the pinned stock bundle recorded locally with its request held
// (test/fixtures/adobe-capture/local-recording-071-105.json, `rig/adobe-local-recording.mjs --slice=071-105`, 0 outbound, no response served)
// and the Airlock arm (the real chamber and seam in real Chromium). Gated like the other real-browser tests and counted only from the guarded
// offline run (071-56). Each anchored assertion carries its row ID within two lines (R56-6); a row whose arms diverge is pinned open and NOT accepted.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PERSONALIZATION_KEYS_105_SPECS } from "../rig/adobe-local-recording.mjs";

const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-105.json", "utf8"));

describe("071-105 the recording is local, held and answers nothing", () => {
  it("071-105 the recording made no outbound request and served no response", () => {
    expect(RECORDING.provenance.slice).toBe("071-105");
    expect(RECORDING.provenance.outbound_requests).toBe(0);
    for (const [name, sc] of Object.entries(RECORDING.scenarios)) {
      expect(sc.outbound, name).toEqual([]);
      expect(JSON.stringify(sc)).not.toMatch(/"response_body"|"response":/);
    }
    expect(Object.keys(RECORDING.scenarios).sort()).toEqual(Object.keys(PERSONALIZATION_KEYS_105_SPECS).sort());
  });
});
