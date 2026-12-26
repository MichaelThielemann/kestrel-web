import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import type { BlockConflictEntry, BlockPlace, KeptBlockEntry, KeptReason } from './block-merge'
import { slotLabel } from './slot-label'
import { blockDisplayName, blockExcerpt } from './block-tree'
import { conflictValueText } from './conflict-values'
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

function displayName(defs: Record<string, SerializedBlock>, lang: string, node: BlockNode, alias: string | undefined): string {
  const row = { id: node.id ?? '', type: node.type, props: node.props ?? {}, ...(alias === undefined ? {} : { alias }) }
  return blockDisplayName(row, defs[node.type], lang)
}

/** A block as the editor names it, by its display name and its place; `storedType` for a block whose type differs in the stored version. */
export function blockLabel(t: Translate, lang: string, defs: Record<string, SerializedBlock>, node: BlockNode, alias: string | undefined, place: BlockPlace, storedType?: string): string {
  const block = storedType === undefined ? displayName(defs, lang, node, alias) : typesName(t, lang, defs, node, alias, storedType)
  if (!place.parent) return t('editor.conflictBlockLabel', { block, position: place.position })
  const { node: parentNode, alias: parentAlias, slot } = place.parent
  const named = slotLabel(defs[parentNode.type], slot, lang)
  const parent = `${displayName(defs, lang, parentNode, parentAlias)}${named ? `, ${named}` : ''}`
  return t('editor.conflictBlockLabelNested', { block, position: place.position, parent })
}

function typeLabel(defs: Record<string, SerializedBlock>, lang: string, type: string): string {
  return resolveLocalized(defs[type]?.label, lang) ?? humanizeFieldName(type)
}

function typesName(t: Translate, lang: string, defs: Record<string, SerializedBlock>, node: BlockNode, alias: string | undefined, storedType: string): string {
  const types = t('editor.conflictBlockTypes', { stored: typeLabel(defs, lang, storedType), mine: typeLabel(defs, lang, node.type) })
  const excerpt = blockExcerpt({ id: node.id ?? '', type: node.type, props: node.props ?? {}, ...(alias === undefined ? {} : { alias }) }, defs[node.type])
  return excerpt ? `${types} – ${excerpt}` : types
}

function keptRow(translate: Translate, lang: string, defs: Record<string, SerializedBlock>, entry: KeptBlockEntry, hasRevisions: boolean, loading: boolean): KeptBlockRow {
  const t: Translate = (key, params) => translate(loading && key in LOAD_WORDS ? LOAD_WORDS[key] ?? key : key, params)
  const label = blockLabel(t, lang, defs, entry.node, entry.alias, entry)
  const note = t(KEPT_NOTES[entry.reason][entry.editedBy])
  if (!entry.removed.length) return { id: entry.id, label, note }
  const blocks = entry.removed
    .map((child) => t('editor.conflictBlockQuoted', { block: displayName(defs, lang, child.node, child.alias).replace(/(?<![.!?;:,])[.!?;:,]+$/, '') }))
    .join(', ')
  const removed = t(entry.editedBy === 'mine' ? 'editor.conflictBlockRemovedMine' : 'editor.conflictBlockRemovedStored', { blocks })
  if (!hasRevisions) return { id: entry.id, label, note: `${note} ${removed}`, loss: t('editor.conflictBlockRemovedNoHistory') }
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

function versionText(t: Translate, lang: string, defs: Record<string, SerializedBlock>, entry: BlockConflictEntry, node: BlockNode, alias: string | undefined): string {
  const def = defs[node.type]
  const props = withPropDefaults(node.props ?? {}, def?.fields ?? {})
  const parts = entry.typeDiffers ? [`${t('editor.conflictBlockType')}: ${typeLabel(defs, lang, node.type)}`] : []
  for (const name of entry.props) {
    const field = def?.fields[name]
    if (entry.typeDiffers && !field && props[name] === undefined) continue
    const label = resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)
    parts.push(`${label}: ${conflictValueText(t, lang, field, props[name])}`)
  }
  if (entry.hiddenDiffers) parts.push(`${t('editor.conflictBlockVisibility')}: ${t(node.hidden === true ? 'editor.conflictBlockHidden' : 'editor.conflictBlockShown')}`)
  if (entry.aliasDiffers) parts.push(`${t('editor.conflictBlockAlias')}: ${alias ? alias : t('editor.conflictValueEmpty')}`)
  return parts.length ? parts.join('; ') : t('editor.conflictBlockSame')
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
): { choose: BlockConflictRow[], kept: KeptBlockRow[] } {
  return {
    choose: choices.conflicts.map((entry) => ({
      id: entry.id,
      label: blockLabel(t, lang, defs, entry.mine, entry.mineAlias, entry, entry.typeDiffers ? entry.storedType : undefined),
      stored: versionText(t, lang, defs, entry, entry.stored, entry.storedAlias),
      mine: versionText(t, lang, defs, entry, entry.mine, entry.mineAlias),
    })),
    kept: choices.kept.map((entry) => keptRow(t, lang, defs, entry, hasRevisions, loading)),
  }
}
