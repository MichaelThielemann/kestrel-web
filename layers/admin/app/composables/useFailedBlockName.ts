import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'
import type { BlockRow } from '../utils/block-tree'
import type { EditorExpose } from '../utils/editor-expose'
import { failedBlockName, type FailedBlockName } from '../utils/render-failure'

/** Names the blocks a failed render left out by their place in the open editor's form. */
export function useFailedBlockName(
  editor: () => Pick<EditorExpose, 'values' | 'blocksField'> | null,
): ComputedRef<FailedBlockName> {
  const { t, lang } = useT()
  const { blocks } = useBlocks()
  return computed(() => {
    const open = editor()
    const body = open === null || open.blocksField === '' ? undefined : open.values[open.blocksField]
    return failedBlockName(
      t,
      lang.value,
      Array.isArray(body) ? boundaryCast<BlockRow[]>(body, 'json') : [],
      Object.fromEntries(blocks.value.map((def) => [def.name, def])),
    )
  })
}
