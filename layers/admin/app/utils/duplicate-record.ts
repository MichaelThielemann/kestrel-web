import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { BLOCK_ALIASES_FIELD, BLOCKS_FIELD } from './block-fields'
import { cloneBlockTree, type BlockRow, type LocaleAliasMaps } from './block-tree'
import { stripLinkResolution } from './edit-form'
import { isTextField } from './field-content'

/** How many numbered slugs (`-2`, `-3`, …) a copy tries before it gives up. */
export const MAX_SLUG_ATTEMPTS = 20

export interface CopyInput {
  fields: Record<string, SerializedField>
  source: Record<string, unknown>
  /** The language the copy is created in. */
  locale: string
  /** Whether the collection has translations; only then does the body carry the language. */
  translatable: boolean
  workflow?: Workflow
  blocksEnabled: boolean
  /** Appended to the title, for example "(copy)". */
  titleSuffix: string
  genId: () => string
}

/** The slug fields of a collection, in field order. */
export const slugFieldsOf = (fields: Record<string, SerializedField>): string[] =>
  Object.keys(fields).filter((name) => fields[name]?.type === 'slug')

function cloneBlocks(value: unknown, genId: () => string): { blocks: BlockRow[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>()
  const rows = Array.isArray(value) ? boundaryCast<BlockRow[]>(value, 'json') : []
  const blocks = rows.map((row) => cloneBlockTree(row, genId, (oldId, newId) => idMap.set(oldId, newId)))
  return { blocks, idMap }
}

function remapAliases(value: unknown, locale: string, idMap: ReadonlyMap<string, string>): LocaleAliasMaps {
  const maps = boundaryCast<LocaleAliasMaps | null | undefined>(value, 'json')
  const own = maps?.[locale] ?? {}
  const mapped: Record<string, string> = {}
  for (const [oldId, alias] of Object.entries(own)) {
    const newId = idMap.get(oldId)
    if (newId !== undefined) mapped[newId] = alias
  }
  return { [locale]: mapped }
}

/**
 * The body that creates a copy of `source` in one language. It carries every served field that holds a value, an
 * emptied required text too, except unique fields other than the slug. The title is followed by `titleSuffix`, the
 * status of a workflow collection is the draft value, and the blocks have new ids, under which the aliases of that
 * language stand. Slug fields carry the source value; the caller numbers them, see `numberedAddress`.
 */
export function copyBody(input: CopyInput): Record<string, unknown> {
  const { fields, source, locale, translatable, workflow, blocksEnabled, titleSuffix, genId } = input
  const body: Record<string, unknown> = translatable ? { locale } : {}
  for (const [name, field] of Object.entries(fields)) {
    const value = source[name]
    if (
      name === BLOCK_ALIASES_FIELD ||
      value === undefined ||
      (value === null && !(field.required && isTextField(field)))
    )
      continue
    if (field.unique && field.type !== 'slug') continue
    body[name] = stripLinkResolution(value)
  }

  const title = body.title
  if (typeof title === 'string' && title.trim() !== '' && titleSuffix !== '') body.title = `${title} ${titleSuffix}`
  if (workflow) body[workflow.field] = workflow.draft

  if (blocksEnabled && BLOCKS_FIELD in fields) {
    const { blocks, idMap } = cloneBlocks(source[BLOCKS_FIELD], genId)
    body[BLOCKS_FIELD] = blocks
    if (BLOCK_ALIASES_FIELD in fields) {
      const aliases = remapAliases(source[BLOCK_ALIASES_FIELD], locale, idMap)
      if (Object.keys(aliases[locale] ?? {}).length > 0) body[BLOCK_ALIASES_FIELD] = aliases
    }
  }
  return body
}

/** The unique fields other than the slug that hold a value in `source`; a copy leaves them empty. */
export function skippedUniqueFields(
  fields: Record<string, SerializedField>,
  source: Record<string, unknown>,
): string[] {
  return Object.keys(fields).filter((name) => {
    const field = fields[name]
    const value = source[name]
    return (
      field?.unique === true &&
      field.type !== 'slug' &&
      name !== BLOCK_ALIASES_FIELD &&
      value !== null &&
      value !== undefined &&
      value !== ''
    )
  })
}

/** Whether `source`, read in `locale`, holds a translation; a collection without translations always does. */
export function hasTranslation(source: Record<string, unknown>, locale: string, translatable: boolean): boolean {
  if (!translatable) return true
  const flags = boundaryCast<Record<string, boolean> | undefined>(source._translations, 'json')
  return flags ? flags[locale] !== false : source.title != null
}
