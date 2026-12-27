import { inject, onUnmounted, provide, reactive, watch, type InjectionKey } from 'vue'
import { ancestorIds, type BlockRow } from '../utils/block-tree'

export interface BlockTreeCollapse {
  isCollapsed: (id: string) => boolean
  toggle: (id: string) => void
  collapse: (id: string) => void
  expand: (id: string) => void
}

const KEY: InjectionKey<BlockTreeCollapse> = Symbol('block-tree-collapse')

/**
 * Keeps which blocks of the tree are folded away, in the browser only, and opens the holders of the selected block
 * and of the block a focus request names, so a block that is shown or focused is never inside a folded one.
 */
export function provideBlockTreeCollapse(
  blocks: () => BlockRow[],
  selectedId: () => string | null,
  focusId: () => string | null,
): BlockTreeCollapse {
  const folded = reactive(new Set<string>())
  const collapse: BlockTreeCollapse = {
    isCollapsed: (id) => folded.has(id),
    toggle: (id) => {
      if (folded.has(id)) folded.delete(id)
      else folded.add(id)
    },
    collapse: (id) => {
      folded.add(id)
    },
    expand: (id) => {
      folded.delete(id)
    },
  }
  const reveal = (id: string | null): void => {
    if (id === null) return
    for (const holder of ancestorIds(blocks(), id)) folded.delete(holder)
  }
  const stopSelected = watch(selectedId, reveal, { flush: 'pre' })
  const stopFocus = watch(focusId, reveal, { flush: 'pre' })
  onUnmounted(() => {
    stopSelected()
    stopFocus()
  })
  provide(KEY, collapse)
  return collapse
}

/** The fold state of the tree this component sits in; a tree with no provider shows every block open. */
export function useBlockTreeCollapse(): BlockTreeCollapse {
  return inject(KEY, { isCollapsed: () => false, toggle: () => {}, collapse: () => {}, expand: () => {} })
}
