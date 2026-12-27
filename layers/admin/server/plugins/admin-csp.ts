import { randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { isAdminPath } from '#kestrel-core/admin-path'
import logger from '#kestrel/consumer-logger'
import { textOf } from '#kestrel-core/text-of'

const NONCED_TAG = /<script(?=[\s>])[^>]*>|<link(?=\s)[^>]*\srel=["']?modulepreload\b[^>]*>/gi
const NONCE_ATTRIBUTE = /\snonce=("[^"]*"|'[^']*'|[^\s>]*)/gi
const OWN_POLICY = 'kestrelAdminCsp'
const MODES = ['enforce', 'report-only', 'off'] as const
const OWN_DIRECTIVES = /^(script-src(-elem|-attr)?|object-src|base-uri|frame-ancestors)$/

export type AdminCspMode = (typeof MODES)[number]

/** The mode for `runtimeConfig.kestrel.adminCsp`: `enforce`, `report-only` or `off`. Anything else, an empty value included, falls back to `enforce`. */
export function adminCspMode(value: unknown): AdminCspMode {
  const text = textOf(value ?? '')
    .trim()
    .toLowerCase()
  return MODES.find((mode) => mode === text) ?? 'enforce'
}

/** The warning for a start whose mode is not `enforce` or whose configured value is not a mode; `undefined` when the policy is enforced as configured. */
export function adminCspStartupWarning(value: unknown): string | undefined {
  const mode = adminCspMode(value)
  const text = textOf(value ?? '').trim()
  if (text !== '' && text.toLowerCase() !== mode)
    return `admin csp: adminCsp (NUXT_KESTREL_ADMIN_CSP) is "${text}", not one of ${MODES.join(', ')}; the policy is enforced`
  if (mode === 'report-only')
    return 'admin csp: adminCsp (NUXT_KESTREL_ADMIN_CSP) is report-only; the admin policy is reported to the browser console and enforces nothing'
  if (mode === 'off')
    return 'admin csp: adminCsp (NUXT_KESTREL_ADMIN_CSP) is off; the admin page carries no Content-Security-Policy'
  return undefined
}

interface HtmlChunks {
  head: string[]
  bodyPrepend: string[]
  body: string[]
  bodyAppend: string[]
}

/**
 * The directives of `runtimeConfig.kestrel.adminCspDirectives` the admin policy carries after its own, normalised to
 * `name value; name value`, or `undefined` for an empty value. A directive the layer sets itself, a directive named
 * twice and a character a response header cannot carry stop the start.
 */
export function adminCspDirectives(value: unknown): string | undefined {
  const text = textOf(value ?? '').trim()
  if (/[^\t\x20-\x7e\x80-\xff]/.test(text))
    throw new Error(
      'admin csp: adminCspDirectives (NUXT_KESTREL_ADMIN_CSP_DIRECTIVES) may only hold characters a response header can carry: one line, no characters beyond Latin-1',
    )
  const directives = text
    .split(';')
    .map((directive) => directive.trim().replace(/\s+/g, ' '))
    .filter((directive) => directive !== '')
  const names = new Set<string>()
  for (const directive of directives) {
    const name = directive.split(' ')[0]?.toLowerCase() ?? ''
    if (OWN_DIRECTIVES.test(name))
      throw new Error(
        `admin csp: adminCspDirectives (NUXT_KESTREL_ADMIN_CSP_DIRECTIVES) may not set ${name}, which the layer's policy sets itself`,
      )
    if (names.has(name))
      throw new Error(`admin csp: adminCspDirectives (NUXT_KESTREL_ADMIN_CSP_DIRECTIVES) names ${name} twice`)
    names.add(name)
  }
  return directives.length === 0 ? undefined : directives.join('; ')
}

/**
 * The policy every admin answer carries. Without `extra` styles, fonts, images and requests stay unrestricted, so
 * stylesheets and services from a project's `app.head` keep loading; `extra` comes from {@link adminCspDirectives}.
 */
export function adminContentSecurityPolicy(nonce: string, extra?: string): string {
  const own = `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`
  return extra === undefined ? own : `${own}; ${extra}`
}

/** Sets `nonce` on every `<script>` and `<link rel="modulepreload">` of an HTML chunk, replacing a nonce the tag already had. */
export function withNonce(html: string, nonce: string): string {
  return html.replace(NONCED_TAG, (tag) => {
    const name = tag.startsWith('<l') || tag.startsWith('<L') ? '<link' : '<script'
    return `${name} nonce="${nonce}"${tag.slice(name.length).replace(NONCE_ATTRIBUTE, '')}`
  })
}

function nonceChunks(html: HtmlChunks, nonce: string): void {
  for (const key of ['head', 'bodyPrepend', 'body', 'bodyAppend'] as const)
    html[key] = html[key].map((chunk) => withNonce(chunk, nonce))
}

function headerValues(value: ReturnType<typeof getResponseHeader>): string[] {
  if (value === undefined) return []
  return (Array.isArray(value) ? value : [value]).map(String)
}

function setPolicy(event: H3Event, header: string, policy: string): void {
  const previous: unknown = event.context[OWN_POLICY]
  const others = headerValues(getResponseHeader(event, header)).filter((value) => value !== previous)
  event.context[OWN_POLICY] = policy
  setResponseHeader(event, header, others.length === 0 ? policy : [...others, policy])
}

export default defineNitroPlugin((nitro) => {
  const configured: unknown = useRuntimeConfig().kestrel?.adminCsp
  const extra = adminCspDirectives(useRuntimeConfig().kestrel?.adminCspDirectives)
  const mode = adminCspMode(configured)
  const warning = adminCspStartupWarning(configured)
  if (warning !== undefined) logger.warn?.(warning)
  if (mode === 'off') return
  const header = mode === 'report-only' ? 'content-security-policy-report-only' : 'content-security-policy'
  nitro.hooks.hook('render:html', (html, { event }) => {
    if (!isAdminPath(getRequestURL(event).pathname, useRuntimeConfig(event).app.baseURL)) return
    const nonce = randomBytes(16).toString('base64')
    nonceChunks(html, nonce)
    setPolicy(event, header, adminContentSecurityPolicy(nonce, extra))
    setResponseHeader(event, 'cache-control', 'no-store')
  })
})
