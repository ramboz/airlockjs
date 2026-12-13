// Contract stability guard — spec 012 additive-only guard (012-01 AC6; extended
// by 012-03 decisions + 012-04 `purposes` pins; 037-01 extends it again for the
// 1.0 API pin, ADR-0017 — the seams.d.ts driver interfaces + the adopter
// boot/handle shape, both previously unguarded per the slice's DoR).
//
// AC6: "Contract signatures unchanged (additive-only) + GA4 green." Every
// existing PINNED signature in contracts/capability.d.ts and
// contracts/connector.d.ts must stay byte-identical across this slice; new
// surface (e.g. AC3's `cookies.sync { readSync, writeSync }`) is additive and
// must NOT trip this guard.
//
// This file pins each load-bearing signature as a literal substring of the
// live .d.ts source text (read from disk, not re-typed from memory of the
// contract). A signature that is CHANGED or REMOVED makes the matching
// `toContain` fail; a signature that is merely ADDED elsewhere in the file
// never touches these assertions, so additions are free. This is a read-only
// guard — it never writes to contracts/**.
//
// The other half of AC6 ("GA4 green") is NOT re-implemented here: it is
// covered by the existing test/ga4-map.test.js, test/ga4-cookies.test.js, and
// test/ga4-purchase.test.js suites, which run unchanged as part of the same
// `vitest run` this guard is part of.
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { boot, bootEdsAnalytics, bootMetaPixel } from "../adapters/eds/index.js";

const capabilityDts = readFileSync(
  new URL("../contracts/capability.d.ts", import.meta.url),
  "utf8",
);
const connectorDts = readFileSync(
  new URL("../contracts/connector.d.ts", import.meta.url),
  "utf8",
);
const seamsDts = readFileSync(
  new URL("../contracts/seams.d.ts", import.meta.url),
  "utf8",
);

describe("contract stability guard (spec 012-01 AC6 — additive-only)", () => {
  describe("contracts/capability.d.ts — async cookie surface (pre-AC3, must stay byte-identical)", () => {
    it("pins the async get(name) signature", () => {
      expect(capabilityDts).toContain("get(name: string): Promise<string | null>;");
    });

    it("pins the async set(name, value, opts?) signature", () => {
      expect(capabilityDts).toContain(
        "set(name: string, value: string, opts?: CookieOptions): Promise<void>;",
      );
    });
  });

  describe("contracts/connector.d.ts — Connector.handle signature", () => {
    it("pins handle(event) returning EgressRequest[] | Promise<EgressRequest[]>", () => {
      expect(connectorDts).toContain(
        "handle(event: AirlockEvent): EgressRequest[] | Promise<EgressRequest[]>;",
      );
    });
  });

  describe("contracts/connector.d.ts — ConnectorManifest fields", () => {
    it("pins name: string", () => {
      expect(connectorDts).toContain("readonly name: string;");
    });

    it("pins events: readonly string[]", () => {
      expect(connectorDts).toContain("readonly events: readonly string[];");
    });

    it("pins reads: readonly string[]", () => {
      expect(connectorDts).toContain("readonly reads: readonly string[];");
    });

    it("pins capabilities: CapabilityRequest", () => {
      expect(connectorDts).toContain("readonly capabilities: CapabilityRequest;");
    });

    it("pins endpoints?: readonly string[]", () => {
      expect(connectorDts).toContain("readonly endpoints?: readonly string[];");
    });
  });

  describe("contracts/connector.d.ts — 012-04 additive `purposes` annotation (ADR-0007)", () => {
    // 012-04 ADDS a purpose annotation to ConnectorManifest (ADR-0007: the manifest
    // tags declared capabilities/endpoints/reads with the consent purpose(s) each
    // serves). It is ADDITIVE — every pre-012-04 signature above stays byte-identical
    // (the `endpoints?` pin above must remain green), so the additive-only guarantee
    // (AC5) holds and MVP3 enforcement is a switch-flip, not a breaking retrofit.
    it("pins the new purposes? field is PRESENT on ConnectorManifest (additive guard)", () => {
      expect(connectorDts).toContain("readonly purposes?: ConnectorPurposes;");
    });

    it("exports the ConnectorPurposes annotation shape", () => {
      expect(connectorDts).toContain("interface ConnectorPurposes");
    });

    it("the additive purposes field did NOT disturb the pinned endpoints? signature (still byte-identical)", () => {
      expect(connectorDts).toContain("readonly endpoints?: readonly string[];");
    });
  });

  describe("contracts/capability.d.ts — prior decisions surface stays byte-identical (012-04 must not touch it)", () => {
    // 012-04 is declaration-only; the decisions capability (012-03) is untouched.
    // Pin decisions.fetch + deliver so an accidental edit to this pinned peer trips
    // the guard (they are not otherwise in this file).
    it("pins the deferred decisions.fetch pull peer", () => {
      expect(capabilityDts).toContain("fetch(scopes: readonly string[]): Promise<readonly Decision[]>;");
    });

    it("pins the 012-03 decisions.deliver push signature", () => {
      expect(capabilityDts).toContain("deliver(decisions: readonly Decision[]): void;");
    });
  });

  describe("contracts/connector.d.ts — EgressRequest fields", () => {
    it("pins url: string", () => {
      expect(connectorDts).toContain("readonly url: string;");
    });

    it('pins method?: "POST" | "GET"', () => {
      expect(connectorDts).toContain('readonly method?: "POST" | "GET";');
    });

    it("pins headers?: Readonly<Record<string, string>>", () => {
      expect(connectorDts).toContain("readonly headers?: Readonly<Record<string, string>>;");
    });

    it("pins body?: string | ArrayBufferView", () => {
      expect(connectorDts).toContain("readonly body?: string | ArrayBufferView;");
    });

    it("pins unloadCritical?: boolean", () => {
      expect(connectorDts).toContain("readonly unloadCritical?: boolean;");
    });
  });

  describe("contracts/connector.d.ts — ConnectorFactory signature", () => {
    it("pins the ConnectorFactory type alias", () => {
      expect(connectorDts).toContain(
        "export type ConnectorFactory = (config: Readonly<Record<string, unknown>>) => Connector;",
      );
    });
  });

  describe("contracts/capability.d.ts — 014-01 additive `egress.dispatch` capability (ADR-0010)", () => {
    // 014-01 ADDS the round-trip egress capability (ADR-0010): the wrapped-SDK
    // archetype's declared-AND-gated request/RESPONSE dispatch. ADDITIVE —
    // every pre-014-01 signature pinned elsewhere in this file stays
    // byte-identical; this only pins the NEW surface so a later slice cannot
    // silently narrow/change it before the MVP3 seal binds to it.
    it("pins the egress?.dispatch(req) method signature on GrantedCapabilities", () => {
      expect(capabilityDts).toContain("readonly egress?: {");
      expect(capabilityDts).toContain("dispatch(req: EgressDispatchRequest): Promise<EgressDispatchResponse>;");
    });

    it("pins the EgressDispatchRequest shape", () => {
      expect(capabilityDts).toContain("export interface EgressDispatchRequest {");
      expect(capabilityDts).toContain("readonly url: string;");
      expect(capabilityDts).toContain("readonly method?: string;");
      expect(capabilityDts).toContain("readonly headers?: Record<string, string>;");
      expect(capabilityDts).toContain("readonly body?: string;");
    });

    it("pins the EgressDispatchResponse shape", () => {
      expect(capabilityDts).toContain("export interface EgressDispatchResponse {");
      expect(capabilityDts).toContain("readonly status: number;");
      expect(capabilityDts).toContain("readonly statusText?: string;");
      // the response also carries headers? (declared in EgressDispatchResponse) — pin
      // it so the full serialized shape (per ADR-0010) is guarded, not just status/body.
      expect(capabilityDts).toContain("readonly headers?: Record<string, string>;");
      expect(capabilityDts).toContain("readonly body: string;");
    });

    it("pins the cookies.reconcile write-back sink signature (014-01 — documented, not an undocumented parallel)", () => {
      expect(capabilityDts).toContain("reconcile?(setCookie: string, withServerAttrs?: string): void;");
    });
  });

  describe("contracts/capability.d.ts — 018-02 AC3: DomHandle + `decisions` shapes pinned; decisions.fetch loud-not-built", () => {
    // 018-02 tracked-debt item (f), refinement-todo.md: `decisions.fetch` was a
    // silent no-op (`async () => []`), ambiguous between "no decisions this
    // cycle" and "not built" — unlike insertAfterInteraction (dom.js), which
    // rejects loudly. This block pins the DomHandle shape (not previously
    // guarded at all) and re-affirms the decisions.fetch/deliver .d.ts
    // signatures pinned above, then asserts the ACTUAL granted-capability
    // construction (connectors/alloy/alloy-chamber.worker.js, the only site
    // that builds it) makes `fetch` loud.
    it("pins the DomHandle interface — id, release(), and the optional fill(content) (previously unguarded)", () => {
      expect(capabilityDts).toContain("export interface DomHandle {");
      expect(capabilityDts).toContain("readonly id: string;");
      expect(capabilityDts).toContain("release(): void;");
      expect(capabilityDts).toContain("fill?(content: string): void;");
    });

    it("re-affirms the decisions shape's fetch/deliver .d.ts signatures (already pinned above by 012-04) stay in place", () => {
      expect(capabilityDts).toContain("fetch(scopes: readonly string[]): Promise<readonly Decision[]>;");
      expect(capabilityDts).toContain("deliver(decisions: readonly Decision[]): void;");
    });

    it("the granted decisions.fetch (alloy-chamber.worker.js) is LOUD-not-built — no longer a silent `async () => []`", () => {
      const chamberSrc = readFileSync(
        new URL("../connectors/alloy/alloy-chamber.worker.js", import.meta.url),
        "utf8",
      );
      // Bound the search to the granted `decisions` capability object literal
      // (buildCaps), not the whole file — a precise pin, not a loose grep.
      const start = chamberSrc.indexOf("decisions: {");
      expect(start).toBeGreaterThan(-1);
      const decisionsBlock = chamberSrc.slice(start, start + 800);

      expect(decisionsBlock).not.toMatch(/fetch:\s*async\s*\(\)\s*=>\s*\[\]/);
      expect(decisionsBlock).toMatch(/fetch:\s*async\s*\(\)\s*=>\s*{[\s\S]*?throw new Error\(/);
      expect(decisionsBlock).toMatch(/declared-not-built/);
      // deliver stays BUILT (the push channel alloy actually uses) — never
      // collaterally hollowed out while making fetch loud.
      expect(decisionsBlock).toMatch(/deliver:\s*\(decisions\)\s*=>\s*{\s*post\(\s*["']decisions["']/);
    });
  });

  describe("contracts/capability.d.ts — 018-02 additive `ReserveSpaceSpec.grow` opt-out (AC1)", () => {
    // AC1: the reserved box clips an over-tall fill by default (a CWV-safety
    // default); `grow: true` opts a specific reserve OUT of the clip. Additive
    // field on the pinned ReserveSpaceSpec — selector/minHeight stay
    // byte-identical.
    it("pins the new grow? opt-out field is PRESENT on ReserveSpaceSpec (additive guard)", () => {
      expect(capabilityDts).toContain("readonly grow?: boolean;");
    });

    it("the additive grow field did NOT disturb the pinned selector/minHeight signatures (still byte-identical)", () => {
      expect(capabilityDts).toContain("readonly selector: string;");
      expect(capabilityDts).toContain("readonly minHeight: number;");
    });
  });

  describe("additive-only: AC3's new sync surface does not break this guard", () => {
    it("the sync cookie surface added by AC3 is present alongside the pinned async get/set, not in place of them", () => {
      // This guard's job is to fail on CHANGE/REMOVAL of a pinned signature,
      // never on an addition. The sync surface below is exercised by its own
      // dedicated suite (alloy-sync-cookie-cache.test.js); it is asserted here
      // only to document that its presence is compatible with the guard, not
      // to duplicate its coverage.
      expect(capabilityDts).toContain("readSync(): string;");
      expect(capabilityDts).toContain("writeSync(setCookie: string): void;");
    });
  });

  describe("contracts/seams.d.ts — 037-01 (the 1.0 API pin, ADR-0017): both seam driver interfaces, previously unguarded", () => {
    // seams.d.ts was read + typechecked but never substring-pinned before this slice (the
    // DoR explicitly names this a gap: "seams.d.ts + the boot/handle shape are NOT guarded").
    // ADR-0017 item 5 freezes both driver interfaces (honestly, as proven-for-one).
    it("pins the DecisionSourceDriver interface + its decide(request) signature", () => {
      expect(seamsDts).toContain("export interface DecisionSourceDriver {");
      expect(seamsDts).toContain(
        "decide(request: DecisionRequest): DecisionResult | Promise<DecisionResult>;",
      );
    });

    it("pins the DecisionRequest/DecisionResult request/result shapes", () => {
      expect(seamsDts).toContain("export interface DecisionRequest {");
      expect(seamsDts).toContain("readonly scope: string;");
      expect(seamsDts).toContain("readonly audiences?: readonly string[];");
      expect(seamsDts).toContain("export interface DecisionResult {");
      expect(seamsDts).toContain("readonly variant: string;");
      expect(seamsDts).toContain("readonly apply?: unknown;");
    });

    it("pins the EgressDriver interface + its dispatch(request) signature", () => {
      expect(seamsDts).toContain("export interface EgressDriver {");
      expect(seamsDts).toContain("dispatch(request: SealedEgressRequest): Promise<EgressResult>;");
    });

    it("pins the SealedEgressRequest/EgressResult request/result shapes", () => {
      expect(seamsDts).toContain("export interface SealedEgressRequest {");
      expect(seamsDts).toContain("readonly url: string;");
      expect(seamsDts).toContain('readonly method: "POST" | "GET";');
      expect(seamsDts).toContain("readonly headers?: Readonly<Record<string, string>>;");
      expect(seamsDts).toContain("readonly body?: string | ArrayBufferView;");
      expect(seamsDts).toContain("readonly unloadCritical?: boolean;");
      expect(seamsDts).toContain("export interface EgressResult {");
      expect(seamsDts).toContain('readonly status: "sent" | "sent-unknown" | "held";');
    });
  });

  describe("adopter boot/handle shape — 037-01 (the 1.0 API pin, ADR-0017 item 6): the installed `window.airlock` handle is EXACTLY the frozen 7-method shape", () => {
    // Runtime shape assertion (not a .d.ts substring pin — there is no boot/handle .d.ts): boot
    // through BOTH entrypoints ADR-0017 names (`bootEdsAnalytics()` and `boot(config)`) and
    // inspect the INSTALLED `window.airlock`'s OWN keys. `accepts` (037-01 AC3) must be absent —
    // it is an internal fan-out detail, excluded from the frozen handle by design. Mirrors the
    // eds-boot suites' established boot+inspect pattern (test/eds-boot-config.test.js).
    const FROZEN_HANDLE_KEYS = ["push", "pushCritical", "setConsent", "getState", "flushNow", "stats", "dispose"];

    class MinimalWorker {
      constructor(url) { this.url = String(url); }
      postMessage() {}
      addEventListener() {}
      removeEventListener() {}
      terminate() {}
    }

    beforeEach(() => {
      vi.stubGlobal("window", {});
      vi.stubGlobal("Worker", MinimalWorker);
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve()));
      vi.stubGlobal("addEventListener", () => {});
      vi.stubGlobal("removeEventListener", () => {});
      vi.stubGlobal("requestIdleCallback", (cb) => { cb({ didTimeout: false, timeRemaining: () => 0 }); return 1; });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("bootEdsAnalytics()'s installed handle has EXACTLY the frozen 7 keys — no accepts", async () => {
      await bootEdsAnalytics({ ctx: { clientId: "1.1", sessionId: "2" } });
      expect(Object.keys(window.airlock).sort()).toEqual([...FROZEN_HANDLE_KEYS].sort());
      expect("accepts" in window.airlock).toBe(false);
    });

    it("boot(config)'s installed composite handle has EXACTLY the frozen 7 keys — no accepts", async () => {
      await boot({ connectors: [{ type: "ga4", ctx: { clientId: "1.1", sessionId: "2" } }] });
      expect(Object.keys(window.airlock).sort()).toEqual([...FROZEN_HANDLE_KEYS].sort());
      expect("accepts" in window.airlock).toBe(false);
    });

    it("bootMetaPixel()'s handle gains `setIdentity` — an ADDITIVE extension, not a breaking change to the frozen shape", async () => {
      const handle = await bootMetaPixel({});
      // 026-04: additive method — ADR-0017 frozen surface allows additive, non-breaking extensions.
      expect(typeof handle.setIdentity).toBe("function");
    });
  });
});
