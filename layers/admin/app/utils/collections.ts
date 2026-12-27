import blockTags from '#kestrel/consumer-block-tags'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { LAYOUT_FIELD } from '#kestrel/collections-ui'
import { resolveLocalized } from './localized'
import { humanizeFieldName } from './humanize'
import { BLOCK_ALIASES_FIELD } from './block-fields'

/** Whether a collection's served fields hold block aliases. Without the field the blocks editor offers none. */
export const hasBlockAliases = (fields: Record<string, unknown>): boolean => BLOCK_ALIASES_FIELD in fields

export interface ContentLocales {
  locales: string[]
  primary: string

  prefixPrimary: boolean
}

export const blockTagLabel = (tag: string, lang: string): string =>
  resolveLocalized(blockTags[tag], lang) ?? humanizeFieldName(tag)

export const collections = (schema: AdminSchema | null): AdminCollection[] => schema?.collections ?? []

export const findCollection = (schema: AdminSchema | null, name: string): AdminCollection | undefined =>
  collections(schema).find((c) => c.name === name)

export const editorOwnedFields = (schema: AdminSchema | null, name: string): string[] => {
  const collection = findCollection(schema, name)
  const owned = collection?.editorOwned ?? []
  return collection?.layoutField ? [...owned, LAYOUT_FIELD] : owned
}

/** The start page of a collection, `undefined` for one the site serves no document of at a locale's root. */
export const startPageOf = (schema: AdminSchema | null, name: string): AdminCollection['startPage'] =>
  findCollection(schema, name)?.startPage

export const contentLocales = (schema: AdminSchema | null): ContentLocales =>
  schema
    ? { locales: [...schema.locales.all], primary: schema.locales.primary, prefixPrimary: schema.locales.prefixPrimary }
    : { locales: [], primary: '', prefixPrimary: false }
