import { ref, computed, toRaw } from 'vue'
import type { Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { randomId } from '../utils/random-id'
import { useEchoGuard } from '#kestrel-admin/composables/useEchoGuard'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import {
  type BlockRow,
  aliasMapOf,
  collectAliasedBlocks,
  findInTree,
  stripAliases,
  updateAliasById,
  updatePropById,
  setHiddenById,
  removeById,
  sameAliasMap,
  removalRetarget,
  moveById,
  moveToIndex,
  duplicateById,
  addBlock,
  pasteBlocks,
  withAliasMap,
} from '../utils/block-tree'
import { countHiddenBlocks } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import { type ClipboardBlockNode, countBlocks, normalizeClipboardBlocks } from '../utils/block-clipboard'

/** `droppedAliases`: aliases that were not pasted, because the target already has them or has no aliases at all (`aliasesOff`). `hiddenCount`: pasted blocks that carry the hidden flag. */
export interface PasteResult {
  insertedCount: number
  skippedTypes: string[]
  droppedAliases: string[]
  aliasesOff: boolean
  hiddenCount: number
}

export function useBlockTree(
  model: Ref<unknown[] | null | undefined>,
  schemas: Ref<Record<string, SerializedBlock>>,
  genId: () => string = randomId,

  setContent?: (value: unknown[], coalesceAs: string) => void,
  aliases?: Ref<Record<string, string> | undefined>,
  setAliases?: (value: Record<string, string>, coalesceAs: string) => void,
  added?: (id: string, copiedFrom: string | null) => void,
) {
  const clone = (v: unknown): BlockRow[] => {
    const parsed = Array.isArray(v) ? boundaryCast<BlockRow[]>(JSON.parse(JSON.stringify(v)), 'json') : []
    const map = aliases?.value
    return map && Object.keys(map).length ? withAliasMap(parsed, map) : parsed
  }

  const blocks = ref<BlockRow[]>(clone(model.value))
  const stripped = new WeakMap<BlockRow, BlockRow>()
  let emitted: { from: BlockRow[]; content: BlockRow[] } | null = null
  const current = (): BlockRow[] =>
    emitted?.from === toRaw(blocks.value) ? emitted.content : stripAliases(blocks.value, stripped)
  const selectedId = ref<string | null>(null)
  const noteCopy = (from: string, to: string): void => {
    added?.(to, from)
  }

  function emit(coalesceAs: string): void {
    const content = stripAliases(blocks.value, stripped)
    emitted = { from: toRaw(blocks.value), content }
    if (setContent) setContent(content, coalesceAs)
    else model.value = content
    if (!setAliases) return
    const map = aliasMapOf(blocks.value)
    if (!sameAliasMap(aliases?.value, map)) setAliases(map, coalesceAs)
  }

  useEchoGuard(
    model,
    current,
    (v) => {
      blocks.value = clone(v)
      if (selectedId.value !== null && !findInTree(blocks.value, selectedId.value)) selectedId.value = null
    },
    [],
  )

  const selectedBlock = computed<BlockRow | null>(() =>
    selectedId.value === null ? null : (findInTree(blocks.value, selectedId.value)?.block ?? null),
  )

  function select(id: string | null): void {
    selectedId.value = id
  }

  function setProp(id: string, key: string, value: unknown): void {
    blocks.value = updatePropById(blocks.value, id, key, value)

    emit(`content:prop:${id}:${key}`)
  }

  function setAlias(id: string, alias: string): void {
    blocks.value = updateAliasById(blocks.value, id, alias)
    emit(`content:alias:${id}`)
  }

  function setHidden(id: string, hidden: boolean): void {
    const next = setHiddenById(blocks.value, id, hidden)
    if (next === blocks.value) return
    blocks.value = next
    emit(`content:hidden:${id}`)
  }

  function remove(id: string): void {
    const retarget = removalRetarget(blocks.value, id)
    blocks.value = removeById(blocks.value, id)

    if (selectedId.value !== null && !findInTree(blocks.value, selectedId.value)) selectedId.value = retarget
    emit(`content:remove:${id}`)
  }

  function move(id: string, dir: -1 | 1): void {
    blocks.value = moveById(blocks.value, id, dir)
    emit(`content:move:${id}`)
  }

  function reorder(id: string, toIndex: number): void {
    blocks.value = moveToIndex(blocks.value, id, toIndex)
    emit(`content:move:${id}`)
  }

  function duplicate(id: string): { droppedAliases: string[] } {
    const { tree, newId, droppedAliases } = duplicateById(blocks.value, id, genId, noteCopy)
    blocks.value = tree
    selectedId.value = newId
    emit(`content:duplicate:${id}`)
    return { droppedAliases }
  }

  function add(parentId: string | null, slotName: string | null, type: string): void {
    const { tree, newId } = addBlock(blocks.value, parentId, slotName, type, schemas.value, genId)
    added?.(newId, null)
    blocks.value = tree
    selectedId.value = newId
    emit(`content:add:${parentId}:${slotName}:${type}`)
  }

  function paste(
    parentId: string | null,
    slotName: string | null,
    afterId: string | null,
    nodes: ClipboardBlockNode[],
  ): PasteResult {
    const aliasesOff = setAliases === undefined
    const taken = new Set(collectAliasedBlocks(blocks.value).map((entry) => entry.alias))
    const {
      blocks: normalized,
      skippedTypes,
      droppedAliases,
    } = normalizeClipboardBlocks(nodes, schemas.value, genId, taken, noteCopy)
    if (!normalized.length)
      return { insertedCount: 0, skippedTypes, droppedAliases: [], aliasesOff: false, hiddenCount: 0 }
    const lostWithoutAliases = aliasesOff ? collectAliasedBlocks(normalized).map((entry) => entry.alias) : []
    const pasted = aliasesOff ? stripAliases(normalized) : normalized
    blocks.value = pasteBlocks(blocks.value, parentId, slotName, afterId, pasted)
    selectedId.value = pasted[0]!.id
    emit(`content:paste:${parentId}:${slotName}:${afterId}`)
    return {
      insertedCount: countBlocks(pasted),
      skippedTypes,
      droppedAliases: aliasesOff ? lostWithoutAliases : droppedAliases,
      aliasesOff,
      hiddenCount: countHiddenBlocks(pasted),
    }
  }

  return {
    blocks,
    selectedId,
    selectedBlock,
    select,
    setProp,
    setAlias,
    setHidden,
    remove,
    move,
    reorder,
    duplicate,
    add,
    paste,
  }
}
