import { en } from '../i18n/en'
import { adminCatalogs, adminLangs } from '../i18n/catalogs'
import { interpolate, translate } from '../i18n/translate'
import { useAdminLang } from '#kestrel-admin/composables/useAdminLang'

export type { AdminI18n, Catalog, CatalogKey, CatalogOverrides } from '../i18n/define'

export const ADMIN_LANGS = adminLangs
export type AdminLang = string

export { interpolate, translate }

export function useT() {
  const lang = useAdminLang()
  const t = (key: string, params?: Record<string, unknown>) =>
    translate(adminCatalogs[lang.value] ?? en, en, key, params)
  return { t, lang }
}
