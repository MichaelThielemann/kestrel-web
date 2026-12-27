import type { ApiErrorDetails, Document } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { withLocaleAliasMap, type LocaleAliasMaps } from './block-tree'
import { valuesEqual } from './edit-form'
import { mergeBlockTrees, type BlockMergePlan, type MergedBlocks } from './block-merge'
import type { FieldContentEqual } from './field-content'
import type { BlockFieldsByType } from './revision-normalize'

/** A record as stored at the moment it was read again: the answer itself, its values normalized like the form's, and its `updatedAt`, `null` when the account does not see it. */
export interface StoredRecord {
  row: Document
  values: Record<string, unknown>
  updatedAt: number | null
}

/** Blocks changed on both sides that merge block by block once the person editing chose a version for each block changed on both sides. */
export type BlockChoices = Extract<BlockMergePlan, { kind: 'choose' }>

/**
 * How the form's own edits meet a stored record that differs from the one the form was read from. `keep` holds, by field, the value
 * the form carries over: its own edit where only the form changed the field, both sides wrote the same value, or the
 * block trees merged block by block. `overlap` lists the fields both sides set to different values; `blocks` says the
 * blocks or their aliases changed on both sides and cannot be merged block by block; `blockChoices` holds the blocks
 * that merge once a version is chosen for each block changed on both sides.
 */
export type RebasePlan =
  | { kind: 'merge'; keep: Record<string, unknown>; own?: true }
  | {
      kind: 'overlap'
      keep: Record<string, unknown>
      fields: string[]
      blocks: boolean
      blockChoices?: BlockChoices
      status?: StatusConflict
    }

/**
 * Why an overlap asks for the workflow status, which `fields` then lists too. `changed`: the stored status differs
 * from the one the form was read with. `publishing`: the write puts the entry live while other fields were stored
 * meanwhile, which `unseen` names (the blocks and their aliases as the blocks field) and which go live with it.
 * `loaded` is the status the form was read with.
 */
export interface StatusConflict {
  field: string
  reason: 'changed' | 'publishing'
  loaded: unknown
  unseen: string[]
}

/** A save the editor cannot finish on its own: the stored record differs from the one the form was read from in a field the form changed too, or no longer exists. */
export type SaveConflict =
  | {
      kind: 'overlap'
      stored: StoredRecord
      keep: Record<string, unknown>
      fields: string[]
      blocks: boolean
      blockChoices?: BlockChoices
      status?: StatusConflict
    }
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
  blockFields: BlockFieldsByType
  locale: string
  /**
   * The workflow status field, and whether the write publishes. The status gets a choice of its own when it changed
   * meanwhile and the form holds another one, or when the write publishes over other fields changed meanwhile that
   * the overlap does not list already.
   */
  status?: { field: string; publishing: boolean }
  /** The values of the last write of this form that got no answer. */
  sent?: Record<string, unknown> | null
  /** Compares two values of a field; without it every difference counts, that between an empty text and `null` too. */
  equal?: FieldContentEqual
  /** Whether the form's empty value is a change although `equal` finds none: `null` where the baseline holds an empty text, or the reverse. */
  nullChanged?: (key: string) => boolean
}

function aliasMaps(value: unknown): LocaleAliasMaps | undefined {
  return boundaryCast<LocaleAliasMaps | null | undefined>(value, 'json') ?? undefined
}

/** Whether two values of one field are the same for the editor of `locale`: the block alias maps only in that locale, every other field as a whole, by `equal` where it is given. */
export function sameFieldValue(
  key: string,
  a: unknown,
  b: unknown,
  locale: string,
  equal?: FieldContentEqual,
): boolean {
  if (key !== BLOCK_ALIASES_FIELD) return equal === undefined ? valuesEqual(a, b) : equal(key, a, b)
  return valuesEqual(aliasMaps(a)?.[locale], aliasMaps(b)?.[locale])
}

function ownValue(
  key: string,
  stored: Record<string, unknown>,
  values: Record<string, unknown>,
  locale: string,
): unknown {
  return key === BLOCK_ALIASES_FIELD
    ? withLocaleAliasMap(aliasMaps(stored[key]), locale, aliasMaps(values[key])?.[locale] ?? {})
    : values[key]
}

/** The values a block merge puts into the blocks field and the edited locale's block aliases, the other locales' aliases as stored. */
export function mergedBlockValues(
  merged: MergedBlocks,
  input: { fieldKeys: readonly string[]; stored: Record<string, unknown>; blocksField: string; locale: string },
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (input.fieldKeys.includes(input.blocksField)) out[input.blocksField] = merged.blocks
  if (input.fieldKeys.includes(BLOCK_ALIASES_FIELD))
    out[BLOCK_ALIASES_FIELD] = withLocaleAliasMap(
      aliasMaps(input.stored[BLOCK_ALIASES_FIELD]),
      input.locale,
      merged.aliases,
    )
  return out
}

function planBlocks(input: RebaseInput): BlockMergePlan {
  const { baseline, values, stored, blocksField, blockFields, locale } = input
  const version = (source: Record<string, unknown>) => ({
    blocks: source[blocksField],
    aliases: aliasMaps(source[BLOCK_ALIASES_FIELD])?.[locale],
  })
  return mergeBlockTrees(version(baseline), version(values), version(stored), blockFields)
}

function overOwnWrite(input: RebaseInput, sent: Record<string, unknown>): RebasePlan {
  const { baseline, values, stored, locale, equal } = input
  const keep: Record<string, unknown> = {}
  for (const key of input.fieldKeys) {
    const putBack = key === input.status?.field && sameFieldValue(key, values[key], baseline[key], locale, equal)
    if (!putBack && !sameFieldValue(key, values[key], sent[key], locale, equal))
      keep[key] = ownValue(key, stored, values, locale)
  }
  return { kind: 'merge', keep, own: true }
}

/**
 * Compares the form's own edits with what another write stored meanwhile, field by field; the alias maps only for the
 * locale being edited. The blocks and their aliases count as one unit: when both sides changed either, the block trees
 * are merged block by block.
 */
export function planRebase(input: RebaseInput): RebasePlan {
  const { sent } = input
  if (
    sent &&
    input.fieldKeys.every((key) => sameFieldValue(key, input.stored[key], sent[key], input.locale, input.equal))
  )
    return overOwnWrite(input, sent)
  const { baseline, values, stored, blocksField, locale, equal } = input
  const keep: Record<string, unknown> = {}
  const fields: string[] = []
  const unit =
    blocksField && input.fieldKeys.includes(blocksField)
      ? [blocksField, BLOCK_ALIASES_FIELD].filter((key) => input.fieldKeys.includes(key))
      : []
  const unitDiffers = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
    unit.some((key) => !sameFieldValue(key, a[key], b[key], locale, equal))
  let blocks = unitDiffers(values, baseline) && unitDiffers(stored, baseline) && unitDiffers(stored, values)

  for (const key of input.fieldKeys) {
    const aliases = key === BLOCK_ALIASES_FIELD
    if (blocks && unit.includes(key)) continue
    if (sameFieldValue(key, values[key], baseline[key], locale, equal) && input.nullChanged?.(key) !== true) continue
    if (
      sameFieldValue(key, stored[key], baseline[key], locale, equal) ||
      sameFieldValue(key, stored[key], values[key], locale, equal)
    ) {
      keep[key] = ownValue(key, stored, values, locale)
      continue
    }
    if (aliases || key === blocksField) blocks = true
    else fields.push(key)
  }

  let blockChoices: BlockChoices | undefined
  if (blocks && blocksField) {
    const merge = planBlocks(input)
    if (merge.kind === 'merged') Object.assign(keep, mergedBlockValues(merge.result, input))
    if (merge.kind === 'choose') blockChoices = merge
    if (merge.kind !== 'unmergeable') {
      blocks = false
      if (merge.kind === 'choose') {
        Reflect.deleteProperty(keep, blocksField)
        Reflect.deleteProperty(keep, BLOCK_ALIASES_FIELD)
      }
    }
  }

  const status = statusConflict(input, fields, blocks || blockChoices !== undefined)
  if (status) {
    if (!fields.includes(status.field)) fields.push(status.field)
    Reflect.deleteProperty(keep, status.field)
  }

  if (fields.length > 0 || blocks || blockChoices)
    return {
      kind: 'overlap',
      keep,
      fields,
      blocks,
      ...(blockChoices ? { blockChoices } : {}),
      ...(status ? { status } : {}),
    }
  return { kind: 'merge', keep }
}

function statusConflict(input: RebaseInput, fields: readonly string[], blocksShown: boolean): StatusConflict | null {
  const { status, baseline, values, stored, locale, equal } = input
  if (!status || !input.fieldKeys.includes(status.field)) return null
  const field = status.field
  const same = (key: string, a: unknown, b: unknown): boolean => sameFieldValue(key, a, b, locale, equal)
  if (same(field, values[field], stored[field])) return null
  const loaded = baseline[field]
  if (!same(field, stored[field], loaded)) return { field, reason: 'changed', loaded, unseen: [] }
  if (!status.publishing) return null
  const unit = new Set([input.blocksField, BLOCK_ALIASES_FIELD])
  const unseen = [
    ...new Set(
      input.fieldKeys
        .filter(
          (key) =>
            key !== field &&
            !fields.includes(key) &&
            !(blocksShown && unit.has(key)) &&
            !same(key, stored[key], baseline[key]),
        )
        .map((key) => (key === BLOCK_ALIASES_FIELD && input.blocksField ? input.blocksField : key)),
    ),
  ]
  return unseen.length ? { field, reason: 'publishing', loaded, unseen } : null
}

/**
 * The values that put the form's own version over the stored record in every field of an overlap, the blocks and the
 * edited locale's block aliases included; with them, a save replaces what the other write stored in those fields.
 */
export function ownVersionOver(
  conflict: Extract<SaveConflict, { kind: 'overlap' }>,
  values: Record<string, unknown>,
  blocksField: string,
  locale: string,
): Record<string, unknown> {
  const keys = [...conflict.fields, ...(conflict.blocks ? [blocksField, BLOCK_ALIASES_FIELD] : [])]
  const own: Record<string, unknown> = { ...conflict.keep }
  for (const key of keys) {
    if (key in values) own[key] = ownValue(key, conflict.stored.values, values, locale)
  }
  return own
}

/** Whether a write was refused because the stored `updatedAt` differs from the `expectedUpdatedAt` it carried. */
export function isStaleConflict(failure: { code?: string; details?: ApiErrorDetails } | null | undefined): boolean {
  return failure?.code === 'CONFLICT' && failure.details?.reason === 'stale'
}

const VERSION_UNKNOWN = 'VERSION_UNKNOWN'

/** The failure of a write left unsent because the `updatedAt` its record was read with is unknown; without it, the write would replace what it never saw. */
export const versionUnknown = { code: VERSION_UNKNOWN, reached: false } as const

/** `versionUnknown` of a record whose `updatedAt` the account does not see. */
export const versionHidden = {
  ...versionUnknown,
  status: 0,
  retryable: false,
  message: '',
  details: { reason: 'version-hidden' },
} as const

/** The failure of a write that names `expectedUpdatedAt`: `versionHidden` when that is `null`, which stands for one the account does not see. */
export const hiddenVersion = (expectedUpdatedAt: number | null | undefined): typeof versionHidden | null =>
  expectedUpdatedAt === null ? versionHidden : null

/** Whether a write was left unsent for want of the record's `updatedAt` (`versionUnknown`). */
export function isVersionUnknown(failure: { code?: string; reached?: boolean } | null | undefined): boolean {
  return failure?.code === VERSION_UNKNOWN && failure.reached === false
}

/** Whether a write was left unsent because the account does not see the record's `updatedAt` (`versionHidden`). */
export function isVersionHidden(
  failure: { code?: string; reached?: boolean; details?: Pick<ApiErrorDetails, 'reason'> } | null | undefined,
): boolean {
  return isVersionUnknown(failure) && failure?.details?.reason === versionHidden.details.reason
}

/** The `expectedUpdatedAt` of a write to a single document that was never stored: the server refuses it once the document exists. */
export const NEVER_STORED = 0

/** The query of a write that carries `expectedUpdatedAt` when the record was read with one; `undefined` when there is nothing to send. */
export function withExpectedUpdatedAt(
  query: Record<string, unknown> | undefined,
  expectedUpdatedAt: number | null | undefined,
): Record<string, unknown> | undefined {
  if (expectedUpdatedAt === null || expectedUpdatedAt === undefined) return query
  return { ...query, expectedUpdatedAt }
}

/**
 * The plan for laying a working copy (`values`) over the entry as stored. Without the state the copy began from nothing
 * tells which side changed a field, so every field that differs is asked about; blocks are then chosen as a whole.
 */
export function planCopyMerge(
  input: Omit<RebaseInput, 'baseline' | 'status'> & { baseline: Record<string, unknown> | null },
): RebasePlan {
  const { baseline, fieldKeys, values, stored, blocksField, locale, equal, nullChanged } = input
  if (baseline !== null) return planRebase({ ...input, baseline })
  const differing = fieldKeys.filter((key) => !sameFieldValue(key, values[key], stored[key], locale, equal))
  const keep = Object.fromEntries(
    fieldKeys.filter((key) => !differing.includes(key) && nullChanged?.(key) === true).map((key) => [key, values[key]]),
  )
  if (differing.length === 0) return { kind: 'merge', keep }
  const blocks = differing.some((key) => key === blocksField || key === BLOCK_ALIASES_FIELD)
  return {
    kind: 'overlap',
    keep,
    fields: differing.filter((key) => key !== blocksField && key !== BLOCK_ALIASES_FIELD),
    blocks,
  }
}
