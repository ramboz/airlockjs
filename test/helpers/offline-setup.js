// vitest setupFile for vitest.offline.config.js: every test file runs behind the 071-56 offline guard.
import { afterAll, afterEach, beforeEach, expect } from "vitest";
import { assertClean, beginTest, installGuard, writeLedger } from "./offline-guard.js";

installGuard();
globalThis.__airlockOfflineGuard = true;

beforeEach(() => beginTest(expect.getState().testPath, expect.getState().currentTestName));
afterEach(() => assertClean());
afterAll(() => writeLedger(expect.getState().testPath));
