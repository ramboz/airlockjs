// Hub worker entry (spec 072-08 S4/S6c-2, ADR-0075). Locks the network FIRST, then speaks the
// bridge protocol over the worker's own port. Not imported by the eager main-thread path.
// MUST be spawned as a module worker ({ type: "module" }): importScripts then throws, which keeps it out of the lock's reach.
// The Alloy chamber reaches the hub over a MessagePort that main transfers once (`chamber-port`); nothing else is accepted.
import { createHub, lockHubNetwork } from "./hub.js";
import { createLatePort } from "./hub-port.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";

const record = lockHubNetwork(self);
const link = createLatePort();
const hub = createHub({ post: (m) => self.postMessage(m), record, handlers: [createAlloyHubHandler({ chamber: link.chamber })] });
self.onmessage = (e) => {
  const d = e.data;
  if (d && d.t === "chamber-port") { if (e.ports && e.ports[0]) link.attach(e.ports[0]); return; }
  hub.handle(d);
};
