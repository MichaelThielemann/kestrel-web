import tokens from '../assets/scss/_tokens.scss?raw'
import { MARK_TILT, MARK_VIEWBOX, markCuts } from './kestrel-mark'

function lightToken(name: string): string {
  const value = new RegExp(`'${name}': (#[0-9a-fA-F]{6})`).exec(tokens)?.[1]
  if (value === undefined) throw new Error(`token ${name} is missing from _tokens.scss`)
  return value
}

/** The Kestrel mark on its accent tile as an SVG data URI, for the admin's `<link rel="icon">`; the colours are the light accent tokens. */
export function adminFaviconHref(): string {
  const shapes = markCuts.small
    .map(
      (s) =>
        `<path d="${s.d}"${s.transform ? ` transform="${s.transform}"` : ''}${s.evenOdd ? ' fill-rule="evenodd"' : ''}/>`,
    )
    .join('')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${lightToken('accent')}"/>` +
    `<svg x="4" y="4" width="24" height="24" viewBox="${MARK_VIEWBOX}"><g transform="${MARK_TILT}" fill="${lightToken('on-accent')}">${shapes}</g></svg></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
