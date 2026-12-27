import type { BlockNode } from '#kestrel-admin/types/api'
import { withPropDefaults } from './edit-form'
import { comparableProps, dropEmpty, stable, type BlockFieldsByType } from './revision-normalize'
import { blockContainerKey, changedBlockProps, flattenBlockTree, ROOT_CONTAINER } from './block-flatten'

/** Which version of a block a merge takes: the one stored meanwhile or the form's own. */
export type BlockSide = 'stored' | 'mine'

export type AliasMap = Record<string, string>

/** Why a block stays although one version deleted it: it was changed or moved, or it holds a block that was. */
export type KeptReason = 'edited' | 'container'

/** One version of a block tree with the block aliases of the locale being edited. */
export interface BlockVersion {
  blocks: unknown
  aliases?: AliasMap
}

/** Where a block sits in the merged tree: its place among its siblings and, for a block in a slot, its parent. */
export interface BlockPlace {
  /** 1-based place among the blocks of the same list. */
  position: number
  /** 0-based place in the depth-first order of the merged tree. */
  order: number
  /** The parent block's version in the merged tree, its alias and the slot; absent at the top level. */
  parent?: { node: BlockNode; alias?: string; slot: string }
}

/** A block both sides changed: the person editing chooses one of the two versions for the whole block. */
export interface BlockConflictEntry extends BlockPlace {
  id: string
  /** The block type in the form's version. */
  type: string
  /** The block type in the stored version; differs from `type` when `typeDiffers`. */
  storedType: string
  typeDiffers: boolean
  stored: BlockNode
  mine: BlockNode
  /** The props whose values differ between the two versions, a prop that is not stored counting with its default. */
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
export interface KeptBlockEntry extends BlockPlace {
  id: string
  type: string
  /** The side that kept the block; the other side deleted it. */
  editedBy: BlockSide
  reason: KeptReason
  /** The kept version of the block and its alias in the edited locale. */
  node: BlockNode
  alias?: string
  /** For a kept container: the blocks it held in the kept version that the merged tree leaves out, with their aliases. */
  removed: { node: BlockNode; alias?: string }[]
}

export interface MergedBlocks {
  blocks: BlockNode[]
  aliases: AliasMap
}

/**
 * The outcome of a three-way merge of block trees by block id.
 * `unmergeable`: a block lacks an id, an id occurs twice, the order of the blocks cannot be told unambiguously, or a
 * block holding slots has another type in one version, so its slots cannot be matched.
 * `merged`: every change of either side is in `result`. `choose`: `conflicts` need a choice, `kept` are blocks
 * kept although one side deleted them; `resolve` builds the tree with the blocks listed in `mine` taken from the form.
 */
export type BlockMergePlan =
  | { kind: 'unmergeable' }
  | { kind: 'merged'; result: MergedBlocks }
  | {
      kind: 'choose'
      conflicts: BlockConflictEntry[]
      kept: KeptBlockEntry[]
      resolve: (mine: ReadonlySet<string>) => MergedBlocks
    }

interface Flat {
  node: BlockNode
  parent: string | null
  slot: string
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

function contentOf(node: BlockNode, alias: string | undefined, fields: BlockFieldsByType): string {
  return stable([
    dropEmpty({ type: node.type, hidden: node.hidden === true, alias }),
    comparableProps(node.props ?? {}, fields[node.type]),
  ])
}

function shownProps(node: BlockNode, fields: BlockFieldsByType): Record<string, unknown> {
  return comparableProps(withPropDefaults(node.props ?? {}, fields[node.type] ?? {}), fields[node.type])
}

function showsSame(a: Flat, b: Flat, fields: BlockFieldsByType): boolean {
  const shown = (flat: Flat): string =>
    contentOf({ ...flat.node, props: shownProps(flat.node, fields) }, flat.alias, fields)
  return shown(a) === shown(b)
}

function treeOf(value: unknown, aliases: AliasMap | undefined, fields: BlockFieldsByType): Tree | null {
  const flat = flattenBlockTree(value)
  if (!flat) return null
  const tree: Tree = { byId: new Map(), order: [], lists: new Map(), slotsOf: new Map() }
  for (const block of flat) {
    const alias = aliases?.[block.id]
    tree.byId.set(block.id, {
      node: block.node,
      parent: block.parent,
      slot: block.slot,
      container: block.container,
      content: contentOf(block.node, alias, fields),
      alias,
    })
    tree.order.push(block.id)
    tree.lists.set(block.container, [...(tree.lists.get(block.container) ?? []), block.id])
    tree.slotsOf.set(block.id, new Set(Object.keys(block.node.slots ?? {})))
  }
  return tree
}

function holdsSlots(flat: Flat | undefined): boolean {
  return Object.keys(flat?.node.slots ?? {}).length > 0
}

function structureOf(tree: Tree, shared: ReadonlySet<string>): string {
  const lists: Record<string, string[]> = {}
  for (const [container, ids] of tree.lists) {
    const kept = ids.filter((id) => shared.has(id))
    if (kept.length) lists[container] = kept
  }
  return stable(lists)
}

type Decision = { side: BlockSide } | { side: 'choose' }

/**
 * Merges the block trees of a record changed on two sides since `base`, block by block. A block changed on one side
 * takes that side's version; a block changed on both sides needs a choice; a block deleted on one side and edited on
 * the other stays. Blocks of a slot are blocks of their own: choosing a version of a block never touches its children.
 * `fields` holds the defaults of the props: emptying a prop that has one is a change even while the prop is not stored.
 * Two versions that show the same need no choice, although one stores the default and the other does not store the prop.
 */
export function mergeBlockTrees(
  base: BlockVersion,
  mine: BlockVersion,
  stored: BlockVersion,
  fields: BlockFieldsByType = {},
): BlockMergePlan {
  const b = treeOf(base.blocks, base.aliases, fields)
  const m = treeOf(mine.blocks, mine.aliases, fields)
  const s = treeOf(stored.blocks, stored.aliases, fields)
  if (!b || !m || !s) return { kind: 'unmergeable' }

  const decisions = new Map<string, Decision>()
  const kept = new Map<string, { side: BlockSide; reason: KeptBlockEntry['reason'] }>()
  const ids = [...new Set([...b.order, ...m.order, ...s.order])]
  for (const id of ids) {
    const inB = b.byId.get(id)
    const inM = m.byId.get(id)
    const inS = s.byId.get(id)
    const versions = [inB, inM, inS].filter((flat) => flat !== undefined)
    if (new Set(versions.map((flat) => flat.node.type)).size > 1 && versions.some(holdsSlots))
      return { kind: 'unmergeable' }
    if (!inB) {
      if (inM && inS) return { kind: 'unmergeable' }
      decisions.set(id, { side: inM ? 'mine' : 'stored' })
    } else if (inM && inS) {
      if (inM.content === inB.content) decisions.set(id, { side: 'stored' })
      else if (inS.content === inB.content || showsSame(inS, inM, fields)) decisions.set(id, { side: 'mine' })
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
  for (const [container, list] of primary.lists)
    lists.set(
      container,
      list.filter((id) => decisions.has(id)),
    )
  const fromOther = new Set<string>()
  for (const id of other.order) {
    if (!decisions.has(id) || primary.byId.has(id)) continue
    const flat = other.byId.get(id)
    if (!flat) continue
    const list = lists.get(flat.container) ?? []
    lists.set(flat.container, list)
    const siblings = other.lists.get(flat.container) ?? []
    const anchor = siblings
      .slice(0, siblings.indexOf(id))
      .reverse()
      .find((sibling) => list.includes(sibling))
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
    const nodes = (container: string): BlockNode[] =>
      (lists.get(container) ?? []).flatMap((id) => {
        const flat = versionOf(id, choice)
        if (!flat) return []
        if (flat.alias !== undefined) aliases[id] = flat.alias
        const { slots, ...rest } = flat.node
        const versions = [m.slotsOf.get(id), s.slotsOf.get(id)].filter((names) => names !== undefined)
        const names = new Set([...Object.keys(slots ?? {}), ...versions.flatMap((version) => [...version])])
        if (names.size === 0 && slots === undefined) return [{ ...rest }]
        const removed = (name: string): boolean =>
          b.slotsOf.get(id)?.has(name) === true && versions.some((version) => !version.has(name))
        const filled = [...names]
          .map((name): [string, BlockNode[]] => [name, nodes(blockContainerKey(id, name))])
          .filter(([name, children]) => children.length > 0 || !removed(name))
        if (filled.length === 0 && slots === undefined) return [{ ...rest }]
        return [{ ...rest, slots: Object.fromEntries(filled) }]
      })
    return { blocks: nodes(ROOT_CONTAINER), aliases }
  }

  const merged = build(new Set())
  const places = new Map<string, BlockPlace>()
  for (const [index, block] of (flattenBlockTree(merged.blocks) ?? []).entries()) {
    const parentVersion = block.parent === null ? undefined : versionOf(block.parent, new Set())
    places.set(block.id, {
      position: (lists.get(block.container) ?? []).indexOf(block.id) + 1,
      order: index,
      ...(parentVersion
        ? {
            parent: {
              node: parentVersion.node,
              slot: block.slot,
              ...(parentVersion.alias === undefined ? {} : { alias: parentVersion.alias }),
            },
          }
        : {}),
    })
  }
  const placeOf = (id: string): BlockPlace => places.get(id) ?? { position: 0, order: 0 }

  const conflicts: BlockConflictEntry[] = []
  for (const [id, decision] of decisions) {
    const mineFlat = m.byId.get(id)
    const storedFlat = s.byId.get(id)
    if (decision.side !== 'choose' || !mineFlat || !storedFlat) continue
    conflicts.push({
      id,
      type: mineFlat.node.type,
      storedType: storedFlat.node.type,
      typeDiffers: storedFlat.node.type !== mineFlat.node.type,
      ...placeOf(id),
      stored: storedFlat.node,
      mine: mineFlat.node,
      props: changedBlockProps(shownProps(storedFlat.node, fields), shownProps(mineFlat.node, fields)),
      hiddenDiffers: (storedFlat.node.hidden === true) !== (mineFlat.node.hidden === true),
      aliasDiffers: storedFlat.alias !== mineFlat.alias,
      ...(storedFlat.alias === undefined ? {} : { storedAlias: storedFlat.alias }),
      ...(mineFlat.alias === undefined ? {} : { mineAlias: mineFlat.alias }),
    })
  }
  const keptEntries: KeptBlockEntry[] = [...kept].flatMap(([id, { side, reason }]) => {
    const tree = side === 'mine' ? m : s
    const flat = tree.byId.get(id)
    if (!flat) return []
    const removed = [...tree.byId.values()]
      .filter((child) => child.parent === id && child.node.id !== undefined && !places.has(child.node.id))
      .map((child) => ({ node: child.node, ...(child.alias === undefined ? {} : { alias: child.alias }) }))
    return [
      {
        id,
        type: flat.node.type,
        ...placeOf(id),
        editedBy: side,
        reason,
        node: flat.node,
        ...(flat.alias === undefined ? {} : { alias: flat.alias }),
        removed,
      },
    ]
  })

  if (conflicts.length === 0 && keptEntries.length === 0) return { kind: 'merged', result: merged }
  const byOrder = (x: BlockPlace, y: BlockPlace): number => x.order - y.order
  return { kind: 'choose', conflicts: conflicts.sort(byOrder), kept: keptEntries.sort(byOrder), resolve: build }
}
