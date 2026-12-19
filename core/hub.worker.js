// Hub worker entry (spec 072-08 S4, ADR-0075). Locks the network FIRST, then speaks the
// bridge protocol over the worker's own port. Not imported by the eager main-thread path.
// MUST be spawned as a module worker ({ type: "module" }): importScripts then throws, which keeps it out of the lock's reach.
import { createHub, lockHubNetwork } from "./hub.js";

const record = lockHubNetwork(self);
const hub = createHub({ post: (m) => self.postMessage(m), record });
self.onmessage = (e) => hub.handle(e.data);
