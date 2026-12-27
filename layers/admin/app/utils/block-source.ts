import { toRaw } from 'vue'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockRow } from './block-tree'
import { blockExcerpt, blockTypeLabel } from './block-tree'
import { withPropDefaults } from './edit-form'
import { asBlocks } from './revision-normalize'
import { sourceText } from './translation-source'
import type { Translate } from '../actions/types'

/** A block of the primary language that the translation has no block of the same id for. */
export interface SourceOnlyBlock {
  id: string
  /** The label of the block's type. */
  name: string
  /** The icon of the block's type. */
  icon: string
  /** The start of the block's text, or its alias, as the block tree shows it. */
  excerpt: string
  /** The text props of the block, whole. */
  text: string
}

function walk(blocks: readonly BlockNode[], visit: (block: BlockNode) => void): void {
  for (const block of blocks) {
    visit(block)
    for (const children of Object.values(block.slots ?? {})) walk(asBlocks(children), visit)
  }
}

/** The block with this id anywhere in the tree, or `undefined`. */
export function findSourceBlock(blocks: unknown, id: string): BlockNode | undefined {
  let found: BlockNode | undefined
  walk(asBlocks(blocks), (block) => {
    if (found === undefined && block.id === id) found = block
  })
  return found
}

/** The blocks of `source` whose id no block of `own` carries, in the order of the source tree. */
export function sourceOnlyBlocks(
  t: Translate,
  lang: string,
  source: unknown,
  own: unknown,
  byName: Record<string, SerializedBlock>,
): SourceOnlyBlock[] {
  const ownIds = new Set<string>()
  walk(asBlocks(own), (block) => {
    if (block.id !== undefined) ownIds.add(block.id)
  })
  const out: SourceOnlyBlock[] = []
  walk(asBlocks(source), (block) => {
    if (block.id === undefined || ownIds.has(block.id)) return
    const def = byName[block.type]
    const row: BlockRow = {
      id: block.id,
      type: block.type,
      props: withPropDefaults(block.props ?? {}, def?.fields ?? {}),
    }
    const text = Object.entries(def?.fields ?? {})
      .map(([name, field]) => sourceText(t, lang, field, row.props[name]))
      .filter((part) => part !== '')
      .join('\n')
    out.push({
      id: block.id,
      name: blockTypeLabel(row, def, lang),
      icon: def?.icon ?? 'layout-grid',
      excerpt: blockExcerpt(row, def),
      text,
    })
  })
  return out
}

function idsOf(blocks: readonly BlockNode[]): Set<string> {
  const ids = new Set<string>()
  walk(blocks, (block) => {
    if (block.id !== undefined) ids.add(block.id)
  })
  return ids
}

function withoutKnown(block: BlockNode, known: ReadonlySet<string>): BlockNode {
  const copy: BlockNode = structuredClone(toRaw(block))
  if (copy.slots) {
    copy.slots = Object.fromEntries(
      Object.entries(copy.slots).map(([name, children]) => [
        name,
        asBlocks(children)
          .filter((child) => child.id === undefined || !known.has(child.id))
          .map((child) => withoutKnown(child, known)),
      ]),
    )
  }
  return copy
}

function mergeList(
  source: readonly BlockNode[],
  own: readonly BlockNode[],
  known: ReadonlySet<string>,
  added: { n: number; first?: string },
): BlockNode[] {
  const out = own.map((block) => structuredClone(toRaw(block)))
  const at = (id: string | undefined) => out.findIndex((block) => id !== undefined && block.id === id)
  let previous: string | undefined
  for (const block of source) {
    const index = at(block.id)
    if (index >= 0) {
      const target = out[index]
      if (target && block.slots) {
        const slots: Record<string, BlockNode[]> = { ...(target.slots ?? {}) }
        for (const [name, children] of Object.entries(block.slots))
          slots[name] = mergeList(asBlocks(children), asBlocks(slots[name]), known, added)
        target.slots = slots
      }
    } else if (block.id === undefined || !known.has(block.id)) {
      const copy = withoutKnown(block, known)
      out.splice(previous === undefined ? 0 : at(previous) + 1, 0, copy)
      walk([copy], () => {
        added.n += 1
      })
      added.first ??= copy.id
    } else {
      continue
    }
    previous = block.id
  }
  return out
}

/**
 * `own` with every block of `source` that `own` has no block of the same id for inserted next to the block that precedes
 * it in the source, at the start of its list when none does. Blocks `own` already has keep their place and content.
 */
export function insertMissingBlocks(
  source: unknown,
  own: unknown,
): { blocks: BlockNode[]; inserted: number; firstId: string | undefined } {
  const ownBlocks = asBlocks(own)
  const added: { n: number; first?: string } = { n: 0 }
  const blocks = mergeList(asBlocks(source), ownBlocks, idsOf(ownBlocks), added)
  return { blocks, inserted: added.n, firstId: added.first }
}
