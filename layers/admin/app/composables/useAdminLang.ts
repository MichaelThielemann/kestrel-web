import { adminLangs } from '../i18n/catalogs'
import { matchKnownLang, pickLang } from '../i18n/lang'

function initialLang(): string {
  if (!import.meta.client) return 'en'
  return pickLang(adminLangs, navigator.languages)
}

export function useAdminLang() {
  const lang = useCookie<string>('kestrel-admin-lang', { default: initialLang })
  const known = matchKnownLang(adminLangs, String(lang.value ?? ''))
  if (known !== undefined && known !== lang.value) lang.value = known
  return lang
}
