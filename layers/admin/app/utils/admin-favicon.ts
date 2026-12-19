import { MARK_TILT, MARK_VIEWBOX, markCuts } from './kestrel-mark'

const TILE = '#244e87'
const MARK = '#fcfcfd'

/** The Kestrel mark on its accent tile as an SVG data URI, for the admin's `<link rel="icon">`. */
export function adminFaviconHref(): string {
  const shapes = markCuts.small
    .map((s) => `<path d="${s.d}"${s.transform ? ` transform="${s.transform}"` : ''}${s.evenOdd ? ' fill-rule="evenodd"' : ''}/>`)
    .join('')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${TILE}"/>` +
    `<svg x="4" y="4" width="24" height="24" viewBox="${MARK_VIEWBOX}"><g transform="${MARK_TILT}" fill="${MARK}">${shapes}</g></svg></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
