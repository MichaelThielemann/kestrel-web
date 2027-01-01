import { computed, type MaybeRefOrGetter } from 'vue'
import DOMPurify from 'dompurify'
import {
  HTML_ALLOWED_ATTRIBUTES,
  HTML_ALLOWED_SCHEMES,
  HTML_IMG_SCHEMES,
  normalizeHtmlAttributes,
} from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'
import { ALLOWED_TAGS, cleanCachedHtml, isAllowedContentId, purify } from '../html-cleaning'
import { releaseErrorKey } from '../release-error-key'
import { sanitizedHtmlKey } from '../sanitized-html-key'
import { reportTextProblem } from '../utils/render-problems'
import { BLOCK_CONTENT, fieldOfText, type TextSource } from '../utils/text-source'
import { useSitePage } from './useSite'

export { isAllowedContentId }
export type { SanitizedHtmlCache } from '../html-cleaning'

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
