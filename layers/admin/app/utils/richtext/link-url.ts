import { isAllowedHtmlUrl } from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'

/** Whether the sanitizer keeps `href` as the target of a link: http, https, mailto, tel, kestrel, or an address without a scheme. */
export function isAllowedLinkHref(href: string): boolean {
  return isAllowedHtmlUrl('a', 'href', href)
}

/** How many links of stored HTML a save would drop because their address has a scheme the sanitizer refuses. */
export function countDroppedLinks(html: string): number {
  if (typeof DOMParser === 'undefined') return 0
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let dropped = 0
  for (const link of doc.querySelectorAll('a[href]')) if (!isAllowedLinkHref(link.getAttribute('href') ?? '')) dropped++
  return dropped
}
