import { isAllowedHtmlUrl } from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'
import { correctLinkAddress } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'

/** Whether the server keeps `href` as the target of a link once it has corrected it: http, https, mailto, tel, kestrel, or an address without a scheme. */
export function isAllowedLinkHref(href: string): boolean {
  return isAllowedHtmlUrl('a', 'href', correctLinkAddress(href, 'url').value)
}

/** A link of a rich text: its words, `''` for none, and its address. */
export interface TextLink {
  text: string
  address: string
}

function linksOf(html: string): TextLink[] {
  if (typeof DOMParser === 'undefined') return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll('a[href]'), (link) => ({
    text: (link.textContent ?? '').trim(),
    address: link.getAttribute('href') ?? '',
  }))
}

/** Every link in stored HTML whose address has a scheme the sanitizer refuses, so a save would drop the address and keep the words. */
export function droppedLinks(html: string): TextLink[] {
  return linksOf(html).filter(({ address }) => !isAllowedLinkHref(address))
}

const keptLinks = (html: string): string[] =>
  linksOf(html)
    .filter(({ address }) => isAllowedLinkHref(address))
    .map(({ text }) => text)

/** The links of `dropped` whose words got no address the sanitizer keeps on the way from the text `before` to `after`; a link with the same words that `before` has already is not theirs. */
export function notLinkedAgain(dropped: readonly TextLink[], before: string, after: string): TextLink[] {
  if (dropped.length === 0) return []
  const linked = keptLinks(after)
  const taken = (text: string): boolean => {
    const at = linked.indexOf(text)
    if (at >= 0) linked.splice(at, 1)
    return at >= 0
  }
  keptLinks(before).forEach(taken)
  return dropped.filter(({ text }) => !taken(text))
}
