import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { slugify } from './slugify'

/** Shortens a derived address to `max` characters, at a hyphen in its second half where there is one; the result never ends in a hyphen. */
export function fitAddress(address: string, max = SLUG_MAX_LENGTH): string {
  if (address.length <= max) return address
  const hyphen = address.lastIndexOf('-', max)
  return address.slice(0, hyphen >= max / 2 ? hyphen : max).replace(/(?<!-)-+$/, '')
}

/** The address a title gives, within the bound of an address field. */
export const addressOf = (title: string): string => fitAddress(slugify(title))

/** `base` with the number `n` appended, shortened so that the number fits. */
export function numberedAddress(base: string, n: number): string {
  const suffix = `-${n}`
  return `${fitAddress(base, SLUG_MAX_LENGTH - suffix.length)}${suffix}`
}
