import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { effectScope, getCurrentInstance, getCurrentScope, type Ref } from 'vue'
import type { NuxtApp } from '#app'
import { adminLangs } from '../i18n/catalogs'
import { matchKnownLang, pickLang } from '../i18n/lang'

function initialLang(): string {
  if (!import.meta.client) return 'en'
  return pickLang(adminLangs, navigator.languages)
}

const langCookies = new WeakMap<NuxtApp, Ref<string>>()

function inComponentSetup(): boolean {
  return getCurrentInstance() !== null && getCurrentScope() !== undefined
}

function langCookie(): Ref<string> {
  if (import.meta.server || inComponentSetup()) return usePreferenceCookie<string>('kestrel-admin-lang', { default: initialLang })
  const nuxtApp = useNuxtApp()
  let lang = langCookies.get(nuxtApp)
  if (!lang) {
    lang = effectScope(true).run(() => usePreferenceCookie<string>('kestrel-admin-lang', { default: initialLang }))!
    langCookies.set(nuxtApp, lang)
  }
  return lang
}

/**
 * The admin's language, stored in a cookie. A call outside a component's setup (a route middleware, a plugin, an
 * action, a render) gets the one cookie ref its app keeps for such calls, so it leaves no cookie watcher behind that
 * only the end of the app would stop.
 */
export function useAdminLang(): Ref<string> {
  const lang = langCookie()
  const known = matchKnownLang(adminLangs, String(lang.value ?? ''))
  if (known !== undefined && known !== lang.value) lang.value = known
  return lang
}
