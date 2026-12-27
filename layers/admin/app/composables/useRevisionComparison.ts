import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import type { BlockChangeKind } from '../utils/revision-block-diff'
import { diffRevision } from '../utils/revision-diff'
import { asBlocks } from '../utils/revision-normalize'
import { fieldNames } from '../utils/revision-restore'
import { blockPropDiffs, type FieldChange, type WholeValueDiff } from '../utils/revision-value-diff'
import fieldTypes from '#kestrel/field-types'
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

const DIALOG_BLOCK_KEYS: Record<BlockChangeKind, string> = {
  added: 'revisions.differencesBlockAdded',
  removed: 'revisions.differencesBlockRemoved',
  moved: 'revisions.diffBlockMoved',
  changed: 'revisions.diffBlockChanged',
  hidden: 'revisions.differencesBlockHidden',
  shown: 'revisions.differencesBlockShown',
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
  /** The language of the version. */
  locale: () => string | undefined
}

export interface BlockEntry {
  key: string
  id: string
  type: string
  /** The definitions of the block's props, for naming and comparing them. */
  fields: Record<string, SerializedField>
  kinds: BlockChangeKind[]
  /** The line for the details pane, worded against the editor or the other version. */
  text: string
  /** The line for the differences dialog, worded as before and after. */
  dialogText: string
  props: FieldChange[]
}

/** One block whose alias differs, as the details pane and the differences dialog show it. */
export interface AliasEntry {
  key: string
  /** The name of the block, with its language where that is another one, or the language alone where the version does not hold the block. */
  block: string
  /** The line for the details pane. */
  text: string
  value: WholeValueDiff
}

export function useRevisionComparison(source: ComparisonSource) {
  const { t, lang } = useT()
  const { blocks: blockDefinitions } = useBlocks()
  const blockDefinitionByType = computed(() => Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def])))

  const diff = computed(() => {
    const snapshot = source.snapshot()
    if (!snapshot) return null
    const unset = source.against() === 'editor' ? source.emptyValues() : undefined
    return diffRevision(
      snapshot,
      source.values(),
      source.fieldKeys(),
      source.blocksField(),
      { fields: source.fieldDefs(), blocks: blockDefinitions.value, fieldTypes },
      unset,
      source.locale(),
    )
  })

  const changedFields = computed(() => fieldNames(diff.value?.fields, source.fieldLabels()))

  const absentFields = computed(() => ({
    here: fieldNames(diff.value?.notInVersion, source.fieldLabels()).join(', '),
    other: fieldNames(diff.value?.notInCurrent, source.fieldLabels()).join(', '),
  }))
  const equalButAbsent = computed(
    () => diff.value?.equal === true && (absentFields.value.here !== '' || absentFields.value.other !== ''),
  )

  const fieldChanges = computed(() =>
    (diff.value?.fields ?? []).map((name) => ({
      name,
      label: source.fieldLabels()[name] ?? humanizeFieldName(name),
      field: source.fieldDefs()[name],
    })),
  )

  const propDiffs = computed(() => {
    const field = source.blocksField()
    const snapshot = source.snapshot()
    if (!field || !snapshot || !diff.value?.blockContentChanged) return {}
    const definitions = Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def.fields]))
    return blockPropDiffs(asBlocks(snapshot[field]), asBlocks(source.values()[field]), definitions)
  })

  const blockEntries = computed<BlockEntry[]>(() =>
    (diff.value?.blockList ?? []).map((change) => {
      const def = blockDefinitionByType.value[change.type]
      const fields = change.props.map(
        (name) => resolveLocalized(def?.fields[name]?.label, lang.value) ?? humanizeFieldName(name),
      )
      const keys = BLOCK_CHANGE_KEYS[source.against()]
      const describe = (table: Record<BlockChangeKind, string>): string => {
        const changes = change.kinds.map((kind) => t(table[kind], { fields: fields.join(', ') })).join(', ')
        return t('revisions.diffBlockLine', {
          block: resolveLocalized(def?.label, lang.value) ?? change.type,
          position: change.position,
          changes,
        })
      }
      return {
        key: `${change.kinds[0]}:${change.id}`,
        id: change.id,
        type: change.type,
        fields: def?.fields ?? {},
        kinds: change.kinds,
        text: describe(keys),
        dialogText: describe(DIALOG_BLOCK_KEYS),
        props: propDiffs.value[change.id] ?? [],
      }
    }),
  )

  const aliasEntries = computed<AliasEntry[]>(() =>
    (diff.value?.aliases ?? []).map((change) => {
      const language = change.locale.toUpperCase()
      const block =
        change.block === null
          ? t('revisions.diffBlockInLocale', { locale: language })
          : t(change.locale === source.locale() ? 'revisions.diffBlockName' : 'revisions.diffBlockNameInLocale', {
              locale: language,
              block:
                resolveLocalized(blockDefinitionByType.value[change.block.type]?.label, lang.value) ??
                humanizeFieldName(change.block.type),
              position: change.block.position,
            })
      const quoted = (alias: string): string =>
        alias === '' ? t('editor.conflictValueEmpty') : t('blocks.aliasQuote', { alias })
      return {
        key: `${change.locale}:${change.id}`,
        block,
        text: t('revisions.diffAliasLine', { block, before: quoted(change.before), after: quoted(change.after) }),
        value: { kind: 'value', before: change.before, after: change.after },
      }
    }),
  )

  return {
    diff,
    changedFields,
    absentFields,
    equalButAbsent,
    fieldChanges,
    blockEntries,
    aliasEntries,
    blockDefinitionByType,
  }
}
