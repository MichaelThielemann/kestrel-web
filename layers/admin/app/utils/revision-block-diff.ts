import type { BlockNode } from '#kestrel-admin/types/api'
import { asBlocks, stable } from './revision-normalize'

export type BlockChangeKind = 'added' | 'removed' | 'moved' | 'changed'

export interface BlockListChange {
  id: string
  type: string
  kind: BlockChangeKind
  /** Names of the props that differ; set for `changed` only. */
  props: string[]
}

interface FlatBlock {
  id: string
  type: string
  container: string
  props: Record<string, unknown>
}

function flatten(blocks: readonly BlockNode[]): FlatBlock[] | null {
  const flat: FlatBlock[] = []
  const seen = new Set<string>()
  let valid = true
  const walk = (list: readonly BlockNode[], parentId: string | null, slot: string): void => {
    for (const node of list) {
      if (!node || typeof node !== 'object' || typeof node.id !== 'string' || node.id === '' || seen.has(node.id)) {
        valid = false
        return
      }
      seen.add(node.id)
      flat.push({ id: node.id, type: node.type, container: JSON.stringify([parentId, slot]), props: node.props ?? {} })
      for (const [name, children] of Object.entries(node.slots ?? {})) walk(asBlocks(children), node.id, name)
      if (!valid) return
    }
  }
  walk(blocks, null, '')
  return valid ? flat : null
}

function longestCommonSubsequence(a: readonly string[], b: readonly string[]): Set<string> {
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
    }
  }
  const kept = new Set<string>()
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      kept.add(a[i]!)
      i++
      j++
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++
    else j++
  }
  return kept
}

function changedProps(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => stable(before[key]) !== stable(after[key]))
    .sort()
}

/**
 * Compares two normalized block trees by block id. Returns `null` when a block has no id or an id occurs
 * twice, because the blocks then cannot be told apart.
 *
 * A block that sits in another container (parent block and slot) is `moved`; so is a block that left the
 * longest run of blocks keeping their relative order within one container. Inserting or removing a block
 * moves none of its siblings. The same id with another type counts as `removed` plus `added`.
 */
export function diffBlockTrees(before: readonly BlockNode[], after: readonly BlockNode[]): BlockListChange[] | null {
  const flatBefore = flatten(before)
  const flatAfter = flatten(after)
  if (!flatBefore || !flatAfter) return null

  const beforeById = new Map(flatBefore.map((block) => [block.id, block]))
  const afterById = new Map(flatAfter.map((block) => [block.id, block]))
  const common = (block: FlatBlock, other: Map<string, FlatBlock>): FlatBlock | undefined => {
    const match = other.get(block.id)
    return match && match.type === block.type ? match : undefined
  }

  const changes: BlockListChange[] = []
  for (const block of flatAfter) {
    if (!common(block, beforeById)) changes.push({ id: block.id, type: block.type, kind: 'added', props: [] })
  }
  for (const block of flatBefore) {
    if (!common(block, afterById)) changes.push({ id: block.id, type: block.type, kind: 'removed', props: [] })
  }

  const stayed = flatBefore.filter((block) => common(block, afterById)?.container === block.container)
  const containers = new Set(stayed.map((block) => block.container))
  const stayedIds = new Set(stayed.map((block) => block.id))
  const keptInOrder = new Set<string>()
  for (const container of containers) {
    const inContainer = (list: readonly FlatBlock[]): string[] =>
      list.filter((block) => block.container === container && stayedIds.has(block.id)).map((block) => block.id)
    for (const id of longestCommonSubsequence(inContainer(flatBefore), inContainer(flatAfter))) keptInOrder.add(id)
  }
  for (const block of flatBefore) {
    if (common(block, afterById) && !keptInOrder.has(block.id)) changes.push({ id: block.id, type: block.type, kind: 'moved', props: [] })
  }

  for (const block of flatBefore) {
    const match = common(block, afterById)
    if (!match) continue
    const props = changedProps(block.props, match.props)
    if (props.length) changes.push({ id: block.id, type: block.type, kind: 'changed', props })
  }
  return changes
}
