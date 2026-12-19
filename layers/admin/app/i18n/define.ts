import type { en } from './en'

export type Catalog = Record<string, string>

export type CatalogKey = keyof typeof en

export type FieldTypeKey = `field.type.${string}`

/** `field.type.<name>` is an open key family: a project names its own field types there. */
export function isFieldTypeKey(key: string): key is FieldTypeKey {
  return key.startsWith('field.type.')
}

export type CatalogOverrides = Partial<Record<CatalogKey | FieldTypeKey, string>>

export type AdminI18n = Record<string, CatalogOverrides>

export function defineAdminI18n(overrides: AdminI18n): AdminI18n {
  return overrides
}
