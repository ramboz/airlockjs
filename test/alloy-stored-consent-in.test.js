import { describe, it, expect } from "vitest";
import { storedAlloyConsentIn, storedAlloyGrantIn } from "../connectors/alloy/consent.js";

// 071-94 (SR-27.2): only a stored `general=in` consent cookie of the configured org counts.
const ORG = "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg";
const KEY = "kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_consent";

describe("storedAlloyConsentIn", () => {
  it("is true for general=in of the configured org, among other cookies", () => {
    expect(storedAlloyConsentIn(`a=1; ${KEY}=general=in; b=2`, ORG)).toBe(true);
  });
  it("accepts a URL-encoded value", () => {
    expect(storedAlloyConsentIn(`${KEY}=general%3Din`, ORG)).toBe(true);
  });
  it("is false for general=out, a malformed value, an undecodable value and a missing cookie", () => {
    expect(storedAlloyConsentIn(`${KEY}=general=out`, ORG)).toBe(false);
    expect(storedAlloyConsentIn(`${KEY}=general=in2`, ORG)).toBe(false);
    expect(storedAlloyConsentIn(`${KEY}=garbage`, ORG)).toBe(false);
    expect(storedAlloyConsentIn(`${KEY}=%E0%A4%A`, ORG)).toBe(false);
    expect(storedAlloyConsentIn("a=1; b=2", ORG)).toBe(false);
    expect(storedAlloyConsentIn("", ORG)).toBe(false);
  });
  it("is false for another org's cookie", () => {
    expect(storedAlloyConsentIn("kndctr_0000000000000000000000AA_AdobeOrg_consent=general=in", ORG)).toBe(false);
  });
  it("is false without an orgId or a cookie string", () => {
    expect(storedAlloyConsentIn(`${KEY}=general=in`, undefined)).toBe(false);
    expect(storedAlloyConsentIn(`${KEY}=general=in`, "")).toBe(false);
    expect(storedAlloyConsentIn(undefined, ORG)).toBe(false);
  });
  it("uses the first cookie of a duplicated name", () => {
    expect(storedAlloyConsentIn(`${KEY}=general=in; ${KEY}=general=out`, ORG)).toBe(true);
    expect(storedAlloyConsentIn(`${KEY}=general=out; ${KEY}=general=in`, ORG)).toBe(false);
  });
});

describe("storedAlloyGrantIn", () => {
  const ID = "kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_identity";
  it("needs general=in and a non-empty identity of the same org", () => {
    expect(storedAlloyGrantIn(`${ID}=abc; ${KEY}=general=in`, ORG)).toBe(true);
    expect(storedAlloyGrantIn(`${ID}=abc; ${KEY}=general=out`, ORG)).toBe(false);
    expect(storedAlloyGrantIn(`${ID}=abc; ${KEY}=garbage`, ORG)).toBe(false);
  });
  it("rejects an empty identity value and a consent-only jar", () => {
    expect(storedAlloyGrantIn(`${ID}=; ${KEY}=general=in`, ORG)).toBe(false);
    expect(storedAlloyGrantIn(`${KEY}=general=in`, ORG)).toBe(false);
  });
  it("reads the first identity cookie, as stock does", () => {
    expect(storedAlloyGrantIn(`${ID}=; ${ID}=abc; ${KEY}=general=in`, ORG)).toBe(false);
    expect(storedAlloyGrantIn(`${ID}=abc; ${ID}=; ${KEY}=general=in`, ORG)).toBe(true);
  });
  it("rejects another org's identity cookie", () => {
    expect(storedAlloyGrantIn(`kndctr_0000000000000000000000AA_AdobeOrg_identity=abc; ${KEY}=general=in`, ORG)).toBe(false);
  });
});
