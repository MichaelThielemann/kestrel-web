import type { BlockNode } from '#kestrel-admin/types/api'
import { asBlocks, stable } from './revision-normalize'

/** One block of a tree with the place it sits in: its parent block and the parent's slot, or the top level. */
export interface FlatBlock {
  id: string
  type: string
  node: BlockNode
  parent: string | null
  /** The slot of `parent`; empty at the top level. */
  slot: string
  /** `parent` and `slot` as one key, equal for the blocks of one list. */
  container: string
  props: Record<string, unknown>
  hidden: boolean
}

/** The key of the list a block sits in: its parent block and the parent's slot, `null` and `''` at the top level. */
export function blockContainerKey(parent: string | null, slot: string): string {
  return JSON.stringify([parent, slot])
}

/** The key of the top-level list of a tree. */
export const ROOT_CONTAINER = blockContainerKey(null, '')

/**
 * The blocks of a tree in depth-first order. Returns `null` when a block has no id or an id occurs twice, because
 * the blocks then cannot be told apart.
 */
export function flattenBlockTree(blocks: unknown): FlatBlock[] | null {
  const flat: FlatBlock[] = []
  const seen = new Set<string>()
  let valid = true
  const walk = (list: readonly BlockNode[], parent: string | null, slot: string): void => {
    for (const node of list) {
      if (!node || typeof node !== 'object' || typeof node.id !== 'string' || node.id === '' || seen.has(node.id)) {
        valid = false
        return
      }
      seen.add(node.id)
      flat.push({
        id: node.id,
        type: node.type,
        node,
        parent,
        slot,
        container: blockContainerKey(parent, slot),
        props: node.props ?? {},
        hidden: node.hidden === true,
      })
      for (const [name, children] of Object.entries(node.slots ?? {})) walk(asBlocks(children), node.id, name)
      if (!valid) return
    }
  }
  walk(asBlocks(blocks), null, '')
  return valid ? flat : null
}

/** The names of the props whose values differ between two versions of a block, both given as `comparableProps`. */
export function changedBlockProps(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => stable(before[key]) !== stable(after[key]))
    .sort()
}
