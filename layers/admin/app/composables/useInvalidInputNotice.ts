import { watch } from 'vue'
import type { Ref } from 'vue'
import type { EditorFormContext } from '../utils/editor-form-context'
import { blockScopeKey } from './useEditFormValidation'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** Says which input of a block is lost when the editor leaves that block with invalid JSON in a field: another block is chosen, or the block is removed. */
export function useInvalidInputNotice(selectedId: Ref<string | null>, ctx: Pick<EditorFormContext, 'invalidLabels'>) {
  const { t } = useT()
  const toast = useToast()
  watch(selectedId, (_, previous) => {
    if (!previous) return
    for (const field of ctx.invalidLabels(blockScopeKey(previous))) toast.info(t('blocks.invalidInputDiscarded', { field }))
  })
}
