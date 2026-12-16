// Spec 071-85 (ADR-0074 D1): `debugEnabled` is set in the chamber file, `setDebug` is the sixth host command (its own ADR-0063 entry),
// and the chamber's debug log reaches the page console only after the main thread scrubs it. SR-02.1, SR-02.2 and E-19.2 are compared
// through the local receiving sink (ADR-0073): stock Alloy 2.31.1 on the main thread (the reference arm) against the REAL chamber, both in
// real Chromium, served only recorded bytes. The stock recordings are the local ones of 071-63 and 071-65 (no Edge traffic), under the
// owner grant /Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md
// (sha256 a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf). Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { bootAlloy } from "../adapters/eds/index.js";
import { ALLOY_HOST_COMMANDS, isAllowedCommand, refusalMessage } from "../connectors/alloy/host-commands.js";
import { scrubDebugLog } from "../adapters/eds/debug-log.js";
import { routeDebugLog } from "../connectors/alloy/debug-route.js";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const LANDING = "https://example.com/landing";
const rec63 = (scenario) => JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-63.json", "utf8")).scenarios[scenario];
const rec65 = (scenario) => JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-65.json", "utf8")).scenarios[scenario];

describe("071-85 setDebug is the sixth host command and the rest of the list is unchanged", () => {
  it("071-85 the allowlist is the five ADR-0063 commands plus setDebug, and a refusal names it", () => {
    expect(ALLOY_HOST_COMMANDS).toEqual(["getIdentity", "appendIdentityToUrl", "applyResponse", "getLibraryInfo", "createEventMergeId", "setDebug"]);
    expect(isAllowedCommand("setDebug")).toBe(true);
    expect(isAllowedCommand("configure")).toBe(false);
    expect(refusalMessage("bogus")).toContain("setDebug");
    expect(refusalMessage("configure")).toContain("set it through the bootAlloy options");
  });
});

describe("071-85 the page never sets debugEnabled", () => {
  const base = { bundleUrl: "/rig/alloy.min.js", datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg" };
  const pointer = /debugEnabled is set in the chamber config file airlock\/chambers\/alloy\.config\.js.*setDebug/;

  it("071-85 SR-02.2 a top-level debugEnabled is refused with a pointer to the chamber file and setDebug", async () => {
    await expect(bootAlloy({ ...base, debugEnabled: true })).rejects.toThrow(pointer);
    await expect(bootAlloy({ ...base, debugEnabled: false })).rejects.toThrow(pointer);
  });

  it("071-85 SR-02.2 chamberConfig.debugEnabled is refused the same way", async () => {
    await expect(bootAlloy({ ...base, chamberConfig: { debugEnabled: true } })).rejects.toThrow(pointer);
  });
});

describe("071-85 the debug log is scrubbed on the main thread", () => {
  it("071-85 a line is kept only for a known level, with string arguments, capped, control characters removed", () => {
    expect(scrubDebugLog({ level: "info", args: ["[alloy]", "setDebug command resolved. Result: {}"] })).toEqual({ level: "info", args: ["[alloy]", "setDebug command resolved. Result: {}"] });
    expect(scrubDebugLog({ level: "exec", args: ["x"] })).toBeNull();
    expect(scrubDebugLog({ level: "info", args: "x" })).toBeNull();
    expect(scrubDebugLog({ level: "info", args: [5, { a: 1 }, "a\u0000b\u001b[31m"] }).args).toEqual(["5", "[object Object]", "ab[31m"]);
    expect(scrubDebugLog({ level: "info", args: ["x".repeat(5000)] }).args[0].length).toBeLessThanOrEqual(2000);
    expect(scrubDebugLog({ level: "info", args: new Array(50).fill("a") }).args.length).toBeLessThanOrEqual(20);
  });

  it("071-85 identifiers and credentials in a line are redacted", () => {
    const ecid = "12345678901234567890123456789012345678";
    const out = scrubDebugLog({ level: "info", args: [`ECID ${ecid} Authorization: Bearer abc.def token=secret123`] }).args[0];
    expect(out).not.toContain(ecid);
    expect(out).not.toContain("abc.def");
    expect(out).not.toContain("secret123");
  });

  it("071-85 an ECID inside a URL-encoded value or glued to word characters is redacted", () => {
    const ecid = "12345678901234567890123456789012345678";
    const lines = [`adobe_mc=TS%3D1%7CMCMID%3D${ecid}%7CMCORGID%3DX`, `id _${ecid} and ecid${ecid}x`];
    for (const line of lines) expect(scrubDebugLog({ level: "info", args: [line] }).args[0]).not.toContain(ecid);
  });

  it("071-85 a kndctr identity cookie value is redacted", () => {
    const value = "CiYzODU1NzI5MDUxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ1Njc4UgcIlcGE";
    const cookie = `kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity=${value}; kndctr_908936ED5D35CC220A495CD4_AdobeOrg_cluster=or2`;
    const out = scrubDebugLog({ level: "info", args: [cookie, { note: `kndctr_ABC_AdobeOrg_identity: ${value}` }.note] }).args.join(" ");
    expect(out).not.toContain(value);
    expect(out).toContain("kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity");
  });

  it("071-85 a kndctr identity value in a state:store handle or meta.state.entries object is redacted, other cookies are kept", () => {
    const value = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE_6SfNBABGAEqA09SMjAA8AHHhP-knzQ=";
    const key = "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity";
    const plain = `{"payload":[{"key":"${key}","value":"${value}","maxAge":34128000},{"key":"kndctr_908936ED5D35CC220A495CD4_AdobeOrg_cluster","value":"or2","maxAge":1800}]}`;
    const entries = `{"meta":{"state":{"entries":[{"key":"${key}","value":"${value}"}]}}}`;
    const escaped = plain.replaceAll('"', '\\"');
    for (const line of [plain, entries, escaped]) {
      const out = scrubDebugLog({ level: "info", args: [line] }).args[0];
      expect(out).not.toContain(value);
      expect(out).toContain(key);
    }
    expect(scrubDebugLog({ level: "info", args: [plain] }).args[0]).toContain("or2");
  });

  it("071-85 a URL-encoded kndctr identity value (%3D separator) is redacted", () => {
    const value = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE_6SfNBABGAEqA09SMjAA8AHHhP-knzQ";
    const out = scrubDebugLog({ level: "info", args: [`kndctr_ORG_AdobeOrg_identity%3D${value}%3Bkndctr_ORG_AdobeOrg_cluster%3Dor2`] }).args[0];
    expect(out).not.toContain(value);
    expect(out).toContain("or2");
  });

  it("071-85 the identity value is redacted whatever the field order inside its object", () => {
    const v = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE_6SfNBABGAEqA09SMjAA8AHHhP";
    const k = "kndctr_ORG_AdobeOrg_identity";
    const shapes = [
      `{"value":"${v}","key":"${k}"}`,
      `{"key":"${k}","maxAge":34128000,"value":"${v}"}`,
      `{\\"key\\":\\"${k}\\",\\"maxAge\\":1,\\"value\\":\\"${v}\\"}`,
    ];
    for (const shape of shapes) expect(scrubDebugLog({ level: "info", args: [shape] }).args[0]).not.toContain(v);
    const other = scrubDebugLog({ level: "info", args: [`{"key":"kndctr_ORG_AdobeOrg_cluster","value":"or2"}`] }).args[0];
    expect(other).toContain("or2");
  });

  it("071-85 the identity value is redacted in nested, reordered and cut state:store objects", () => {
    const v = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE_6SfNBABGAEqA09SMjAA8AHHhP-knzQ=";
    const K = "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity";
    // The entry copied verbatim from test/fixtures/adobe-capture/s0-headless.json (a state:store handle, escaped inside a JSON string).
    const fixtureEntry = '{\\"key\\":\\"' + K + '\\",\\"value\\":\\"' + v + '\\",\\"maxAge\\":34128000,\\"attrs\\":{\\"SameSite\\":\\"None\\"}}';
    const raw = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/adobe-capture/s0-headless.json"), "utf8");
    expect(raw).toContain(fixtureEntry);
    const shapes = [
      fixtureEntry,
      fixtureEntry.replaceAll('\\"', '"'),
      fixtureEntry.replaceAll('\\"', '\\\\\\"'),
      `{"key":"${K}","attrs":{"SameSite":"None"},"value":"${v}"}`,
      `{"name":"${K}","value":"${v}","attrs":{"SameSite":"None"}}`,
      `{"key":"${K}","value":{"v":"${v}"}}`,
      `{"attrs":{"SameSite":"None"},"value":"${v}","key":"${K}"}`,
    ];
    for (const shape of shapes) expect(scrubDebugLog({ level: "info", args: [shape] }).args[0]).not.toContain(v.slice(0, 20));
    const two = scrubDebugLog({ level: "info", args: [`[{"key":"kndctr_O_AdobeOrg_cluster","value":"or2","attrs":{"a":1}},{"key":"${K}","value":"${v}"}]`] }).args[0];
    expect(two).toContain("or2");
    expect(two).not.toContain(v.slice(0, 20));
  });

  it("071-85 an identity object left open by the length cap, and a cut digit run, never leak a prefix", () => {
    const v = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE";
    const head = `{"key":"kndctr_ORG_AdobeOrg_identity","value":"${v}`;
    const out = scrubDebugLog({ level: "info", args: ["x".repeat(2000 - head.length + 30) + head] }).args[0];
    expect(out).not.toContain("CiY2");
    const ecid = "89587378449074269001234567890123456789";
    const cut = scrubDebugLog({ level: "info", args: [" ".repeat(1975) + `MCMID|${ecid}`] }).args[0];
    expect(cut).not.toMatch(/\d/);
  });

  it("071-85 pathological chamber input is scrubbed in bounded time and a value cut by the cap never escapes", () => {
    for (const unit of ["kndctr_-", "token-", "a-"]) {
      const t0 = performance.now();
      scrubDebugLog({ level: "info", args: [unit.repeat(40000)] });
      expect(performance.now() - t0).toBeLessThan(500);
    }
    const v = "A".repeat(80);
    const line = scrubDebugLog({ level: "info", args: ["x".repeat(1980) + `kndctr_ORG_AdobeOrg_identity=${v}`] }).args[0];
    expect(line).not.toMatch(/A{10}/);
  });

  it("071-85 escaped and double-escaped JSON-in-string keys are redacted too", () => {
    const K = "kndctr_ORG_AdobeOrg_identity";
    const v = "CiY2MDI1MDE4NzE1Mjc5MTQ4MzExNDI4OTk3Njk5NjU3MTA1ODc4NFISCMeE";
    for (const q of ['\\"', '\\\\\\"']) {
      const line = `{${q}${K}${q}:${q}${v}${q},${q}access_token${q}:${q}aaa111${q},${q}refresh_token${q}:${q}bbb222${q},${q}idToken${q}:${q}ccc333${q},${q}_cluster${q}:${q}or2${q}}`;
      const out = scrubDebugLog({ level: "info", args: [line] }).args[0];
      for (const leaked of [v.slice(0, 20), "aaa111", "bbb222", "ccc333"]) expect(out).not.toContain(leaked);
      expect(out).toContain("or2");
    }
  });

  it("071-85 snake_case and camelCase token keys are redacted too", () => {
    const out = scrubDebugLog({ level: "info", args: ['{"access_token":"aaa111","id_token":"bbb222","refresh_token":"ccc333","idToken":"ddd444"} refresh_token=eee555'] }).args[0];
    for (const v of ["aaa111", "bbb222", "ccc333", "ddd444", "eee555"]) expect(out).not.toContain(v);
  });
});

describe("071-85 the chamber routes only Alloy's own logger lines through the scrubbed relay", () => {
  const route = () => {
    const native = { warn: vi.fn(), log: vi.fn() };
    const posted = [];
    const scope = { console: { ...native } };
    routeDebugLog(scope, (type, data) => posted.push({ type, ...data }));
    return { scope, native, posted };
  };

  it("071-85 E-19.2 a component logger line (\"[alloy] [Identity]\" prefix) is posted as debug-log and never written to the worker console", () => {
    const { scope, native, posted } = route();
    scope.console.warn("[alloy] [Identity]", "Unable to append identity to url. Consent is pending.");
    scope.console.warn("[alloy] [Identity] Unable to append identity to url. Consent is pending.");
    expect(posted).toHaveLength(2);
    expect(posted[0]).toMatchObject({ type: "debug-log", level: "warn" });
    expect(native.warn).not.toHaveBeenCalled();
  });

  it("071-85 SR-02.1 the bare instance prefix is posted as debug-log", () => {
    const { scope, native, posted } = route();
    scope.console.log("[alloy]", "Executing getLibraryInfo command.");
    expect(posted).toHaveLength(1);
    expect(native.log).not.toHaveBeenCalled();
  });

  it("071-85 a chamber-file hook's own console line stays on the worker console and is not posted", () => {
    const { scope, native, posted } = route();
    scope.console.log("HOOKCALL");
    scope.console.log("[hook] value", 1);
    scope.console.log("[something else]", "x");
    expect(posted).toEqual([]);
    expect(native.log).toHaveBeenCalledTimes(3);
  });
});

describe.runIf(real)("071-85 debug (real Chromium, sink-served)", () => {
  let browser;
  const sinks = [];
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => {
    await browser?.close();
    if (guarded && sinks.length) {
      const ledgers = sinks.map(({ row, sink }) => ({ row, ledger: sink.ledger() }));
      const ledger = {
        schema: "airlock-sink-ledger/1",
        boundAddress: ledgers[0].ledger.boundAddress,
        received: ledgers.reduce((n, l) => n + l.ledger.received, 0),
        relayed: ledgers.reduce((n, l) => n + l.ledger.relayed, 0),
        served: ledgers.reduce((n, l) => n + l.ledger.served, 0),
        refused: ledgers.reduce((n, l) => n + l.ledger.refused, 0),
        launchArgs: launchArgsUsed(),
        records: ledgers.flatMap(({ row, ledger: l }) => l.records.map((r) => ({ row, ...r }))),
      };
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-85", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
    const out = [];
    for (const [cmd, opts] of calls) out.push(await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) })));
    return out;
  }, { config, calls });
  const chamberRun = (page, calls) => page.evaluate(async (calls) => {
    const out = [];
    for (const [cmd, opts] of calls) {
      try { out.push({ ok: JSON.parse(JSON.stringify((await window.__handle.command(cmd, opts)) ?? null)) }); } catch (e) { out.push({ err: String(e && e.message) }); }
    }
    return out;
  }, calls);
  // Stock gets the config option the chamber file carries; both arms run the same calls and each arm's page console is kept.
  const pair = async (row, { stockConfig, file, bootOptions = {}, calls, chamberMessages }) => {
    const fixture = "s6-in";
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, chamberConfigFile: file, bootOptions: { consentHold: null, ...bootOptions }, respond: respondFrom(sink, "chamber"), run: (page) => { if (chamberMessages) page.on("console", (m) => chamberMessages.push({ text: m.text(), worker: m.worker() })); return chamberRun(page, calls); } });
    return { stock: stock.results.run, chamber: chamber.results.run, stockLogs: stock.logs.filter((l) => l.startsWith("[stockAlloy]")).map((l) => l.replace("[stockAlloy]", "[alloy]")), chamberLogs: chamber.logs.filter((l) => l.startsWith("[alloy]")), ledger: sink.ledger().records };
  };
  const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
  const FILE_ON = join(ROOT_DIR, "rig/alloy-debug-on-config.js");

  it("071-85 SR-02.2 debugEnabled in the chamber file starts debug logging at configure: getLibraryInfo reports it and the log reaches the page console, as on stock", async () => {
    const r = await pair("SR-02.2", { stockConfig: { debugEnabled: true }, file: FILE_ON, calls: [["getLibraryInfo", {}]] });
    // SR-02.2: stock reports debugEnabled true from the configuration (the 071-63 recording); the chamber arm reports the same.
    expect(r.stock[0].ok.libraryInfo.configs.debugEnabled).toBe(rec63("debug-config").result.lib.debugEnabled);
    expect(r.chamber[0].ok.libraryInfo.configs.debugEnabled).toBe(true);
    expect(r.chamberLogs.some((l) => /Executing getLibraryInfo command/.test(l))).toBe(true);
    expect(r.stockLogs.some((l) => /Instance configured\. Computed configuration/.test(l))).toBe(true);
    expect(r.chamberLogs.some((l) => /Instance configured\. Computed configuration/.test(l))).toBe(true);
    expect(r.ledger).toEqual([]);
  }, T);

  it("071-85 SR-02.2 without the file setting, no log line reaches the page console", async () => {
    const r = await pair("SR-02.2", { stockConfig: { debugEnabled: false }, file: null, calls: [["getLibraryInfo", {}]] });
    // SR-02.2: debug off by default; the chamber posts nothing and the page console stays free of alloy lines.
    expect(r.stockLogs).toEqual([]);
    expect(r.chamberLogs).toEqual([]);
  }, T);

  it("071-85 SR-02.1 setDebug switches the log on and off, resolving {} like stock", async () => {
    const r = await pair("SR-02.1", { stockConfig: {}, file: null, calls: [["setDebug", { enabled: true }], ["getLibraryInfo", {}], ["setDebug", { enabled: false }], ["getLibraryInfo", {}]] });
    // SR-02.1: stock resolves setDebug with {} (the 071-63 recording) and so does the chamber; the toggle is read by getLibraryInfo the same on both arms.
    expect(r.stock[0]).toEqual(rec63("debug-on-off").result.on);
    expect(r.chamber[0]).toEqual(r.stock[0]);
    expect(r.chamber[1].ok.libraryInfo.configs.debugEnabled).toBe(r.stock[1].ok.libraryInfo.configs.debugEnabled);
    expect(r.chamber[2]).toEqual(r.stock[2]);
    // SR-02.1: after setDebug true the log shows the getLibraryInfo lines on both arms; after setDebug false only the closing setDebug line was logged.
    expect(r.chamberLogs.some((l) => /setDebug command resolved/.test(l))).toBe(r.stockLogs.some((l) => /setDebug command resolved/.test(l)));
    expect(r.chamberLogs.some((l) => /Executing getLibraryInfo command/.test(l))).toBe(true);
    expect(r.chamberLogs.filter((l) => /Executing getLibraryInfo command/.test(l)).length).toBe(1);
    expect(r.chamberLogs.filter((l) => /Executing getLibraryInfo command/.test(l)).length).toBe(r.stockLogs.filter((l) => /Executing getLibraryInfo command/.test(l)).length);
    expect(r.ledger).toEqual([]);
  }, T);

  it("071-85 E-19.2 with consent pending appendIdentityToUrl warns on the page console and returns its options unchanged, as on stock", async () => {
    const chamberMessages = [];
    const r = await pair("E-19.2", { chamberMessages, stockConfig: { defaultConsent: "pending", debugEnabled: true }, file: FILE_ON, bootOptions: { defaultConsent: "pending" }, calls: [["appendIdentityToUrl", { url: LANDING }]] });
    const warning = rec65("append-identity-pending").console.find((l) => /Consent is pending/.test(l)).replace(/^warning: /, "");
    // E-19.2: the recorded stock warning, then the same warning from the chamber arm through the scrubbed relay, and the same unchanged result.
    expect(r.stockLogs).toContain(warning);
    expect(r.chamberLogs).toContain(warning);
    // E-19.2: the chamber's line reached the page console through the relay, not from the worker's own console.
    const seen = chamberMessages.filter((m) => m.text === warning);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((m) => m.worker === null)).toBe(true);
    expect(r.stock[0]).toEqual(rec65("append-identity-pending").result.appendIdentityToUrl);
    expect(r.chamber[0]).toEqual(r.stock[0]);
    expect(r.ledger).toEqual([]);
  }, T);
});
