import type { CookieOptions } from '#app'
import { computed, type WritableComputedRef } from 'vue'

/** Attributes of the admin's preference cookies: `Secure` only on an HTTPS page, so plain-HTTP development keeps working, always `SameSite=Strict` and the site-wide path. */
export function preferenceCookieOptions(protocol: string): Pick<CookieOptions, 'secure' | 'sameSite' | 'path'> {
  return { secure: protocol === 'https:', sameSite: 'strict', path: '/' }
}

/**
 * A preference the admin remembers in a cookie of the browser, with the attributes of `preferenceCookieOptions()` taken
 * from the page's protocol. `read` gives the preference for a stored value, or `undefined` for one that is of no use.
 * While nothing usable is stored, also after the cookie was deleted with the page open, the value is `default()`.
 * Reading never writes the cookie; only setting the value does, so the cookie holds nothing but a choice somebody made.
 */
export function usePreferenceCookie<T>(
  name: string,
  options: { default: () => T; read: (stored: unknown) => T | undefined },
): WritableComputedRef<T> {
  const stored = useCookie<unknown>(name, preferenceCookieOptions(useRequestURL().protocol))
  return computed({
    get: () =>
      (stored.value === undefined || stored.value === null ? undefined : options.read(stored.value)) ??
      options.default(),
    set: (value) => {
      stored.value = value
    },
  })
}
