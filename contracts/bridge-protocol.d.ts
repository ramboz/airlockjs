/**
 * Airlock bridge protocol (main <-> hub <-> chamber) -- experimental, unfrozen;
 * governed by ADR-0075 (Accepted 2026-12-19).
 *
 * NOT part of the ADR-0017 frozen surface. ADR-0075
 * ("Thin host shell, trusted hub worker and generic per-SDK handlers")
 * governs it. No runtime code implements it yet. It may change without notice,
 * including breaking changes.
 *
 * Every message is `{ v: 1, t: <type>, id?: string, ts: number, ...payload }`
 * and is structured-cloneable (no functions, no DOM nodes). Hub <-> chamber
 * traffic reuses the chambers' existing messages unchanged and is not typed here.
 *
 * Request/response shapes reuse the frozen `EgressRequest` (connector.d.ts).
 */

import type { ConsentPurpose, EgressRequest } from "./connector";

export type BridgeVersion = 1;

export interface BridgeEnvelope<T extends string> {
  v: BridgeVersion;
  t: T;
  /** Correlation id; present on request/response pairs. */
  id?: string;
  /** Sender timestamp, ms. */
  ts: number;
}

/** Opaque consent vector as held by the consent seam (ADR-0007). */
export type ConsentVector = Record<string, unknown>;

/* ---- main -> hub ---- */

/** First message. Carries the consent snapshot so the hub never decides without one. */
export interface HelloMessage extends BridgeEnvelope<"hello"> {
  page: { url: string; ref: string };
  config: Record<string, unknown>;
  consent: ConsentVector;
  /** Already scoped on the main thread; the raw jar never crosses. */
  cookies: Record<string, string>;
  storage: Record<string, Record<string, string>>;
  /** Stock-context, collected on main; the hub applies the payload denylist before any chamber. */
  stock: Record<string, unknown>;
  /**
   * Additive, experimental (S6f f-4b, R4): plain-data init inputs so the hub starts the Alloy chamber itself once it holds a consent
   * snapshot, without an `init` command from martech-core. Consent is never part of it (the hub uses its own vector). Main reads the
   * outcome once with the `takeEarly` host command and checks `key` against what core would have built; a mismatch falls back to the
   * ordinary (non-hub) boot.
   */
  early?: { key: string; init: { bundleUrl: string; config: Record<string, unknown>; pageRaw?: Record<string, unknown>; environment?: unknown; apex?: string } };
}

/**
 * One-shot, additive: narrows what `hello` configured, before the first interact. Only `edgeBasePath` and the grant narrowings are
 * accepted; the hub refuses anything that would widen the endpoint ceiling or the grants, any consent field, a second message and a
 * late one (diag `hello-config-rejected`).
 */
export interface HelloConfigMessage extends BridgeEnvelope<"hello-config"> {
  config: {
    edgeBasePath?: string;
    cookieGrantNarrowing?: string[];
    storageGrantNarrowing?: Record<string, string[]>;
  };
}

/** Normalised capture envelope. */
export interface EvtMessage extends BridgeEnvelope<"evt"> {
  kind: string;
  name: string;
  data: unknown;
  critical?: boolean;
  /** Monotonic, so the hub can detect gaps. */
  seq: number;
}

/** Posted synchronously from the CMP callback. */
export interface ConsentMessage extends BridgeEnvelope<"consent"> {
  vector: ConsentVector;
  /** Opt-out generation (ADR-0070). */
  gen: number;
  /** Seal-only update (a stored consent cookie of `in`, ADR-0007): the live consent moves and parked requests are re-run, but Alloy's own setConsent is not driven. */
  sealOnly?: boolean;
}

/**
 * aem-martech API call. Besides the host-driving methods, `name: "hostCommand"` carries one allowlisted Alloy host command
 * (`args: [command, options?]`, the `ALLOY_HOST_COMMANDS` list); the hub refuses any other command and answers with a `result`.
 */
export interface CmdMessage extends BridgeEnvelope<"cmd"> {
  id: string;
  sdk: string;
  name: string;
  args: unknown[];
}

/** Result of a pump request (round-trip egress.dispatch, ADR-0010). */
export interface EgressResMessage extends BridgeEnvelope<"egress-res"> {
  id: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  statusText?: string;
  networkError?: boolean;
}

/** Outcome of a render command, feeding the delivery tracker. */
export interface RenderedMessage extends BridgeEnvelope<"rendered"> {
  id: string;
  applied: string[];
  failed: Array<{ selector: string; reason: string }>;
}

/** `flushNow()` request; resolved by the matching `flush-ack` (id echoed). */
export interface FlushMessage extends BridgeEnvelope<"flush"> {
  id: string;
}

/* ---- hub -> main ---- */

/** Snapshot pushed by the hub; the boot handle's synchronous `stats()` returns the last one received (may be a few ms stale). */
export interface StatsMessage extends BridgeEnvelope<"stats"> {
  snapshot: Record<string, number>;
}

/** The page's Adobe consent object, ahead of the `consent` message that pairs with it (never a seal input; ADR-0064). */
export interface AdobeConsentMessage extends BridgeEnvelope<"adobe-consent"> {
  id: number;
  consent: unknown;
  identityMap?: unknown;
  edgeConfigOverrides?: unknown;
}

/** The page's stock-context groups (main collects them; the hub relays them to the chamber). Never a seal input. */
export interface StockContextMessage extends BridgeEnvelope<"stock-context"> {
  context: Record<string, unknown>;
}

/** Outcome of Alloy's own setConsent for an `adobe-consent` id; settles the page's promise on main and is never a seal input. */
export interface ConsentOutcomeMessage extends BridgeEnvelope<"consent-outcome"> {
  id: number;
  ok: boolean;
  message?: string;
}

/** Resolves `flushNow()` once the main pump has sent or dropped every flushed request. */
export interface FlushAckMessage extends BridgeEnvelope<"flush-ack"> {
  id: string;
  sent: number;
  dropped: number;
}

/**
 * Pre-filtered by the hub. The main pump MUST re-run the consent verdict on its
 * own current vector and the endpoint ceiling on `url` before sending, and drop
 * a stale `gen`. The one exemption: a request whose every purpose is default-granted
 * (e.g. RUM `measurement`) and still granted survives an unrelated opt-out bump.
 */
export interface EgressReqMessage extends BridgeEnvelope<"egress-req"> {
  id: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  keepalive: boolean;
  purposes: ConsentPurpose[];
  gen: number;
  /** When true the pump answers with an `egress-res` carrying the id (round-trip egress.dispatch); absent: fire and forget. */
  reply?: boolean;
  /** The seam-sanitized 064-18 transport init (cache / credentials / referrerPolicy / keepalive). The pump re-sanitizes it; when present, keepalive is opt-in. */
  init?: { cache?: string; credentials?: string; referrerPolicy?: string; keepalive?: boolean };
  /**
   * ADR-0070: a claim that this is the pending TCF / Adobe 1.0 consent request the Edge must answer before the seal can decide.
   * Only a claim: the pump lets it past a pending vector solely when the body's `consent` equals an array main registered, on the
   * connector's declared path, rebuilt in the stripped form; a refusal on main always outranks it. Needs `reply`.
   */
  exempt?: "edge" | "optout";
  /**
   * `exempt: "optout"` (068-02, ADR-0064; a port of the flag-off opt-out forward, no new exemption class): a claim that this is the
   * connector's declared opt-out signal after an explicit refusal. The pump lets it past a denied (never pending) vector solely when
   * main's own registered opt-out values match, rebuilt by the same `optOutForward` the flag-off seal uses; an unmatched claim stays held.
   */
}

/** The hub gave up waiting for a round-trip `egress-req`; the pump aborts that fetch if it is still in flight. */
export interface EgressCancelMessage extends BridgeEnvelope<"egress-cancel"> {
  id: string;
}

/** Pre-mapped unload bodies cached on main; sent synchronously on pagehide after the same re-check. */
export interface UnloadCacheMessage extends BridgeEnvelope<"unload-cache"> {
  handler: string;
  requests: EgressRequest[];
  /** Opt-out generation the cache was built under; the pump drops it if stale at send time. */
  gen?: number;
  /** Governing purposes of the cached requests; the pump re-checks them and drops the cache if neither this nor its own table names them. */
  purposes?: ConsentPurpose[];
}

export interface RenderOp {
  selector: string;
  action: string;
  /** Sanitised on main before it is applied. */
  html?: string;
  attrs?: Record<string, string>;
}

/** Personalisation render commands. */
export interface RenderMessage extends BridgeEnvelope<"render"> {
  id: string;
  view: string;
  ops: RenderOp[];
  redirect?: string;
}

/** The chamber's propositions as plain data (additive; hub -> main only). Main applies them as it does without a hub; it never carries egress. */
export interface DecisionsMessage extends BridgeEnvelope<"decisions"> {
  decisions: unknown[];
}

/** Write-back for the chamber's identity cookies and storage. */
export interface CookieWriteMessage extends BridgeEnvelope<"cookie-write"> {
  entries: Array<{ name: string; value: string; attrs?: Record<string, string> }>;
}
export interface StorageWriteMessage extends BridgeEnvelope<"storage-write"> {
  entries: Array<{ area: "localStorage" | "sessionStorage"; key: string; value: string | null }>;
}

/** Resolves an aem-martech promise. */
export interface ResultMessage extends BridgeEnvelope<"result"> {
  id: string;
  ok: boolean;
  value?: unknown;
  error?: string;
  /** Plain-data detail of a failure (for example a chamber config error); additive. */
  detail?: unknown;
}

/** Diagnostics, phases and fatal errors. */
export interface DiagMessage extends BridgeEnvelope<"diag"> {
  code: string;
  detail?: unknown;
}

/**
 * Worker-level (non-envelope) messages main sends once, each carrying one MessagePort in `ports[0]`.
 * `chamber-port` goes main -> hub; `connect-port` goes main -> the Alloy chamber. After attach, chamber
 * traffic crosses only the hub; further attaches are ignored.
 */
export interface ChamberPortMessage { t: "chamber-port" }
export interface ConnectPortMessage { type: "connect-port" }

export type MainToHubMessage =
  | HelloMessage
  | HelloConfigMessage
  | EvtMessage
  | ConsentMessage
  | AdobeConsentMessage
  | StockContextMessage
  | CmdMessage
  | EgressResMessage
  | RenderedMessage
  | FlushMessage;

export type HubToMainMessage =
  | EgressReqMessage
  | EgressCancelMessage
  | UnloadCacheMessage
  | RenderMessage
  | DecisionsMessage
  | CookieWriteMessage
  | StorageWriteMessage
  | ResultMessage
  | DiagMessage
  | StatsMessage
  | ConsentOutcomeMessage
  | FlushAckMessage;

export type BridgeMessage = MainToHubMessage | HubToMainMessage;

/**
 * Per-SDK handler config (instrumentation-config `handlers` block; experimental).
 * `purposes: []` means not consent-gated (RUM, a recorded decision).
 */
export interface HandlerConfig {
  id: string;
  accepts: string[];
  sample?: { weight: number } | null;
  purposes: ConsentPurpose[];
  ceiling: string[];
  chamber?: { url: string; port: true };
  map: "chamber" | "hub";
  unload?: { critical: boolean; mapper: string };
  batch?: { maxBytes: number; maxWaitMs: number };
  render?: boolean;
}

/**
 * Additive, experimental (S6f f-4b A'): further members of `hello.early`, carried next to `key` and `init` (the `early?` line above is unchanged).
 * The head's `payloadDenylist` (even `[]`) governs the early request and the context it carries, so the head must declare it whenever it sets `firstEvent`.
 */
export interface HelloEarlyExtras {
    /** Additive: the head collects the stock context in a separate chunk and sends it as `stock-context`; init (and the first event) wait for it. */
    awaitContext?: boolean;
    /** Additive: the first propositions request the hub fires once consent allows it; main claims it with `takeEarlyEvent(fp, stockFp)`: the descriptor, the stock context the request carried (the hub's, not the head's) and the consent of analytics_storage and personalization at fire time must all match, otherwise the answer is discarded and never delivered; a refusal of analytics or personalization voids it until it is claimed. */
    event?: { descriptor: Record<string, unknown>; fp: string };
}

/**
 * How the additive members compose: `HelloMessage.early` carries `key` and `init`; at runtime it also carries the members of `HelloEarlyExtras`
 * (`awaitContext`, `event`). `HelloMessageWithEarly` is the full shape. The frozen `early?:` line above is deliberately left as it was.
 */
export type HelloMessageWithEarly = HelloMessage & { early?: NonNullable<HelloMessage["early"]> & HelloEarlyExtras };
