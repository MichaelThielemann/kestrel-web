import { computed } from 'vue'
import type { Ref } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { EditorFormContext } from '../utils/editor-form-context'
import type { BlockRow } from '../utils/block-tree'
import { findSourceBlock, insertMissingBlocks, sourceOnlyBlocks } from '../utils/block-source'
import { useT } from './useT'

/** What the source language holds for the block field of a translation: the props of the selected block's counterpart, and the blocks without one. */
export function useBlockSource(
  ctx: EditorFormContext,
  key: string,
  byName: Ref<Record<string, SerializedBlock>>,
  selected: Ref<BlockRow | null>,
  own: Ref<unknown[]>,
) {
  const { t, lang } = useT()
  const source = computed(() =>
    ctx.fields.value[key]?.localized === true ? (ctx.translationSource?.value ?? null) : null,
  )
  const sourceBody = computed(() => source.value?.doc[key])

  const counterpart = computed(() => {
    if (!source.value || !selected.value) return undefined
    const block = findSourceBlock(sourceBody.value, selected.value.id)
    return block ? { locale: source.value.locale, props: block.props ?? {} } : undefined
  })

  const sourceOnly = computed(() =>
    source.value ? sourceOnlyBlocks(t, lang.value, sourceBody.value, own.value, byName.value) : [],
  )

  function insertMissing(): { inserted: number; firstId: string | undefined } {
    if (!Array.isArray(sourceBody.value)) return { inserted: 0, firstId: undefined }
    const { blocks, inserted, firstId } = insertMissingBlocks(sourceBody.value, own.value)
    if (inserted > 0) ctx.setField(key, blocks)
    return { inserted, firstId }
  }

  return { source, counterpart, sourceOnly, insertMissing }
}
