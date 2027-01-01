import { computed, toRaw, type MaybeRefOrGetter } from 'vue'
import DOMPurify from 'dompurify'
import {
  HTML_ALLOWED_ATTRIBUTES,
  HTML_ALLOWED_SCHEMES,
  HTML_ALLOWED_TAGS,
  HTML_ID_PATTERN,
  HTML_IMG_SCHEMES,
  normalizeHtmlAttributes,
} from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'
import { releaseErrorKey } from '../release-error-key'
import { sanitizedHtmlKey } from '../sanitized-html-key'
import { reportTextProblem } from '../utils/render-problems'
import { BLOCK_CONTENT, fieldOfText, type TextSource } from '../utils/text-source'
import { useSitePage } from './useSite'

const RESERVED_IDS = new Set(['teleports', 'site-main'])

const ALLOWED_TAGS = [...HTML_ALLOWED_TAGS]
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

function purify(html: string): string {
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

function trimAttributeValues(attribs: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(attribs).map(([name, value]) => [name, value.trim()]))
}

/**
 * The cleaned `html`, read on the server. Rejects with the `MarkupRefused` of `kestrel-contracts/helpers/markup` for a
 * text over the limits a write is held to, since reading one could keep the server busy.
 */
export async function sanitizeOnServer(html: string): Promise<string> {
  const [{ default: sanitizeHtml }, { cleaningGuard }] = await Promise.all([
    import('sanitize-html'),
    import('@michaelthielemann/kestrel-contracts/helpers/markup'),
  ])
  return sanitizeHtml(html, {
    ...cleaningGuard(),
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: Object.fromEntries(
      Object.entries(HTML_ALLOWED_ATTRIBUTES).map(([tag, names]) => [tag, [...names]]),
    ),
    allowedSchemes: [...HTML_ALLOWED_SCHEMES],
    allowedSchemesByTag: { img: [...HTML_IMG_SCHEMES] },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    transformTags: {
      '*': (tagName, attribs) => {
        const normalized = normalizeHtmlAttributes(tagName, trimAttributeValues(attribs))
        const { id, ...rest } = normalized
        return { tagName, attribs: id === undefined || isAllowedContentId(id) ? normalized : rest }
      },
    },
  })
}

const isRefused = (html: string): Promise<boolean> =>
  sanitizeOnServer(html).then(
    () => false,
    () => true,
  )

/**
 * `sanitizeOnServer` for the page at `path`: a text over the limits is left out, so a visitor gets the page without it,
 * and recorded as a problem of the render of `app` with the field of `source` it stands in, where one is found.
 */
export async function serverHtml(
  app: object,
  path: string,
  html: string,
  source: TextSource,
  log?: (...args: unknown[]) => void,
): Promise<string> {
  try {
    return await sanitizeOnServer(html)
  } catch (error) {
    const { MARKUP_FIXES, MarkupRefused } = await import('@michaelthielemann/kestrel-contracts/helpers/markup')
    if (!(error instanceof MarkupRefused)) throw error
    const { reason, message } = error
    const field = await fieldOfText(html, source, isRefused)
    reportTextProblem(
      app,
      { block: source.block?.place, ...(field === undefined ? {} : { field }) },
      path,
      { reason, message, fix: MARKUP_FIXES[reason] },
      log,
    )
    return ''
  }
}

const UNCHECKED_TAGS = 256

const hasMoreTags = (html: string): boolean => (html.match(/<[a-z]/gi)?.length ?? 0) > UNCHECKED_TAGS

/** The cleaned `html`, read in the browser. Empty for a text over the limits, as in the page the server sends: reading one could stop the tab for a minute. */
export async function sanitizeInBrowser(html: string): Promise<string> {
  if (!DOMPurify.isSupported) throw new Error('sanitizeInBrowser: DOMPurify is not supported in this environment')
  if (hasMoreTags(html)) {
    const { isWithinMarkupLimits } = await import('../utils/markup-limits')
    if (!isWithinMarkupLimits(html)) return ''
  }
  return purify(html)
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

function serverReader(): (html: string) => Promise<string> {
  const app = useNuxtApp()
  const { path } = useRoute()
  const block = inject(BLOCK_CONTENT, null)
  const page = useSitePage()
  return (html) => serverHtml(app, path, html, { block, document: page.value })
}

export function useSanitizedHtml(source: MaybeRefOrGetter<string>) {
  const read = import.meta.server ? serverReader() : sanitizeInBrowser
  const nuxtApp = useNuxtApp()
  const key = computed(() => {
    const next = sanitizedHtmlKey(toValue(source))
    if (import.meta.client) cleanCachedHtml(nuxtApp, next)
    return next
  })
  const result = useAsyncData(key, () => read(toValue(source)), {
    watch: [() => toValue(source)],
    default: () => '',
  })
  releaseErrorKey(nuxtApp, key)
  return result
}
