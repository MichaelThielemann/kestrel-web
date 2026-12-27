import { boundaryCast } from '#kestrel/cast'
import type { BlockRow } from './block-tree'

type Values = Record<string, unknown>

const text = (value: unknown): string => JSON.stringify(value) ?? ''

function ownBlockText(blocks: unknown, id: string): string {
  if (!Array.isArray(blocks)) return ''
  for (const block of boundaryCast<BlockRow[]>(blocks, 'json')) {
    if (block.id === id) return text([block.type, block.alias, block.hidden, block.props])
    for (const children of Object.values(block.slots ?? {})) {
      const found = ownBlockText(children, id)
      if (found) return found
    }
  }
  return ''
}

/**
 * Whether two states of the form differ in what one editor panel shows: the block with the id `panel`, or the page's
 * own fields for an empty `panel`. A block that only changed its place does not differ.
 */
export function panelChanged(before: Values, after: Values, blocksField: string, panel: string): boolean {
  if (panel) return ownBlockText(before[blocksField], panel) !== ownBlockText(after[blocksField], panel)
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].some(
    (key) => key !== blocksField && text(before[key]) !== text(after[key]),
  )
}
