import type { en } from './en'

export type Catalog = Record<string, string>

export type CatalogKey = keyof typeof en

export const FIELD_TYPE_KEY_PREFIX = 'field.type.'

export type FieldTypeKey = `field.type.${string}`

export function fieldTypeKey(type: string): FieldTypeKey {
  return `${FIELD_TYPE_KEY_PREFIX}${type}`
}

/** Whether `key` names one of the given field types; `field.type.<name>` is an open key family for the project's own types. */
export function isFieldTypeKey(key: string, typeNames: readonly string[]): key is FieldTypeKey {
  return typeNames.some((name) => fieldTypeKey(name) === key)
}

export type CatalogOverrides = Partial<Record<CatalogKey | FieldTypeKey, string>>

export type AdminI18n = Record<string, CatalogOverrides>

export function defineAdminI18n(overrides: AdminI18n): AdminI18n {
  return overrides
}
