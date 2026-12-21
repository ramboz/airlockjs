import { describe, expect, it, vi } from "vitest";

vi.mock("../adapters/eds/eds-rum.js", () => {
  throw new Error("chunk 404");
});

import { boot } from "../adapters/eds/index.js";

import { beforeEach } from "vitest";

describe("spec 072-08 S6e: a failed eds-rum.js import does not drop the boot", () => {
  beforeEach(() => {
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("removeEventListener", () => {});
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { visibilityState: "hidden", referrer: "" });
  });

  it("boot resolves with an inert RUM handle and a diagnostic", async () => {
    const diagnostics = [];
    const h = await boot(
      { connectors: [{ type: "helix-rum", weight: 100, forceSelect: true }] },
      { onDiagnostic: (d) => diagnostics.push(d) },
    );
    expect(typeof h.push).toBe("function");
    expect(diagnostics.some((d) => d.disposition === "boot-failed")).toBe(true);
    h.push({ type: "x" });
  });
});
