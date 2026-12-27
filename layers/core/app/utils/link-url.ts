/** The JSON Schema `pattern` a stored link target must match: an `http:`, `https:`, `mailto:` or `tel:` URL (any letter case), or a target relative to the site (`/…`, `#…`, `?…`). */
export const SAFE_LINK_URL_PATTERN = '^(?:[Hh][Tt][Tt][Pp][Ss]?:|[Mm][Aa][Ii][Ll][Tt][Oo]:|[Tt][Ee][Ll]:|[/#?])'

const SAFE_LINK_URL = new RegExp(SAFE_LINK_URL_PATTERN)

function withoutOuterControls(url: string): string {
  let start = 0
  let end = url.length
  while (start < end && url.charCodeAt(start) <= 0x20) start++
  while (end > start && url.charCodeAt(end - 1) <= 0x20) end--
  return url.slice(start, end)
}

/**
 * The link target as a browser reads it (leading and trailing spaces and control characters dropped, tabs and line
 * breaks removed), or `null` when it is not an `http:`, `https:`, `mailto:` or `tel:` URL or a site-relative target.
 */
export function safeLinkUrl(url: string): string | null {
  const normalized = withoutOuterControls(url).replace(/[\t\n\r]/g, '')
  return SAFE_LINK_URL.test(normalized) ? normalized : null
}

const wellFormed = (text: string): string => text.replace(/\p{Surrogate}/gu, '\ufffd')

const percentEncoded = (text: string, unsafe: RegExp): string =>
  text.replace(unsafe, (char) => encodeURIComponent(char))
const withoutQuotes = (url: string): string => url.replaceAll("'", '%27')

const LOCAL_PART_UNSAFE = /[^A-Za-z0-9\-_.~!$'()*+,;:@]/gu
const QUERY_UNSAFE = /%(?![0-9A-Fa-f]{2})|[^A-Za-z0-9\-_.~!$&'()*+,;=:@/?%]/gu

const DOMAIN_UNSAFE = /[^A-Za-z0-9\-_.~[\]:]/gu

function mailDomain(domain: string): string {
  if (/[^\p{ASCII}]/u.test(domain) && !/[\s/\\?#@:%[\]]/u.test(domain)) {
    try {
      return percentEncoded(new URL(`http://${domain}`).hostname, DOMAIN_UNSAFE)
    } catch {
      return encodeURIComponent(domain)
    }
  }
  return percentEncoded(domain, DOMAIN_UNSAFE)
}

function mailRecipient(recipient: string): string {
  const at = recipient.lastIndexOf('@')
  if (at < 0) return percentEncoded(recipient, LOCAL_PART_UNSAFE)
  return `${percentEncoded(recipient.slice(0, at), LOCAL_PART_UNSAFE)}@${mailDomain(recipient.slice(at + 1))}`
}

/**
 * The `mailto:` URL of an e-mail address as it is typed: the local part percent-encoded, a domain with non-ASCII
 * characters as punycode, several addresses separated by commas. What follows the first `?` stays as written,
 * encoded only where a URL needs it. Never throws.
 */
export function mailtoHref(address: string): string {
  const text = wellFormed(address)
  const at = text.indexOf('?')
  const recipients = (at < 0 ? text : text.slice(0, at))
    .split(',')
    .map((recipient) => mailRecipient(recipient.trim()))
    .join(',')
  return withoutQuotes(`mailto:${recipients}${at < 0 ? '' : `?${percentEncoded(text.slice(at + 1), QUERY_UNSAFE)}`}`)
}

/** The `tel:` URL of a phone number as it is typed: without its white space, percent-encoded where needed; what is percent-encoded in it already stays. Never throws. */
export function telHref(number: string): string {
  const encoded = encodeURI(wellFormed(number).replace(/\s+/gu, ''))
    .replace(/%25([0-9A-Fa-f]{2})/g, '%$1')
    .replaceAll('#', '%23')
  return withoutQuotes(`tel:${encoded}`)
}
