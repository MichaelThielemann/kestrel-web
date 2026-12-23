import { renderFailureOf, type FailedBlock } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { BlockNode, DeliveryEntry } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { findInTree, type BlockRow } from './block-tree'
import { blockLabel } from './conflict-blocks'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'

/** Names a block a render left out, as the editor lists it. */
export type FailedBlockName = (block: FailedBlock) => string

const NAMED_BLOCKS = 3

const nodeOf = ({ id, type, props }: BlockRow): BlockNode => ({ id, type, props })

/**
 * The name of a failed block by its type's label and, while the form still holds the block, its place there. The place
 * the render counted is left out otherwise: it skips hidden blocks, so it may name another block of the form.
 */
export function failedBlockName(t: Translate, lang: string, rows: readonly BlockRow[], defs: Record<string, SerializedBlock>): FailedBlockName {
  const tree = [...rows]
  return (failed) => {
    const found = failed.id === undefined ? null : findInTree(tree, failed.id)
    if (found === null) return resolveLocalized(defs[failed.type]?.label, lang) ?? humanizeFieldName(failed.type)
    const parent = found.parentId === null ? null : findInTree(tree, found.parentId)
    return blockLabel(t, lang, defs, nodeOf(found.block), found.block.alias, {
      position: found.index + 1,
      order: 0,
      ...(parent === null || found.slotName === null ? {} : { parent: { node: nodeOf(parent.block), slot: found.slotName, ...(parent.block.alias === undefined ? {} : { alias: parent.block.alias }) } }),
    })
  }
}

/** What the editor says about a page refused for parts its render left out: each block with what to do, then whether an earlier version stays online. The stored cause stays out, since it is the server's English text. `undefined` for any other failure. */
export function renderFailureNote(t: Translate, entry: Pick<DeliveryEntry, 'error' | 'publishedAt'>, nameOf: FailedBlockName = failedBlockName(t, '', [], {})): string | undefined {
  const failure = renderFailureOf(entry.error)
  if (failure === undefined) return undefined
  const sentences = failure.blocks.slice(0, NAMED_BLOCKS).map((block) => t(block.kind === 'unknown' ? 'editorStatus.live.blockUnknown' : 'editorStatus.live.blockFailed', { block: nameOf(block) }))
  if (failure.outside) sentences.push(t('editorStatus.live.outsideFailed'))
  const others = failure.others + Math.max(0, failure.blocks.length - NAMED_BLOCKS)
  if (others > 0) sentences.push(others === 1 ? t('editorStatus.live.renderProblem') : t('editorStatus.live.renderProblems', { count: String(others) }))
  return [...sentences, t(entry.publishedAt ? 'editorStatus.live.keepsPrevious' : 'editorStatus.live.notOnlineYet')].join(' ')
}
