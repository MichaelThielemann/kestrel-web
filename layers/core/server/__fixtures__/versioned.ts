/** A GET through the caller's own client: the status and the parsed body. */
export type Reader = (path: string) => Promise<{ status: number; json: unknown }>;

const NOT_CONTENT = new Set(["admin", "media", "users", "login", "logout", "session"]);
const WRITE = /^\/([^/?]+)(?:\/([^/?]+)(\/translations\/[^/?]+)?)?(\?.*)?$/;

function updatedAtOf(json: unknown): number | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const value: unknown = Reflect.get(json, "updatedAt");
  return typeof value === "number" ? value : undefined;
}

/**
 * `path` of a content write with `expectedUpdatedAt` set to the `updatedAt` stored right now, as the admin sends it:
 * 0 for a single document never stored. `path` is relative to the API base; any other request comes back unchanged.
 */
export async function versioned(method: string, path: string, read: Reader): Promise<string> {
  const match = WRITE.exec(path);
  if (match === null) return path;
  const [, collection = "", id, translation, search = ""] = match;
  if (NOT_CONTENT.has(collection)) return path;
  const write = id === undefined ? method === "PUT" : translation === undefined ? method === "PATCH" : method === "DELETE";
  if (!write || search.includes("expectedUpdatedAt=")) return path;
  const locale = new URLSearchParams(search.slice(1)).get("locale");
  const suffix = locale === null ? "" : `?locale=${encodeURIComponent(locale)}`;
  const candidates = id === undefined ? [`/admin/${collection}${suffix}`, `/${collection}${suffix}`] : [`/admin/${collection}/${id}${suffix}`];
  let version = 0;
  for (const candidate of candidates) {
    const answer = await read(candidate);
    const found = answer.status < 300 ? updatedAtOf(answer.json) : undefined;
    if (found !== undefined) {
      version = found;
      break;
    }
  }
  return `${path}${search === "" ? "?" : "&"}expectedUpdatedAt=${version}`;
}

/** The `updatedAt` of a read's result as the `expectedUpdatedAt` of the next write: "0" when the read found nothing. */
export function versionIn(read: { status: number; result?: unknown }): string {
  return String(read.status < 300 ? (updatedAtOf(read.result) ?? 0) : 0);
}
