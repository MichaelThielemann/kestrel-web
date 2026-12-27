import type { BlockNode } from '#kestrel-admin/types/api'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { diffBlockAliases, type AliasChange } from './revision-aliases'
import { diffBlockTrees, type BlockListChange } from './revision-block-diff'
import { asBlocks, normalizeBlocks, stable, type BlockFieldsByType } from './revision-normalize'
import { isEmptyValue } from './kestrel/empty-value'
import { withoutStrays, type StraySchema } from './stray-values'

export interface BlockCount {
  total: number
  byType: Record<string, number>
}

export interface BlockChange {
  type: string
  before: number
  after: number
}

export interface RevisionDiff {
  fields: string[]
  /** The blocks whose alias differs; `fields` names the field of the aliases when there is one. */
  aliases: AliasChange[]
  /** The fields with a value in `current` that the version does not have; a restore or a load leaves them as they are. */
  notInVersion: string[]
  /** The fields with a value in the version that `current` does not have. */
  notInCurrent: string[]
  blocks: BlockChange[]
  blocksBefore: number
  blocksAfter: number
  /** The normalized block trees differ in content, order or structure. */
  blockContentChanged: boolean
  /** Per-block changes by id; `null` when a block lacks an id or an id occurs twice. */
  blockList: BlockListChange[] | null
  equal: boolean
}

export function countRevisionBlocks(nodes: readonly BlockNode[]): BlockCount {
  const byType: Record<string, number> = {}
  let total = 0
  const walk = (list: readonly BlockNode[]): void => {
    for (const node of list) {
      total += 1
      byType[node.type] = (byType[node.type] ?? 0) + 1
      for (const slot of Object.values(node.slots ?? {})) walk(asBlocks(slot))
    }
  }
  walk(nodes)
  return { total, byType }
}

/**
 * What differs between a stored version and the editor's content. `unsetValues` are the values the editor holds for a
 * field stored as `null`: a field that is empty in the version and holds that value in `current` is unchanged. `locale`
 * is the language of both; the block aliases of the others have no blocks to name. With `schema` a value it has no
 * field for any more is no difference: a save takes it out, not the person editing.
 */
export function diffRevision(
  storedVersion: Record<string, unknown> | null,
  currentValues: Record<string, unknown>,
  fieldKeys: readonly string[],
  blocksField: string,
  schema?: StraySchema,
  unsetValues?: Record<string, unknown>,
  locale?: string,
): RevisionDiff {
  const shown = (values: Record<string, unknown>) =>
    schema ? { ...values, ...withoutStrays(values, fieldKeys, blocksField, schema).values } : values
  const snapshot = storedVersion && shown(storedVersion)
  const current = shown(currentValues)
  const fieldsByType: BlockFieldsByType | undefined =
    schema && Object.fromEntries(schema.blocks.map((def) => [def.name, def.fields]))
  const aliases =
    blocksField && fieldKeys.includes(BLOCK_ALIASES_FIELD)
      ? diffBlockAliases(snapshot?.[BLOCK_ALIASES_FIELD], current[BLOCK_ALIASES_FIELD], {
          locale,
          blocksBefore: snapshot?.[blocksField],
          blocksAfter: current[blocksField],
        })
      : []
  const fields: string[] = []
  const notInVersion: string[] = []
  const notInCurrent: string[] = []
  for (const key of fieldKeys) {
    if (key === blocksField) continue
    if (blocksField && key === BLOCK_ALIASES_FIELD) {
      if (aliases.length) fields.push(key)
      continue
    }
    const before = snapshot?.[key]
    const after = current[key]
    if (isEmptyValue(before) && isEmptyValue(after)) continue
    if (snapshot && before === undefined) {
      notInVersion.push(key)
      continue
    }
    if (after === undefined) {
      notInCurrent.push(key)
      continue
    }
    if (isEmptyValue(before) && unsetValues && key in unsetValues && stable(after) === stable(unsetValues[key]))
      continue
    if (stable(before) !== stable(after)) fields.push(key)
  }

  const before = blocksField ? countRevisionBlocks(asBlocks(snapshot?.[blocksField])) : { total: 0, byType: {} }
  const after = blocksField ? countRevisionBlocks(asBlocks(current[blocksField])) : { total: 0, byType: {} }
  const types = [...new Set([...Object.keys(before.byType), ...Object.keys(after.byType)])].sort()
  const blocks = types
    .map((type) => ({ type, before: before.byType[type] ?? 0, after: after.byType[type] ?? 0 }))
    .filter((change) => change.before !== change.after)

  const treeBefore = blocksField ? normalizeBlocks(snapshot?.[blocksField], fieldsByType) : []
  const treeAfter = blocksField ? normalizeBlocks(current[blocksField], fieldsByType) : []
  const blockContentChanged = stable(treeBefore) !== stable(treeAfter)
  const blockList = blockContentChanged ? diffBlockTrees(treeBefore, treeAfter) : []

  return {
    fields,
    aliases,
    notInVersion,
    notInCurrent,
    blocks,
    blocksBefore: before.total,
    blocksAfter: after.total,
    blockContentChanged,
    blockList,
    equal: fields.length === 0 && !blockContentChanged,
  }
}
