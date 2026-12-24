import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { effectScope, getCurrentInstance, getCurrentScope, type Ref } from 'vue'
import type { NuxtApp } from '#app'
import { adminLangs } from '../i18n/catalogs'
import { matchKnownLang, pickLang } from '../i18n/lang'

function initialLang(): string {
  if (!import.meta.client) return 'en'
  return pickLang(adminLangs, navigator.languages)
}

function storedLang(): Ref<string> {
  return usePreferenceCookie<string>('kestrel-admin-lang', {
    default: initialLang,
    read: (stored) => (stored === '' ? undefined : (matchKnownLang(adminLangs, String(stored)) ?? String(stored))),
  })
}

const langCookies = new WeakMap<NuxtApp, Ref<string>>()

function inComponentSetup(): boolean {
  return getCurrentInstance() !== null && getCurrentScope() !== undefined
}

/**
 * The admin's language: the one chosen in this browser, kept in a cookie, else the browser's own. A call outside a
 * component's setup (a route middleware, a plugin, an action, a render) gets the one cookie ref its app keeps for such
 * calls, so it leaves no cookie watcher behind that only the end of the app would stop.
 */
export function useAdminLang(): Ref<string> {
  if (import.meta.server || inComponentSetup()) return storedLang()
  const nuxtApp = useNuxtApp()
  let lang = langCookies.get(nuxtApp)
  if (!lang) {
    lang = effectScope(true).run(storedLang)!
    langCookies.set(nuxtApp, lang)
  }
  return lang
}
