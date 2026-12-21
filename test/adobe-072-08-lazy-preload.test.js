import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("spec 072-08 S6e: lazy RUM and the hub-start preload", () => {
  it("the Alloy boot library never statically imports eds-rum.js", () => {
    const src = read("adapters/eds/index.js");
    expect(src).not.toMatch(/^\s*import[^;]*eds-rum\.js/m);
    expect(src).not.toMatch(/export\s*\{\s*bootHelixRum/);
    expect(src).toMatch(/await import\("\.\/eds-rum\.js"\)/);
  });

  it("the demo preloads hub-start.js only when the hub is opted in, after the opt-in flag is set", () => {
    const html = read("demos/eds-target/index.html");
    const flag = html.indexOf("window.__airlockHubOptIn =");
    const preload = html.indexOf('hl.href = "/scripts/airlock/hub-start.js"');
    expect(flag).toBeGreaterThan(-1);
    expect(preload).toBeGreaterThan(flag);
    expect(html.slice(flag, preload)).toMatch(/if \(window\.__airlockHubOptIn\)/);
    expect(html).not.toMatch(/<link[^>]*hub-start\.js/);
  });
});
