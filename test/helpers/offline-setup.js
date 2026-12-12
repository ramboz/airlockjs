// vitest setupFile for vitest.offline.config.js: every test file runs behind the 071-56 offline guard.
import { afterAll, afterEach, beforeEach, expect } from "vitest";
import { assertClean, assertNoHookViolations, beginTest, endTest, installGuard, writeLedger } from "./offline-guard.js";

installGuard();
globalThis.__airlockOfflineGuard = true;

beforeEach(() => beginTest(expect.getState().testPath, expect.getState().currentTestName));
afterEach(() => { try { assertClean(); } finally { endTest(); } });
afterAll(() => {
  writeLedger(expect.getState().testPath);
  assertNoHookViolations(expect.getState().testPath);
});
