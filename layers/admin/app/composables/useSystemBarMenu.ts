import { computed, type Ref } from 'vue'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import type { CreatePanel } from '../utils/system-bar'
import { useT } from '#kestrel-admin/composables/useT'

/** An entry of the "More" menu of the System bar. */
export interface BarMenuItem {
  label: string
  value: string
  disabled?: boolean
}

/** The "More" menu of the System bar, which stands in for the bar's actions when the tabs leave no room for them. */
export function useSystemBarMenu(editor: Ref<SingletonActionsEditor | null>, panel: Ref<CreatePanel | null>) {
  const { t } = useT()

  const items = computed<BarMenuItem[]>(() => {
    const current = editor.value
    if (current?.canWrite) {
      return [
        { label: t('history.undo'), value: 'undo', disabled: current.saving || !current.canUndo },
        { label: t('history.redo'), value: 'redo', disabled: current.saving || !current.canRedo },
        { label: current.gone && current.canRecreate ? t('editor.conflictRecreate') : t('common.save'), value: 'save', disabled: current.saving || !current.canSave },
      ]
    }
    if (panel.value?.canCreate) return [{ label: t('users.new'), value: 'create' }]
    return []
  })

  const mark = computed<'attention' | 'busy' | undefined>(() => {
    const current = editor.value
    if (!current?.canWrite) return undefined
    if (current.saving) return 'busy'
    return current.dirty ? 'attention' : undefined
  })

  const markLabel = computed(() => (mark.value === 'busy' ? t('editorStatus.word.saving') : mark.value === 'attention' ? t('editorStatus.word.unsaved') : ''))

  function submitForm(id: string | undefined) {
    if (!import.meta.client || id === undefined) return
    const form = document.getElementById(id)
    if (form instanceof HTMLFormElement) form.requestSubmit()
  }

  function select(value: string) {
    const current = editor.value
    if (value === 'undo') current?.undo()
    else if (value === 'redo') current?.redo()
    else if (value === 'save') submitForm(current?.formId)
    else if (value === 'create') panel.value?.openCreate()
  }

  return { items, mark, markLabel, select }
}
