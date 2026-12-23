import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'

/** The labels of the block types for the preview, which names a block that fails to render by them. */
export function usePreviewBlockNames(): ComputedRef<PreviewBlockNames> {
  const { lang } = useT()
  const { blocks } = useBlocks()
  return computed(() => ({
    lang: lang.value,
    byType: Object.fromEntries(blocks.value.map((def) => [def.name, resolveLocalized(def.label, lang.value) ?? humanizeFieldName(def.name)])),
  }))
}
