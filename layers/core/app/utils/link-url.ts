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
