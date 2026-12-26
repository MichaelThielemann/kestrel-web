import { isAllowedHtmlUrl } from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'

/** Whether the sanitizer keeps `href` as the target of a link: http, https, mailto, tel, kestrel, or an address without a scheme. */
export function isAllowedLinkHref(href: string): boolean {
  return isAllowedHtmlUrl('a', 'href', href)
}

/** A link of a rich text: its words, `''` for none, and its address. */
export interface TextLink {
  text: string
  address: string
}

function linksOf(html: string): TextLink[] {
  if (typeof DOMParser === 'undefined') return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll('a[href]'), (link) => ({ text: (link.textContent ?? '').trim(), address: link.getAttribute('href') ?? '' }))
}

/** Every link in stored HTML whose address has a scheme the sanitizer refuses, so a save would drop the address and keep the words. */
export function droppedLinks(html: string): TextLink[] {
  return linksOf(html).filter(({ address }) => !isAllowedLinkHref(address))
}

/** The links of `dropped` whose words have no address in `html` that the sanitizer keeps. */
export function notLinkedAgain(dropped: readonly TextLink[], html: string): TextLink[] {
  const linked = dropped.length > 0 ? linksOf(html).filter(({ address }) => isAllowedLinkHref(address)).map(({ text }) => text) : []
  return dropped.filter(({ text }) => {
    const at = linked.indexOf(text)
    if (at >= 0) linked.splice(at, 1)
    return at < 0
  })
}
