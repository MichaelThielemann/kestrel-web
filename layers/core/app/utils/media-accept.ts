import { mediaTypeEssence, mediaTypeMatches } from '@michaelthielemann/kestrel-contracts/helpers/mediaType'

/**
 * What a media field accepts: `"any"` (every file), `"image"` (images only), or a list of media types and
 * `type/*` wildcards as in the HTML `accept` attribute, such as `["video/*"]` or `["video/mp4", "video/webm"]`.
 * @public
 */
export type MediaAccept = 'any' | 'image' | readonly string[]

/** Whether `value` is a media type (`video/mp4`) or a wildcard over one top-level type (`video/*`), in any case and without parameters; narrower than the patterns `kestrel-references-default` takes, which also allow a wildcard for every type and suffix wildcards, so every entry this accepts the server accepts too. */
export function isFieldAcceptPattern(value: string): boolean {
  const essence = mediaTypeEssence(value)
  if (essence === null || essence !== value.trim().toLowerCase()) return false
  const [type = '', subtype = ''] = essence.split('/')
  return !type.includes('*') && (subtype === '*' || !subtype.includes('*'))
}

/** Whether `accept` is a single string other than `"any"` and `"image"`, which a media field takes as `"any"`. */
export function isLegacyMediaAccept(accept: unknown): accept is string {
  return typeof accept === 'string' && accept !== 'any' && accept !== 'image'
}

/** Why the list form of `accept` is not a valid {@link MediaAccept}; `undefined` for a valid list and for every value that is not a list. */
export function mediaAcceptProblem(accept: unknown): string | undefined {
  if (!Array.isArray(accept)) return undefined
  if (accept.length === 0) return 'accept must name at least one media type'
  const entries: unknown[] = accept
  const bad = entries.find((entry) => typeof entry !== 'string' || !isFieldAcceptPattern(entry))
  return bad === undefined
    ? undefined
    : `accept entry ${JSON.stringify(bad)} is not a media type such as "video/mp4" or a wildcard such as "video/*"`
}

/** What is wrong with a single-string `accept` other than `"any"` and `"image"` and how to limit the field; `where` names the field. */
export function legacyMediaAccept(where: string, accept: string): { message: string; hint: string } {
  const example = TOP_LEVEL_TYPES.has(accept.trim().toLowerCase()) ? `${accept.trim().toLowerCase()}/*` : 'video/*'
  return {
    message: `${where}: accept ${JSON.stringify(accept)} is taken as "any", so the field takes every file`,
    hint: `write a list of media types such as accept: ["${example}"] to limit it`,
  }
}

/** {@link legacyMediaAccept} as one line, for the build log. */
export function legacyMediaAcceptWarning(where: string, accept: string): string {
  const { message, hint } = legacyMediaAccept(where, accept)
  return `${message} – ${hint}`
}

const TOP_LEVEL_TYPES: ReadonlySet<string> = new Set([
  'application',
  'audio',
  'font',
  'image',
  'model',
  'text',
  'video',
])

/** The lower-case patterns `accept` allows; `null` when it allows every file, as for a single string other than `"image"`. */
export function mediaAcceptPatterns(accept: MediaAccept | undefined): string[] | null {
  if (typeof accept === 'string' || accept === undefined) return accept === 'image' ? ['image/*'] : null
  return accept.map((pattern) => pattern.trim().toLowerCase())
}

/** Whether a file of `contentType` matches one of `patterns`, as `mediaTypeMatches` decides; `null` patterns match every file. */
export function matchesMediaAccept(contentType: string, patterns: readonly string[] | null): boolean {
  return patterns === null || patterns.some((pattern) => mediaTypeMatches(pattern, contentType))
}
