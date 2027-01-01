import { toRaw } from 'vue'
import DOMPurify from 'dompurify'
import {
  HTML_ALLOWED_ATTRIBUTES,
  HTML_ALLOWED_SCHEMES,
  HTML_ALLOWED_TAGS,
  HTML_ID_PATTERN,
  HTML_IMG_SCHEMES,
  normalizeHtmlAttributes,
} from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'

const RESERVED_IDS = new Set(['teleports', 'site-main'])

export const ALLOWED_TAGS = [...HTML_ALLOWED_TAGS]
const ALLOWED_ATTR = [...new Set(Object.values(HTML_ALLOWED_ATTRIBUTES).flat())]
const ALLOWED_URI_REGEXP = new RegExp(
  `^(?:(?:${[...new Set([...HTML_ALLOWED_SCHEMES, ...HTML_IMG_SCHEMES])].join('|')}):|[^a-z]|[a-z+.-]+(?:[^a-z+.\\-:]|$))`,
  'i',
)

function attributesAllowedOn(tagName: string): ReadonlySet<string> {
  return new Set([...(HTML_ALLOWED_ATTRIBUTES[tagName] ?? []), ...(HTML_ALLOWED_ATTRIBUTES['*'] ?? [])])
}

/**
 * Whether rich text may keep this `id`: the backend sanitizer's rule (an ASCII letter, then up to 63 ASCII letters,
 * digits, `-` or `_`), minus the ids the site's own markup and Nuxt use (`teleports`, `site-main`, anything starting
 * with `nuxt`), compared without regard to letter case.
 */
export function isAllowedContentId(id: string): boolean {
  const lower = id.toLowerCase()
  return HTML_ID_PATTERN.test(id) && !RESERVED_IDS.has(lower) && !lower.startsWith('nuxt')
}

function enforceAllowlist(element: Element): void {
  const tag = element.tagName.toLowerCase()
  const allowed = attributesAllowedOn(tag)
  const attribs = Object.fromEntries(Array.from(element.attributes, (attribute) => [attribute.name, attribute.value]))
  const normalized = normalizeHtmlAttributes(tag, attribs)
  for (const name of Object.keys(attribs)) {
    if (!allowed.has(name) || !(name in normalized) || (name === 'id' && !isAllowedContentId(normalized[name] ?? '')))
      element.removeAttribute(name)
  }
  if (tag === 'a' && normalized.rel !== undefined && normalized.rel !== attribs.rel)
    element.setAttribute('rel', normalized.rel)
}

export function purify(html: string): string {
  const fragment: DocumentFragment | null = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP,
    RETURN_DOM_FRAGMENT: true,
  })
  if (!fragment) return ''
  for (const element of fragment.querySelectorAll('*')) enforceAllowlist(element)
  const container = document.createElement('div')
  container.append(fragment)
  return container.innerHTML
}

/** The parts of the Nuxt app `cleanCachedHtml` reads and writes. */
export interface SanitizedHtmlCache {
  payload: { data: Record<string, unknown> }
  static: { data: Record<string, unknown> }
}

function cleanAgain(cached: string): string {
  if (!DOMPurify.isSupported) return cached
  const clean = purify(cached)
  const probe = document.createElement('template')
  probe.innerHTML = cached
  return probe.innerHTML === clean ? cached : clean
}

/**
 * Sanitizes in place what the payload and the static data hold under `key`, before the default `getCachedData` of Nuxt
 * reads it; a value that is no text is removed. A value the sanitizer leaves as it is stays the same string, so
 * hydration sees the markup the server rendered. A `getCachedData` of its own would do this too, but Nuxt removes the
 * data of a key without users only for a call that has none.
 */
export function cleanCachedHtml(cache: SanitizedHtmlCache, key: string): void {
  for (const store of [toRaw(cache.payload.data), toRaw(cache.static.data)]) {
    const cached = store[key]
    if (typeof cached === 'string') store[key] = cleanAgain(cached)
    else if (cached !== undefined) Reflect.deleteProperty(store, key)
  }
}
