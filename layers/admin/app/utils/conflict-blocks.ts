import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import type { BlockConflictEntry } from './block-merge'
import { conflictValueText } from './conflict-values'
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
}

function blockLabel(t: Translate, lang: string, defs: Record<string, SerializedBlock>, type: string, position: number): string {
  return t('editor.conflictBlockLabel', { block: resolveLocalized(defs[type]?.label, lang) ?? humanizeFieldName(type), position })
}

function versionText(t: Translate, lang: string, def: SerializedBlock | undefined, entry: BlockConflictEntry, node: BlockNode, alias: string | undefined): string {
  const parts = entry.props.map((name) => {
    const field = def?.fields[name]
    const label = resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)
    return `${label}: ${conflictValueText(t, lang, field, node.props?.[name])}`
  })
  if (entry.hiddenDiffers) parts.push(t(node.hidden === true ? 'editor.conflictBlockHidden' : 'editor.conflictBlockShown'))
  if (entry.aliasDiffers) parts.push(`${t('editor.conflictBlockAlias')}: ${alias ? alias : t('editor.conflictValueEmpty')}`)
  return parts.length ? parts.join('; ') : t('editor.conflictBlockSame')
}

/** The rows of the conflict dialog for blocks changed on both sides and for blocks kept against a deletion, in the order of the merged tree. */
export function blockConflictRows(
  t: Translate,
  lang: string,
  choices: BlockChoices,
  defs: Record<string, SerializedBlock>,
): { choose: BlockConflictRow[], kept: KeptBlockRow[] } {
  return {
    choose: choices.conflicts.map((entry) => ({
      id: entry.id,
      label: blockLabel(t, lang, defs, entry.type, entry.position),
      stored: versionText(t, lang, defs[entry.type], entry, entry.stored, entry.storedAlias),
      mine: versionText(t, lang, defs[entry.type], entry, entry.mine, entry.mineAlias),
    })),
    kept: choices.kept.map((entry) => ({
      id: entry.id,
      label: blockLabel(t, lang, defs, entry.type, entry.position),
      note: t(entry.editedBy === 'mine' ? 'editor.conflictBlockKeptMine' : 'editor.conflictBlockKeptStored'),
    })),
  }
}
