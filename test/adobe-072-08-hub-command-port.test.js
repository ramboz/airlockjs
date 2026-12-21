// 072-08 S6f f-3b: the main-side stand-in the host command entry talks to once the chamber sits behind the hub.
import { describe, expect, it } from "vitest";
import { createHubCommandPort } from "../adapters/eds/hub-command-port.js";
import { createHostCommandEntry } from "../adapters/eds/host-command.js";

const entryOver = (remote) => {
  const port = createHubCommandPort(remote);
  return { port, entry: createHostCommandEntry({ worker: port, renderer: { render: async () => ({ propositions: [] }) } }) };
};

describe("createHubCommandPort", () => {
  it("a known command waits for the config phase, goes out as one hostCommand and returns the hub's answer", async () => {
    const calls = [];
    const { port, entry } = entryOver({ call: (...a) => { calls.push(a); return Promise.resolve({ ok: 1 }); } });
    const p = entry.command("getIdentity", { namespaces: ["ECID"] });
    await Promise.resolve();
    expect(calls).toEqual([]);
    port.configured("fulfilled");
    await expect(p).resolves.toEqual({ ok: 1 });
    expect(calls).toEqual([["hostCommand", "getIdentity", { namespaces: ["ECID"] }]]);
  });

  it("an unknown command is refused on main and never posted", async () => {
    const calls = [];
    const { port, entry } = entryOver({ call: (...a) => { calls.push(a); return Promise.resolve(); } });
    port.configured("fulfilled");
    await expect(entry.command("sendEvent", {})).rejects.toThrow(/not a host command/);
    expect(calls).toEqual([]);
  });

  it("a hub refusal arrives as the entry's error with its name kept; a refused call after dispose rejects", async () => {
    const { port, entry } = entryOver({ call: () => Promise.reject(Object.assign(new Error("x"), { detail: { envelope: { name: "TypeError", message: "bad opts" } } })) });
    port.configured("fulfilled");
    const err = await entry.command("getIdentity", {}).catch((e) => e);
    expect(err.message).toBe("bad opts");
    expect(err.name).toBe("Error");
    expect(err.alloyName).toBe("TypeError");
    entry.dispose();
    await expect(entry.command("getIdentity", {})).rejects.toThrow(/disposed/);
  });

  it("a failed config phase fails the waiting and later commands", async () => {
    const { port, entry } = entryOver({ call: () => Promise.resolve() });
    const p = entry.command("getIdentity", {});
    port.configured("rejected: no config");
    await expect(p).rejects.toThrow(/failed to configure \(rejected: no config\)/);
    await expect(entry.command("getIdentity", {})).rejects.toThrow(/failed to configure/);
  });
});
