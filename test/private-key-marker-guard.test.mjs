import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { URL } from "node:url";

// Matches any PEM private-key BEGIN line (RSA, EC, OPENSSH, DSA, ENCRYPTED, plain) written as one literal.
const MARKER = /-----BEGIN (?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY(?: BLOCK)?-----/;

describe("private-key marker guard", () => {
  it("recognises every variant (the pattern itself is not vacuous)", () => {
    for (const kind of ["", "RSA ", "EC ", "DSA ", "OPENSSH ", "ENCRYPTED "]) {
      expect(MARKER.test("-----BEGIN " + kind + "PRIVATE" + " KEY-----")).toBe(true);
    }
  });

  it("fixture checks source has no contiguous private-key marker literal", () => {
    const source = readFileSync(new URL("../rig/fixture-checks.test.mjs", import.meta.url), "utf8");
    expect(MARKER.test(source)).toBe(false);
  });
});
