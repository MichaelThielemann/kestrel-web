import type { CookieOptions, CookieRef } from '#app'

/** Attributes of the admin's preference cookies: `Secure` only on an HTTPS page, so plain-HTTP development keeps working, always `SameSite=Strict` and the site-wide path. */
export function preferenceCookieOptions(protocol: string): Pick<CookieOptions, 'secure' | 'sameSite' | 'path'> {
  return { secure: protocol === 'https:', sameSite: 'strict', path: '/' }
}

/** `useCookie` for a preference the admin reads and writes in the browser, with the attributes of `preferenceCookieOptions()` taken from the page's protocol on server and client alike. */
export function usePreferenceCookie<T>(name: string, options: { default: () => T }): CookieRef<T> {
  return useCookie<T>(name, { ...options, ...preferenceCookieOptions(useRequestURL().protocol) })
}
