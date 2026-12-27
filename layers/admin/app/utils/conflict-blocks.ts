import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import type { BlockConflictEntry, BlockPlace, KeptBlockEntry, KeptReason } from './block-merge'
import { slotLabel } from './slot-label'
import { blockDisplayName, blockExcerpt } from './block-tree'
import { conflictValuePair, conflictValueText, type ValueContext } from './conflict-values'
import { withPropDefaults } from './edit-form'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import type { BlockChoices } from './save-conflict'

/** A block changed on both sides as the conflict dialog lists it: its label and a reading of what each version holds where they differ. */
export interface BlockConflictRow {
  id: string
  label: string
  stored: string
  mine: string
  /** Names the props whose two versions read alike and counts the differing entries of list props; null where there are none. */
  difference: string | null
}

/** A block kept although one side deleted it, as the conflict dialog marks it. */
export interface KeptBlockRow {
  id: string
  label: string
  note: string
  /** Set when the blocks a kept container loses cannot be restored, because the record keeps no version history. */
  loss?: string
}

/** The i18n key of the note on a kept block in the block structure and the block fields, by the reason it stays. */
export const KEPT_HINTS: Record<KeptReason, string> = {
  edited: 'editor.conflictBlockKeptHintEdited',
  container: 'editor.conflictBlockKeptHintContainer',
}

const KEPT_NOTES: Record<KeptBlockEntry['reason'], Record<KeptBlockEntry['editedBy'], string>> = {
  edited: { mine: 'editor.conflictBlockKeptMine', stored: 'editor.conflictBlockKeptStored' },
  container: { mine: 'editor.conflictBlockKeptContainerMine', stored: 'editor.conflictBlockKeptContainerStored' },
}

function displayName(
  defs: Record<string, SerializedBlock>,
  lang: string,
  node: BlockNode,
  alias: string | undefined,
): string {
  const row = { id: node.id ?? '', type: node.type, props: node.props ?? {}, ...(alias === undefined ? {} : { alias }) }
  return blockDisplayName(row, defs[node.type], lang)
}

/** A block as the editor names it, by its display name and its place; `storedType` for a block whose type differs in the stored version. */
export function blockLabel(
  t: Translate,
  lang: string,
  defs: Record<string, SerializedBlock>,
  node: BlockNode,
  alias: string | undefined,
  place: BlockPlace,
  storedType?: string,
): string {
  const block =
    storedType === undefined ? displayName(defs, lang, node, alias) : typesName(t, lang, defs, node, alias, storedType)
  if (!place.parent) return t('editor.conflictBlockLabel', { block, position: place.position })
  const { node: parentNode, alias: parentAlias, slot } = place.parent
  const named = slotLabel(defs[parentNode.type], slot, lang)
  const parent = `${displayName(defs, lang, parentNode, parentAlias)}${named ? `, ${named}` : ''}`
  return t('editor.conflictBlockLabelNested', { block, position: place.position, parent })
}

function typeLabel(defs: Record<string, SerializedBlock>, lang: string, type: string): string {
  return resolveLocalized(defs[type]?.label, lang) ?? humanizeFieldName(type)
}

function typesName(
  t: Translate,
  lang: string,
  defs: Record<string, SerializedBlock>,
  node: BlockNode,
  alias: string | undefined,
  storedType: string,
): string {
  const types = t('editor.conflictBlockTypes', {
    stored: typeLabel(defs, lang, storedType),
    mine: typeLabel(defs, lang, node.type),
  })
  const excerpt = blockExcerpt(
    { id: node.id ?? '', type: node.type, props: node.props ?? {}, ...(alias === undefined ? {} : { alias }) },
    defs[node.type],
  )
  return excerpt ? `${types} – ${excerpt}` : types
}

function keptRow(
  translate: Translate,
  lang: string,
  defs: Record<string, SerializedBlock>,
  entry: KeptBlockEntry,
  hasRevisions: boolean,
  loading: boolean,
): KeptBlockRow {
  const t: Translate = (key, params) => translate(loading && key in LOAD_WORDS ? (LOAD_WORDS[key] ?? key) : key, params)
  const label = blockLabel(t, lang, defs, entry.node, entry.alias, entry)
  const note = t(KEPT_NOTES[entry.reason][entry.editedBy])
  if (!entry.removed.length) return { id: entry.id, label, note }
  const blocks = entry.removed
    .map((child) =>
      t('editor.conflictBlockQuoted', {
        block: displayName(defs, lang, child.node, child.alias).replace(/(?<![.!?;:,])[.!?;:,]+$/, ''),
      }),
    )
    .join(', ')
  const removed = t(
    entry.editedBy === 'mine' ? 'editor.conflictBlockRemovedMine' : 'editor.conflictBlockRemovedStored',
    { blocks },
  )
  if (!hasRevisions)
    return { id: entry.id, label, note: `${note} ${removed}`, loss: t('editor.conflictBlockRemovedNoHistory') }
  return { id: entry.id, label, note: `${note} ${removed} ${t('editor.conflictBlockRemovedHistory')}` }
}

const LOAD_WORDS: Readonly<Record<string, string>> = {
  'editor.conflictBlockKeptMine': 'workingCopy.loadKeptCopy',
  'editor.conflictBlockKeptStored': 'workingCopy.loadKeptDraft',
  'editor.conflictBlockKeptContainerMine': 'workingCopy.loadKeptContainerCopy',
  'editor.conflictBlockKeptContainerStored': 'workingCopy.loadKeptContainerDraft',
  'editor.conflictBlockRemovedMine': 'workingCopy.loadRemovedCopy',
  'editor.conflictBlockRemovedStored': 'workingCopy.loadRemovedDraft',
}

function versionTexts(
  t: Translate,
  lang: string,
  defs: Record<string, SerializedBlock>,
  entry: BlockConflictEntry,
  lookUp: ValueContext['lookUp'],
): { stored: string; mine: string; difference: string | null } {
  const version = (node: BlockNode, alias: string | undefined) => {
    const def = defs[node.type]
    const props = withPropDefaults(node.props ?? {}, def?.fields ?? {})
    return {
      node,
      alias,
      def,
      props,
      lines: entry.typeDiffers ? [`${t('editor.conflictBlockType')}: ${typeLabel(defs, lang, node.type)}`] : [],
    }
  }
  const stored = version(entry.stored, entry.storedAlias)
  const mine = version(entry.mine, entry.mineAlias)
  const unshown: string[] = []
  const labelOf = (side: typeof stored, name: string): string =>
    resolveLocalized(side.def?.fields[name]?.label, lang) ?? humanizeFieldName(name)
  const hasField = (name: string): boolean =>
    entry.typeDiffers || mine.def === undefined || Object.hasOwn(mine.def.fields, name)
  for (const name of entry.props.filter(hasField)) {
    if (entry.typeDiffers) {
      for (const side of [stored, mine]) {
        const field = side.def?.fields[name]
        if (field || side.props[name] !== undefined)
          side.lines.push(`${labelOf(side, name)}: ${conflictValueText(t, lang, field, side.props[name], { lookUp })}`)
      }
      continue
    }
    const pair = conflictValuePair(t, lang, mine.def?.fields[name], stored.props[name], mine.props[name], { lookUp })
    const label = labelOf(mine, name)
    if (pair.items.length) {
      if (pair.difference) unshown.push(`${label}: ${pair.difference}`)
      for (const item of pair.items) {
        stored.lines.push(`${label}, ${item.label}: ${item.stored}`)
        mine.lines.push(`${label}, ${item.label}: ${item.mine}`)
      }
      continue
    }
    stored.lines.push(`${label}: ${pair.stored}`)
    mine.lines.push(`${label}: ${pair.mine}`)
    if (pair.stored === pair.mine) unshown.push(label)
  }
  const text = (side: typeof stored): string => {
    const lines = [...side.lines]
    if (entry.hiddenDiffers)
      lines.push(
        `${t('editor.conflictBlockVisibility')}: ${t(side.node.hidden === true ? 'editor.conflictBlockHidden' : 'editor.conflictBlockShown')}`,
      )
    if (entry.aliasDiffers)
      lines.push(`${t('editor.conflictBlockAlias')}: ${side.alias ? side.alias : t('editor.conflictValueEmpty')}`)
    return lines.length ? lines.join('\n') : t('editor.conflictBlockSame')
  }
  return { stored: text(stored), mine: text(mine), difference: unshown.join('; ') || null }
}

/**
 * The rows of the conflict dialog for blocks changed on both sides and for blocks kept against a deletion, in the order
 * of the merged tree. `hasRevisions` says whether the record keeps a version history that still holds the blocks a kept
 * container loses.
 */
export function blockConflictRows(
  t: Translate,
  lang: string,
  choices: BlockChoices,
  defs: Record<string, SerializedBlock>,
  hasRevisions: boolean,
  loading = false,
  lookUp?: ValueContext['lookUp'],
): { choose: BlockConflictRow[]; kept: KeptBlockRow[] } {
  return {
    choose: choices.conflicts.map((entry) => ({
      id: entry.id,
      label: blockLabel(
        t,
        lang,
        defs,
        entry.mine,
        entry.mineAlias,
        entry,
        entry.typeDiffers ? entry.storedType : undefined,
      ),
      ...versionTexts(t, lang, defs, entry, lookUp),
    })),
    kept: choices.kept.map((entry) => keptRow(t, lang, defs, entry, hasRevisions, loading)),
  }
}
