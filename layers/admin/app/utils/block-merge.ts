import type { BlockNode } from '#kestrel-admin/types/api'
import { asBlocks, dropEmpty, stable } from './revision-normalize'

/** Which version of a block a merge takes: the one stored meanwhile or the form's own. */
export type BlockSide = 'stored' | 'mine'

export type AliasMap = Record<string, string>

/** One version of a block tree with the block aliases of the locale being edited. */
export interface BlockVersion {
  blocks: unknown
  aliases?: AliasMap
}

/** A block both sides changed: the person editing chooses one of the two versions for the whole block. */
export interface BlockConflictEntry {
  id: string
  type: string
  /** 1-based place in the depth-first order of the merged tree. */
  position: number
  stored: BlockNode
  mine: BlockNode
  /** The props whose values differ between the two versions. */
  props: string[]
  hiddenDiffers: boolean
  aliasDiffers: boolean
  storedAlias?: string
  mineAlias?: string
}

/**
 * A block one side deleted and the other side kept: `edited` when that side changed the block or moved it to another
 * container, `container` when the block stays only because a block that stays sits in it.
 */
export interface KeptBlockEntry {
  id: string
  type: string
  position: number
  /** The side that kept the block; the other side deleted it. */
  editedBy: BlockSide
  reason: 'edited' | 'container'
  /** The kept version of the block and its alias in the edited locale. */
  node: BlockNode
  alias?: string
}

export interface MergedBlocks {
  blocks: BlockNode[]
  aliases: AliasMap
}

/**
 * The outcome of a three-way merge of block trees by block id.
 * `unmergeable`: a block lacks an id, an id occurs twice, or the order of the blocks cannot be told unambiguously.
 * `merged`: every change of either side is in `result`. `choose`: `conflicts` need a choice, `kept` are blocks
 * kept although one side deleted them; `resolve` builds the tree with the blocks listed in `mine` taken from the form.
 */
export type BlockMergePlan =
  | { kind: 'unmergeable' }
  | { kind: 'merged', result: MergedBlocks }
  | { kind: 'choose', conflicts: BlockConflictEntry[], kept: KeptBlockEntry[], resolve: (mine: ReadonlySet<string>) => MergedBlocks }

interface Flat {
  node: BlockNode
  parent: string | null
  container: string
  content: string
  alias: string | undefined
}

interface Tree {
  byId: Map<string, Flat>
  order: string[]
  lists: Map<string, string[]>
  slotsOf: Map<string, Set<string>>
}

const ROOT = JSON.stringify([null, ''])

function containerKey(parent: string | null, slot: string): string {
  return JSON.stringify([parent, slot])
}

function contentOf(node: BlockNode, alias: string | undefined): string {
  return stable(dropEmpty({ type: node.type, props: node.props ?? {}, hidden: node.hidden === true, alias }))
}

function flatten(value: unknown, aliases: AliasMap | undefined): Tree | null {
  const tree: Tree = { byId: new Map(), order: [], lists: new Map(), slotsOf: new Map() }
  let valid = true
  const walk = (list: readonly BlockNode[], parent: string | null, slot: string): void => {
    const container = containerKey(parent, slot)
    const ids = tree.lists.get(container) ?? []
    tree.lists.set(container, ids)
    if (parent !== null) tree.slotsOf.set(parent, (tree.slotsOf.get(parent) ?? new Set()).add(slot))
    for (const node of list) {
      if (!node || typeof node !== 'object' || typeof node.id !== 'string' || node.id === '' || tree.byId.has(node.id)) {
        valid = false
        return
      }
      const alias = aliases?.[node.id]
      tree.byId.set(node.id, { node, parent, container, content: contentOf(node, alias), alias })
      tree.order.push(node.id)
      ids.push(node.id)
      for (const [name, children] of Object.entries(node.slots ?? {})) walk(asBlocks(children), node.id, name)
      if (!valid) return
    }
  }
  walk(asBlocks(value), null, '')
  return valid ? tree : null
}

function structureOf(tree: Tree, shared: ReadonlySet<string>): string {
  const lists: Record<string, string[]> = {}
  for (const [container, ids] of tree.lists) {
    const kept = ids.filter((id) => shared.has(id))
    if (kept.length) lists[container] = kept
  }
  return stable(lists)
}

function changedProps(a: BlockNode, b: BlockNode): string[] {
  const left = a.props ?? {}
  const right = b.props ?? {}
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => stable(dropEmpty(left[key])) !== stable(dropEmpty(right[key])))
    .sort()
}

type Decision = { side: BlockSide } | { side: 'choose' }

/**
 * Merges the block trees of a record changed on two sides since `base`, block by block. A block changed on one side
 * takes that side's version; a block changed on both sides needs a choice; a block deleted on one side and edited on
 * the other stays. Blocks of a slot are blocks of their own: choosing a version of a block never touches its children.
 */
export function mergeBlockTrees(base: BlockVersion, mine: BlockVersion, stored: BlockVersion): BlockMergePlan {
  const b = flatten(base.blocks, base.aliases)
  const m = flatten(mine.blocks, mine.aliases)
  const s = flatten(stored.blocks, stored.aliases)
  if (!b || !m || !s) return { kind: 'unmergeable' }

  const decisions = new Map<string, Decision>()
  const kept = new Map<string, { side: BlockSide, reason: KeptBlockEntry['reason'] }>()
  const ids = [...new Set([...b.order, ...m.order, ...s.order])]
  for (const id of ids) {
    const inB = b.byId.get(id)
    const inM = m.byId.get(id)
    const inS = s.byId.get(id)
    if (!inB) {
      if (inM && inS) return { kind: 'unmergeable' }
      decisions.set(id, { side: inM ? 'mine' : 'stored' })
    } else if (inM && inS) {
      if (inM.content === inB.content) decisions.set(id, { side: 'stored' })
      else if (inS.content === inB.content || inS.content === inM.content) decisions.set(id, { side: 'mine' })
      else decisions.set(id, { side: 'choose' })
    } else if (inM && (inM.content !== inB.content || inM.container !== inB.container)) {
      decisions.set(id, { side: 'mine' })
      kept.set(id, { side: 'mine', reason: 'edited' })
    } else if (inS && (inS.content !== inB.content || inS.container !== inB.container)) {
      decisions.set(id, { side: 'stored' })
      kept.set(id, { side: 'stored', reason: 'edited' })
    }
  }

  const shared = new Set(ids.filter((id) => decisions.has(id) && b.byId.has(id) && m.byId.has(id) && s.byId.has(id)))
  const baseStructure = structureOf(b, shared)
  const mineStructure = structureOf(m, shared)
  const storedStructure = structureOf(s, shared)
  let primary: Tree
  let other: Tree
  if (mineStructure === baseStructure || mineStructure === storedStructure) [primary, other] = [s, m]
  else if (storedStructure === baseStructure) [primary, other] = [m, s]
  else return { kind: 'unmergeable' }

  const placedIn = (id: string): Flat | undefined => primary.byId.get(id) ?? other.byId.get(id)
  for (let changed = true; changed;) {
    changed = false
    for (const id of [...decisions.keys()]) {
      const parent = placedIn(id)?.parent ?? null
      if (parent === null || decisions.has(parent)) continue
      const side: BlockSide = m.byId.has(parent) ? 'mine' : 'stored'
      decisions.set(parent, { side })
      kept.set(parent, { side, reason: 'container' })
      changed = true
    }
  }

  const lists = new Map<string, string[]>()
  for (const [container, list] of primary.lists) lists.set(container, list.filter((id) => decisions.has(id)))
  const fromOther = new Set<string>()
  for (const id of other.order) {
    if (!decisions.has(id) || primary.byId.has(id)) continue
    const flat = other.byId.get(id)
    if (!flat) continue
    const list = lists.get(flat.container) ?? []
    lists.set(flat.container, list)
    const siblings = other.lists.get(flat.container) ?? []
    const anchor = siblings.slice(0, siblings.indexOf(id)).reverse().find((sibling) => list.includes(sibling))
    const at = anchor === undefined ? 0 : list.indexOf(anchor) + 1
    const next = list[at]
    const anchoredOnOwn = anchor !== undefined && fromOther.has(anchor)
    if (!anchoredOnOwn && next !== undefined && !other.byId.has(next)) return { kind: 'unmergeable' }
    list.splice(at, 0, id)
    fromOther.add(id)
  }

  const versionOf = (id: string, choice: ReadonlySet<string>): Flat | undefined => {
    const decision = decisions.get(id)
    const side = decision?.side === 'choose' ? (choice.has(id) ? 'mine' : 'stored') : decision?.side
    return side === 'mine' ? m.byId.get(id) : s.byId.get(id)
  }

  const build = (choice: ReadonlySet<string>): MergedBlocks => {
    const aliases: AliasMap = {}
    const nodes = (container: string): BlockNode[] => (lists.get(container) ?? []).flatMap((id) => {
      const flat = versionOf(id, choice)
      if (!flat) return []
      if (flat.alias !== undefined) aliases[id] = flat.alias
      const { slots, ...rest } = flat.node
      const names = new Set([...Object.keys(slots ?? {}), ...(primary.slotsOf.get(id) ?? []), ...(other.slotsOf.get(id) ?? [])])
      if (names.size === 0 && slots === undefined) return [{ ...rest }]
      return [{ ...rest, slots: Object.fromEntries([...names].map((name) => [name, nodes(containerKey(id, name))])) }]
    })
    return { blocks: nodes(ROOT), aliases }
  }

  const merged = build(new Set())
  const positions = new Map<string, number>()
  const count = (list: readonly BlockNode[]): void => {
    for (const node of list) {
      if (typeof node.id === 'string') positions.set(node.id, positions.size + 1)
      for (const children of Object.values(node.slots ?? {})) count(children)
    }
  }
  count(merged.blocks)

  const conflicts: BlockConflictEntry[] = []
  for (const [id, decision] of decisions) {
    const mineFlat = m.byId.get(id)
    const storedFlat = s.byId.get(id)
    if (decision.side !== 'choose' || !mineFlat || !storedFlat) continue
    conflicts.push({
      id,
      type: mineFlat.node.type,
      position: positions.get(id) ?? 0,
      stored: storedFlat.node,
      mine: mineFlat.node,
      props: changedProps(storedFlat.node, mineFlat.node),
      hiddenDiffers: (storedFlat.node.hidden === true) !== (mineFlat.node.hidden === true),
      aliasDiffers: storedFlat.alias !== mineFlat.alias,
      ...(storedFlat.alias === undefined ? {} : { storedAlias: storedFlat.alias }),
      ...(mineFlat.alias === undefined ? {} : { mineAlias: mineFlat.alias }),
    })
  }
  const keptEntries: KeptBlockEntry[] = [...kept].flatMap(([id, { side, reason }]) => {
    const flat = (side === 'mine' ? m : s).byId.get(id)
    if (!flat) return []
    return [{ id, type: flat.node.type, position: positions.get(id) ?? 0, editedBy: side, reason, node: flat.node, ...(flat.alias === undefined ? {} : { alias: flat.alias }) }]
  })

  if (conflicts.length === 0 && keptEntries.length === 0) return { kind: 'merged', result: merged }
  const byPosition = (x: { position: number }, y: { position: number }): number => x.position - y.position
  return { kind: 'choose', conflicts: conflicts.sort(byPosition), kept: keptEntries.sort(byPosition), resolve: build }
}
