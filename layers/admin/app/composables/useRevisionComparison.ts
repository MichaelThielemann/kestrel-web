import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import type { BlockChangeKind } from '../utils/revision-block-diff'
import { diffRevision } from '../utils/revision-diff'
import { asBlocks } from '../utils/revision-normalize'
import { fieldNames } from '../utils/revision-restore'
import { blockPropDiffs, type FieldChange } from '../utils/revision-value-diff'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'

export type ComparisonTarget = 'editor' | 'version'

const BLOCK_CHANGE_KEYS: Record<ComparisonTarget, Record<BlockChangeKind, string>> = {
  editor: {
    added: 'revisions.diffBlockAdded',
    removed: 'revisions.diffBlockRemoved',
    moved: 'revisions.diffBlockMoved',
    changed: 'revisions.diffBlockChanged',
    hidden: 'revisions.diffBlockHidden',
    shown: 'revisions.diffBlockShown',
  },
  version: {
    added: 'revisions.compareBlockAdded',
    removed: 'revisions.compareBlockRemoved',
    moved: 'revisions.diffBlockMoved',
    changed: 'revisions.diffBlockChanged',
    hidden: 'revisions.compareBlockHidden',
    shown: 'revisions.compareBlockShown',
  },
}

export interface ComparisonSource {
  /** The stored content the comparison starts from. */
  snapshot: () => Record<string, unknown> | null
  /** The content it is compared with: the editor's values or the snapshot of another version. */
  values: () => Record<string, unknown>
  emptyValues: () => Record<string, unknown> | undefined
  fieldKeys: () => readonly string[]
  fieldLabels: () => Record<string, string>
  fieldDefs: () => Record<string, SerializedField>
  blocksField: () => string
  against: () => ComparisonTarget
}

export interface BlockEntry {
  key: string
  id: string
  type: string
  /** The definitions of the block's props, for naming and comparing them. */
  fields: Record<string, SerializedField>
  kinds: BlockChangeKind[]
  text: string
  props: FieldChange[]
}

export function useRevisionComparison(source: ComparisonSource) {
  const { t, lang } = useT()
  const { blocks: blockDefinitions } = useBlocks()
  const blockDefinitionByType = computed(() => Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def])))

  const diff = computed(() => {
    const snapshot = source.snapshot()
    if (!snapshot) return null
    const fieldsByType = Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def.fields]))
    const unset = source.against() === 'editor' ? source.emptyValues() : undefined
    return diffRevision(snapshot, source.values(), source.fieldKeys(), source.blocksField(), fieldsByType, unset)
  })

  const changedFields = computed(() => fieldNames(diff.value?.fields, source.fieldLabels()))

  const fieldChanges = computed(() => (diff.value?.fields ?? []).map((name) => ({
    name,
    label: source.fieldLabels()[name] ?? humanizeFieldName(name),
    field: source.fieldDefs()[name],
  })))

  const propDiffs = computed(() => {
    const field = source.blocksField()
    const snapshot = source.snapshot()
    if (!field || !snapshot || !diff.value?.blockContentChanged) return {}
    const definitions = Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def.fields]))
    return blockPropDiffs(asBlocks(snapshot[field]), asBlocks(source.values()[field]), definitions)
  })

  const blockEntries = computed<BlockEntry[]>(() => (diff.value?.blockList ?? []).map((change) => {
    const def = blockDefinitionByType.value[change.type]
    const fields = change.props.map((name) => resolveLocalized(def?.fields[name]?.label, lang.value) ?? humanizeFieldName(name))
    const keys = BLOCK_CHANGE_KEYS[source.against()]
    const changes = change.kinds.map((kind) => t(keys[kind], { fields: fields.join(', ') })).join(', ')
    return {
      key: `${change.kinds[0]}:${change.id}`,
      id: change.id,
      type: change.type,
      fields: def?.fields ?? {},
      kinds: change.kinds,
      text: t('revisions.diffBlockLine', { block: resolveLocalized(def?.label, lang.value) ?? change.type, position: change.position, changes }),
      props: propDiffs.value[change.id] ?? [],
    }
  }))

  return { diff, changedFields, fieldChanges, blockEntries, blockDefinitionByType }
}
