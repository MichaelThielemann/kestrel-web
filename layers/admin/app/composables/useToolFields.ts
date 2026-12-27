import type { Ref } from 'vue'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { isTooLong } from '#kestrel-admin/utils/length-limits'

/** The fields of the tool and the model of a file, for a form that sends both: `refused` says whether one is over its limit and puts the focus there. `held` gives what the file has. */
export function useToolFields(
  tool: Ref<string>,
  model: Ref<string>,
  held: () => { tool?: string; model?: string } = () => ({}),
) {
  const { field: toolField, focus: focusTool } = useFieldFocus()
  const { field: modelField, focus: focusModel } = useFieldFocus()

  function refused(): boolean {
    const long = isTooLong('tool', tool.value, held().tool)
      ? focusTool
      : isTooLong('model', model.value, held().model)
        ? focusModel
        : undefined
    long?.()
    return long !== undefined
  }

  return { toolField, modelField, refused }
}
