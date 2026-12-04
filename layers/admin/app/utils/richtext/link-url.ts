import { isAllowedHtmlUrl } from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'

/** Whether the sanitizer keeps `href` as the target of a link: http, https, mailto, tel, kestrel, or an address without a scheme. */
export function isAllowedLinkHref(href: string): boolean {
  return isAllowedHtmlUrl('a', 'href', href)
}

/** The words of every link in stored HTML whose address has a scheme the sanitizer refuses, so a save would drop the address and keep the words. */
export function droppedLinkTexts(html: string): string[] {
  if (typeof DOMParser === 'undefined') return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const texts: string[] = []
  for (const link of doc.querySelectorAll('a[href]')) {
    if (!isAllowedLinkHref(link.getAttribute('href') ?? '')) texts.push((link.textContent ?? '').trim())
  }
  return texts
}
