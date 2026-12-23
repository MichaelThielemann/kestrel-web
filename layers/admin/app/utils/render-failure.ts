import { renderFailureOf, type FailedBlock, type RenderFailure } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { blockDisplayName, findInTree, type BlockRow } from './block-tree'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'

/** A failed block as the editor lists it; `id` only while the form holds the block, so the editor can lead there. */
export interface NamedBlock {
  name: string
  id?: string
}

/** Names a block a render left out. */
export type FailedBlockName = (block: FailedBlock) => NamedBlock

/** Why a part of a page failed and, where one is known, what repairs it. */
export interface FailureText {
  cause: string
  fix?: string
}

/** One part a render failed on; `fix` only where the parts of a failure do not share one. */
export interface RenderFailureRow extends Partial<NamedBlock>, FailureText {
  key: string
}

/** What the editor says about a page refused for parts its render left out; `fix` when one holds for every part. */
export interface RenderFailureView {
  rows: RenderFailureRow[]
  fix?: string
}

type FailedEntry = Pick<DeliveryEntry, 'error' | 'staleError' | 'stale' | 'staleFailed'>

/** The name of a failed block by its type's label and, while the form still holds the block, its place there. */
export function failedBlockName(t: Translate, lang: string, rows: readonly BlockRow[], defs: Record<string, SerializedBlock>): FailedBlockName {
  const tree = [...rows]
  const quoted = (block: string): string => t('editor.conflictBlockQuoted', { block })
  const nameOf = (row: BlockRow): string => quoted(blockDisplayName(row, defs[row.type], lang))
  return (failed) => {
    const found = failed.id === undefined ? null : findInTree(tree, failed.id)
    if (found === null) return { name: quoted(resolveLocalized(defs[failed.type]?.label, lang) ?? humanizeFieldName(failed.type)) }
    const { id } = found.block
    const place = { block: nameOf(found.block), position: found.index + 1 }
    const parent = found.parentId === null ? null : findInTree(tree, found.parentId)
    if (parent === null) return { id, name: t('editor.conflictBlockLabel', place) }
    const slot = found.slotName === null ? undefined : slotLabel(defs[parent.block.type], found.slotName, lang)
    return { id, name: t('editor.conflictBlockLabelNested', { ...place, parent: `${nameOf(parent.block)}${slot ? `, ${slot}` : ''}` }) }
  }
}

const REQUEST_NAMES: Readonly<Record<string, string>> = {
  media: 'editorStatus.failure.media',
  'site settings': 'editorStatus.failure.settings',
}

const failureOf = (entry: FailedEntry): RenderFailure | undefined => renderFailureOf(entry.staleError ?? entry.error)

function sourceText(t: Translate, entry: FailedEntry, fix: string): FailureText {
  const cause = t('editorStatus.failure.source')
  return entry.stale && !entry.staleFailed ? { cause } : { cause, fix: t(fix) }
}

function blockText(t: Translate, entry: FailedEntry, kind: FailedBlock['kind'], canRender: boolean): FailureText {
  if (kind === 'source') return sourceText(t, entry, canRender ? 'editorStatus.failure.fixBlockSource' : 'editorStatus.failure.fixHide')
  if (kind === 'unknown') return { cause: t('editorStatus.failure.unknown'), fix: t('editorStatus.failure.fixHide') }
  return { cause: t('editorStatus.failure.block'), fix: t('editorStatus.failure.fixBlock') }
}

/** The parts a page was refused for, each with its cause and what repairs it; `canRender` for a person who may start the render again. The stored message stays out, since it is the server's English text. `undefined` for any other failure. */
export function renderFailureView(t: Translate, entry: FailedEntry, canRender: boolean, nameOf: FailedBlockName = failedBlockName(t, '', [], {})): RenderFailureView | undefined {
  const failure = failureOf(entry)
  if (failure === undefined) return undefined
  const source = sourceText(t, entry, canRender ? 'editorStatus.failure.fixSource' : 'editorStatus.delivery.askAdmin')
  const rows: RenderFailureRow[] = failure.blocks.map((block, index) => ({ key: `block-${index}`, ...nameOf(block), ...blockText(t, entry, block.kind, canRender) }))
  if (failure.outside === 'layout') rows.push({ key: 'layout', cause: t('editorStatus.failure.layout'), fix: t('editorStatus.failure.fixLayout') })
  if (failure.outside === 'source') rows.push({ key: 'page', name: t('editorStatus.failure.page'), ...source })
  for (const subject of failure.requests) rows.push({ key: subject, name: t(REQUEST_NAMES[subject] ?? 'editorStatus.failure.page'), ...source })
  if (failure.others > 0) {
    const key = `editorStatus.failure.${rows.length > 0 ? 'more' : 'parts'}${failure.others === 1 ? 'One' : ''}`
    rows.push({ key: 'others', cause: t(key, { count: String(failure.others) }) })
  }
  const [fix, ...otherFixes] = new Set(rows.map((row) => row.fix))
  if (otherFixes.length > 0) return { rows }
  return { rows: rows.map(({ fix: _fix, ...row }) => row), ...(fix === undefined ? {} : { fix }) }
}

/** What the editor says at each block the last render of the page failed on, by the block's id. */
export function failedBlockTexts(t: Translate, entry: FailedEntry | null): Map<string, FailureText> {
  const texts = new Map<string, FailureText>()
  if (entry === null) return texts
  for (const { id, kind } of failureOf(entry)?.blocks ?? []) if (id !== undefined) texts.set(id, blockText(t, entry, kind, false))
  return texts
}
