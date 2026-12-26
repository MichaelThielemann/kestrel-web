import type { BlockList } from "node:net";
import type { ClientAddress, Kestrel, PeerRequest } from "@michaelthielemann/kestrel";
import type { H3Event } from "h3";
import { answeredWithoutClientHeader, isAllowed, probeBody } from "./ip-allowlist";

/**
 * Who reads the details of a probe answer and of the boot-failure answer (`error`, `state`, `uptimeSeconds`):
 * `all` every caller the access lists admit, `admin` only a caller inside the `admin` list whose session passes
 * `PROBE_DETAILS_PIPELINE`.
 */
export type ProbeDetails = "all" | "admin";

/** The preset pipeline whose `200` lets a caller read the details of a probe answer under `probeDetails: "admin"`. */
export const PROBE_DETAILS_PIPELINE = "probeDetails";

/** What `probeAnswer` decides the details of a probe answer by. */
export interface ProbeDetailsAccess {
  details: ProbeDetails;
  admin: BlockList | null;
  resolve: (req: PeerRequest) => ClientAddress;
  /** The booted instance, or `undefined` while there is none. */
  kestrel: () => Promise<Pick<Kestrel, "run"> | undefined>;
}

const PROBE_TRIGGERS = { ok: "GET /health", ready: "GET /ready" } as const;

function requestHeaders(req: PeerRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers[key.toLowerCase()] = value;
  }
  return headers;
}

async function mayReadDetails(event: H3Event, key: "ok" | "ready", access: ProbeDetailsAccess): Promise<boolean> {
  const req = event.node.req;
  if (req.headers.cookie === undefined && req.headers.authorization === undefined) return false;
  const { ip } = access.resolve(req);
  if (!isAllowed(access.admin, ip)) return false;
  const kestrel = await access.kestrel();
  if (kestrel === undefined) return false;
  try {
    const run = await kestrel.run(PROBE_DETAILS_PIPELINE, {
      trigger: { kind: "http", name: PROBE_TRIGGERS[key] },
      headers: requestHeaders(req),
      ...(ip === undefined ? {} : { ip }),
    });
    return run.status === 200;
  } catch {
    return false;
  }
}

/**
 * A probe answer as the caller may read it: cut by `probeBody` first; under `probeDetails: "admin"`, a caller who
 * may not read the details gets the `ok` or `ready` member, and `code` and `progress` when the answer has them.
 */
export async function probeAnswer(event: H3Event, body: object, key: "ok" | "ready", access: ProbeDetailsAccess): Promise<object> {
  if (answeredWithoutClientHeader(event)) return probeBody(event, body, key);
  if (access.details === "all" || (await mayReadDetails(event, key, access))) return body;
  const value: unknown = Reflect.get(body, key);
  const code: unknown = Reflect.get(body, "code");
  const progress: unknown = Reflect.get(body, "progress");
  return { [key]: value, ...(code === undefined ? {} : { code }), ...(progress === undefined ? {} : { progress }) };
}
