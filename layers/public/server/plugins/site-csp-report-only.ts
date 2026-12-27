import { isAdminPath } from '#kestrel-core/admin-path'
import { textOf } from '#kestrel-core/text-of'

/** The `Content-Security-Policy-Report-Only` value for `runtimeConfig.kestrel.siteCspReportOnly`, or `undefined` for an empty one, which sends no header. */
export function siteReportOnlyPolicy(value: unknown): string | undefined {
  const policy = textOf(value ?? '').trim()
  if (/[^\t\x20-\x7e\x80-\xff]/.test(policy))
    throw new Error(
      'site csp: siteCspReportOnly (NUXT_KESTREL_SITE_CSP_REPORT_ONLY) may only hold characters a response header can carry: one line, no characters beyond Latin-1',
    )
  return policy === '' ? undefined : policy
}

export default defineNitroPlugin((nitro) => {
  const runtime = useRuntimeConfig()
  const policy = siteReportOnlyPolicy(runtime.kestrel.siteCspReportOnly)
  if (policy === undefined) return
  nitro.hooks.hook('render:html', (_html, { event }) => {
    if (isAdminPath(getRequestURL(event).pathname, runtime.app.baseURL)) return
    if (getResponseHeader(event, 'content-security-policy-report-only') !== undefined) return
    setResponseHeader(event, 'content-security-policy-report-only', policy)
  })
})
