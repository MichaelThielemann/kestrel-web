import type { Ref } from 'vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'

/** The panel a phone-width block editor shows: the block structure (with the preview) or the fields of the selection. */
export type EditorPanel = 'structure' | 'fields'

/**
 * Which panel of the block editor is in view on a phone, where structure and fields share one column.
 * On wider viewports both panels stay visible and the switches are no-ops for what is shown.
 * A viewport that narrows to phone width while a block is selected keeps that block's fields in view.
 */
export function useEditorPanelView(selectedId: Ref<string | null>) {
  const isPhone = useIsPhone()
  const view = ref<EditorPanel>('structure')

  watch(isPhone, (phone) => {
    if (phone && selectedId.value) view.value = 'fields'
  })

  return {
    isPhone,
    view,
    showFields: () => {
      view.value = 'fields'
    },
    showStructure: () => {
      view.value = 'structure'
    },
  }
}
