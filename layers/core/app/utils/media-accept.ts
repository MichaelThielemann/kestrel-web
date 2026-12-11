/**
 * What a media field accepts: `"any"` (every file), `"image"` (images only), or a list of media types and
 * `type/*` wildcards as in the HTML `accept` attribute, such as `["video/*"]` or `["video/mp4", "video/webm"]`.
 * @public
 */
export type MediaAccept = "any" | "image" | readonly string[];

const TOKEN = "[a-z0-9][a-z0-9!#$&^_.+-]*";
const PATTERN = new RegExp(`^${TOKEN}/(\\*|${TOKEN})$`);

/** Whether `value` is a media type (`video/mp4`) or a wildcard over one top-level type (`video/*`), in any case. */
export function isMediaTypePattern(value: string): boolean {
  return PATTERN.test(value.trim().toLowerCase());
}

/** Why `accept` is not a valid {@link MediaAccept}; `undefined` when it is one or is absent. */
export function mediaAcceptProblem(accept: unknown): string | undefined {
  if (accept === undefined || accept === "any" || accept === "image") return undefined;
  if (!Array.isArray(accept)) return `accept must be "any", "image" or a list of media types, got ${JSON.stringify(accept)}`;
  if (accept.length === 0) return "accept must name at least one media type";
  const entries: unknown[] = accept;
  const bad = entries.find((entry) => typeof entry !== "string" || !isMediaTypePattern(entry));
  return bad === undefined ? undefined : `accept entry ${JSON.stringify(bad)} is not a media type such as "video/mp4" or a wildcard such as "video/*"`;
}

/** The lower-case patterns `accept` allows; `null` when it allows every file. */
export function mediaAcceptPatterns(accept: MediaAccept | undefined): string[] | null {
  if (accept === undefined || accept === "any") return null;
  if (accept === "image") return ["image/*"];
  return accept.map((pattern) => pattern.trim().toLowerCase());
}

/** Whether a file of `contentType` matches one of `patterns`; parameters and case are ignored, and an empty type matches no pattern. `null` patterns match every file. */
export function matchesMediaAccept(contentType: string, patterns: readonly string[] | null): boolean {
  if (patterns === null) return true;
  const essence = (contentType.split(";")[0] ?? "").trim().toLowerCase();
  const slash = essence.indexOf("/");
  if (slash <= 0) return false;
  const major = essence.slice(0, slash);
  return patterns.some((pattern) => pattern === essence || pattern === `${major}/*`);
}
