import type { ApiErrorDetails, Document } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { withLocaleAliasMap, type LocaleAliasMaps } from './block-tree'
import { valuesEqual } from './edit-form'

/** A record as stored at the moment it was read again: the answer itself, its values normalized like the form's, and its `updatedAt`. */
export interface StoredRecord {
  row: Document
  values: Record<string, unknown>
  updatedAt: number
}

/**
 * How the form's own edits meet a stored record that differs from the one the form was read from. `keep` holds, by field, the value
 * the form carries over: its own edit where only the form changed the field, or both sides wrote the same value.
 * `overlap` lists the fields both sides set to different values; `blocks` says the blocks or their aliases are
 * among them.
 */
export type RebasePlan =
  | { kind: 'merge', keep: Record<string, unknown> }
  | { kind: 'overlap', keep: Record<string, unknown>, fields: string[], blocks: boolean }

/** A save the editor cannot finish on its own: the stored record differs from the one the form was read from in a field the form changed too, or no longer exists. */
export type SaveConflict =
  | { kind: 'overlap', stored: StoredRecord, keep: Record<string, unknown>, fields: string[], blocks: boolean }
  | { kind: 'gone' }

export interface RebaseInput {
  fieldKeys: readonly string[]
  /** The values as last read or saved. */
  baseline: Record<string, unknown>
  /** The form's values now. */
  values: Record<string, unknown>
  /** The values stored now, normalized like `baseline`. */
  stored: Record<string, unknown>
  blocksField: string
  locale: string
}

function aliasMaps(value: unknown): LocaleAliasMaps | undefined {
  return boundaryCast<LocaleAliasMaps | null | undefined>(value, 'json') ?? undefined
}

/** Whether two values of one field are the same for the editor of `locale`: the block alias maps only in that locale, every other field as a whole. */
export function sameFieldValue(key: string, a: unknown, b: unknown, locale: string): boolean {
  if (key !== BLOCK_ALIASES_FIELD) return valuesEqual(a, b)
  return valuesEqual(aliasMaps(a)?.[locale], aliasMaps(b)?.[locale])
}

function ownValue(key: string, stored: Record<string, unknown>, values: Record<string, unknown>, locale: string): unknown {
  return key === BLOCK_ALIASES_FIELD ? withLocaleAliasMap(aliasMaps(stored[key]), locale, aliasMaps(values[key])?.[locale] ?? {}) : values[key]
}

/** Compares the form's own edits with what another write stored meanwhile, field by field; the alias maps only for the locale being edited. */
export function planRebase(input: RebaseInput): RebasePlan {
  const { baseline, values, stored, blocksField, locale } = input
  const keep: Record<string, unknown> = {}
  const fields: string[] = []
  let blocks = false

  for (const key of input.fieldKeys) {
    const aliases = key === BLOCK_ALIASES_FIELD
    if (sameFieldValue(key, values[key], baseline[key], locale)) continue
    if (sameFieldValue(key, stored[key], baseline[key], locale) || sameFieldValue(key, stored[key], values[key], locale)) {
      keep[key] = ownValue(key, stored, values, locale)
      continue
    }
    if (aliases || key === blocksField) blocks = true
    else fields.push(key)
  }

  return fields.length > 0 || blocks ? { kind: 'overlap', keep, fields, blocks } : { kind: 'merge', keep }
}

/**
 * The values that put the form's own version over the stored record in every field of an overlap, the blocks and the
 * edited locale's block aliases included; with them, a save replaces what the other write stored in those fields.
 */
export function ownVersionOver(conflict: Extract<SaveConflict, { kind: 'overlap' }>, values: Record<string, unknown>, blocksField: string, locale: string): Record<string, unknown> {
  const keys = [...conflict.fields, ...(conflict.blocks ? [blocksField, BLOCK_ALIASES_FIELD] : [])]
  const own: Record<string, unknown> = { ...conflict.keep }
  for (const key of keys) {
    if (key in values) own[key] = ownValue(key, conflict.stored.values, values, locale)
  }
  return own
}

/** Whether a write was refused because the stored `updatedAt` differs from the `expectedUpdatedAt` it carried. */
export function isStaleConflict(failure: { code?: string, details?: ApiErrorDetails } | null | undefined): boolean {
  return failure?.code === 'CONFLICT' && failure.details?.reason === 'stale'
}

/** The query of a write that carries `expectedUpdatedAt` when the record was read with one; `undefined` when there is nothing to send. */
export function withExpectedUpdatedAt(query: Record<string, unknown> | undefined, expectedUpdatedAt: number | null): Record<string, unknown> | undefined {
  if (expectedUpdatedAt === null) return query
  return { ...query, expectedUpdatedAt }
}
