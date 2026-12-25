import { computed, type Ref } from 'vue'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'

/** An entry of the "More" menu of the System bar. */
export interface BarMenuItem {
  label: string
  value: string
  icon: 'undo' | 'redo'
  disabled?: boolean
}

/** The "More" menu of the System bar, which holds undo and redo when the tabs leave no room for them. */
export function useSystemBarMenu(editor: Ref<SingletonActionsEditor | null>) {
  const { t } = useT()

  const items = computed<BarMenuItem[]>(() => {
    const current = editor.value
    if (!current?.canWrite) return []
    return [
      { label: t('history.undo'), value: 'undo', icon: 'undo' as const, disabled: current.saving || !current.canUndo },
      { label: t('history.redo'), value: 'redo', icon: 'redo' as const, disabled: current.saving || !current.canRedo },
    ]
  })

  function select(value: string) {
    const current = editor.value
    if (value === 'undo') current?.undo()
    else if (value === 'redo') current?.redo()
  }

  return { items, select }
}
