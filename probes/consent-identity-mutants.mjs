// 071-52: executes each documented mutant against the slice's tests and requires them to FAIL (non-equivalent).
// Usage: node probes/consent-identity-mutants.mjs   (offline; restores every source afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const BR = "adapters/eds/alloy-bridge.js";
const IX = "adapters/eds/index.js";
const WH = "core/wrapped-sdk-host.js";
const CN = "connectors/alloy/connector.js";
const WK = "connectors/alloy/alloy-chamber.worker.js";
const TESTS = ["test/adobe-071-52-consent-identity-map.test.js", "test/wrapped-sdk-host-opt-out-identity.test.js"];
// [name, [file, from, to], ...]
const M = [
  ["M1 bridge reject dropped", [BR, 'if (mapBad) throw new Error("setConsent: identityMap is not a valid identity map");', ""]],
  ["M1b bridge reject: top-level only", [BR, "try { mapBad = identityMapRejected(options.identityMap); } catch { mapBad = true; }", "mapBad = options.identityMap != null && (typeof options.identityMap !== \"object\" || Array.isArray(options.identityMap));"]],
  ["M2b no reject in setAdobeConsent", [IX, "if (mapBad) return refuse(", "if (false) return refuse("]],
  ["M3 map not passed to the handle (Adobe 2.0 branch)", [BR, "mapOpts ? handle.setAdobeConsent(options.consent, mapOpts) :", "false ? 0 :"]],
  ["M4 second chamber message", [IX, "...(carry && pageMap ? { identityMap: pageMap } : {}) }); sent = true;", "}); if (carry && pageMap) worker.postMessage({ type: \"adobeConsent\", id, consent: r.consent, identityMap: pageMap }); sent = true;"]],
  ["M5 forward unchecked", [WH, "if (chosen !== undefined) kept[key] = chosen;", "kept[key] = parsed[key];"]],
  ["M5e equality instead of containment", [WH, "const contained = registered.filter((r) => mapContainedIn(r, wire));", "const contained = registered.filter((r) => jsonEqual(r, wire));"]],
  ["M5f forward the wire map whole", [WH, "if (chosen !== undefined) kept[key] = chosen;", "if (chosen !== undefined) kept[key] = parsed[key];"]],
  ["M5g set instead of multiset containment", [WH, "const at = pool.findIndex((x) => jsonEqual(x, item));\n      if (at < 0) return false;\n      pool.splice(at, 1);\n      return true;", "return pool.some((x) => jsonEqual(x, item));"]],
  ["M5b compare against any registered map (consent ignored)", [WH, "if (!jsonEqual(v, parsed.consent)) return;", ""]],
  ["M5d register the raw map (empty lists kept)", [BR, "if (Array.isArray(list) && list.length) out[k] = clone(list);", "if (Array.isArray(list)) out[k] = clone(list);"]],
  ["M6 carry on TCF", [IX, "const carry = r.kind === \"send\" && !isEdgeConsent(r.consent);", "const carry = r.kind === \"send\";"]],
  ["M6b identityMap not in edge dropPaths", [CN, ', Object.freeze(["identityMap"])]),', "]),"]],
  ["M7 new generation per map (lastUpdateKey includes the map)", [IX, "if (key === lastUpdateKey) {\n      if (map && lastGeneration) {", "if (key === lastUpdateKey && !map) {\n      if (map && lastGeneration) {"]],
  ["M7b drop the appended map", [IX, "if (!maps.some((x) => canon(x) === canon(map))) maps.push(map);", ""]],
  ["M7b' replace instead of append", [IX, "if (!maps.some((x) => canon(x) === canon(map))) maps.push(map);", "maps.length = 0; maps.push(map);"]],
  ["M7c newest instead of maximal", [WH, "return maximal.length ? maximal[maximal.length - 1] : undefined;", "return contained.length ? contained[contained.length - 1] : undefined;"]],
  ["M7c' oldest wins ties", [WH, "return maximal.length ? maximal[maximal.length - 1] : undefined;", "return maximal.length ? maximal[0] : undefined;"]],
  ["M7d retire by consent only", [IX, "if (chosen !== undefined) at = entries.filter((e) => e.m === chosen).pop().i;", ""]],
  ["M7e append only to unconsumed generations", [IX, "if (map && lastGeneration) {", "if (map && lastGeneration && optOutGenerations.includes(lastGeneration)) {"]],
  ["M8 restore loses the generation's maps", [IX, "optOutGenerations.unshift(matched);", "optOutGenerations.unshift(matched); genMaps.set(matched, []);"]],
  ["M8c map not registered beside the generation", [IX, "companions.push(i === 0 && g.length === 2 && maps.length ? { identityMap: maps } : null);", "companions.push(null);"]],
  ["M2 validate after the handle call", [BR, 'if (mapBad) throw new Error("setConsent: identityMap is not a valid identity map");', ""], [BR, "    else handle.setConsent(vector);\n    return {};", "    else handle.setConsent(vector);\n    if (mapBad) throw new Error(\"late\");\n    return {};"]],
  ["M5c hold on mismatch instead of strip", [WH, "if (chosen !== undefined) kept[key] = chosen;", "if (chosen === undefined) return null; kept[key] = chosen;"]],
  ["M10 filter identity out of an in response", [IX, "          return { status: res.status, statusText: res.statusText, headers, body };\n        } catch", "          return { status: res.status, statusText: res.statusText, headers, body: relayConsentOnly(body) };\n        } catch"]],
  ["M11 double warn when the post throws", [IX, 'if (carry || r.kind !== "send") dropMap(', "if (true) dropMap("]],
  ["M8b retire without pair preference", [IX, "if (sentMap && typeof sentMap === \"object\") {", "if (false) {"]],
  ["M9 chamber retry carries the map", [WK, "return self.alloy(\"setConsent\", options);", "return self.alloy(\"setConsent\", identityMap ? { ...options, identityMap } : options);"]],
  ["M9b chamber ignores the map", [WK, "waitingConsentIdentityMap = m.identityMap && typeof m.identityMap === \"object\" && !plainDataProblem(m.identityMap, \"identityMap\") ? m.identityMap : null;", "waitingConsentIdentityMap = null;"]],
];
const files = [...new Set(M.flatMap((m) => m.slice(1).map((e) => e[0])))];
const origs = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
let survivors = 0;
try {
  for (const [name, ...edits] of M) {
    const next = { ...origs };
    let ok = true;
    for (const [f, from, to] of edits) {
      if (!next[f].includes(from)) { ok = false; break; }
      next[f] = next[f].replace(from, to);
    }
    if (!ok) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    for (const f of files) fs.writeFileSync(f, next[f]);
    const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
    for (const f of files) fs.writeFileSync(f, origs[f]);
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"}  ${name}`);
  }
} finally { for (const f of files) fs.writeFileSync(f, origs[f]); }
console.log(survivors ? `${survivors} survivor(s)/skip(s)` : `all ${M.length} mutants killed`);
process.exit(survivors ? 1 : 0);
